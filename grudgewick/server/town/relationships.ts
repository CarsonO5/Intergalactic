import type { CharacterId, Relationship } from "../../shared/types.ts";
import type { Db } from "../db.ts";
import { CHARACTERS } from "./characters.ts";

export const MAX_CHANGE = 15;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Tracks one conversation, reaction or night. However many changes a reply asks for,
 * one person's view of another cannot move more than 15 points within it.
 */
export class ChangeLimit {
  private readonly moved = new Map<string, number>();
  allow(from: CharacterId, to: CharacterId, change: number): number {
    const key = `${from}>${to}`;
    const before = this.moved.get(key) ?? 0;
    const after = clamp(before + (Number.isFinite(change) ? change : 0), -MAX_CHANGE, MAX_CHANGE);
    this.moved.set(key, after);
    return after - before;
  }
}

export class Relationships {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
    if (db.prepare("SELECT 1 FROM relationships LIMIT 1").get()) return;
    const insert = db.prepare("INSERT INTO relationships (from_id, to_id, score, reason) VALUES (?, ?, ?, ?)");
    db.transaction(() => {
      for (const c of CHARACTERS) for (const [to, [score, reason]] of Object.entries(c.opinions)) insert.run(c.id, to, score, reason);
    })();
  }

  get(from: CharacterId, to: CharacterId): { score: number; reason: string } {
    return this.db.prepare("SELECT score, reason FROM relationships WHERE from_id = ? AND to_id = ?").get(from, to) as { score: number; reason: string };
  }

  from(id: CharacterId): Relationship[] {
    return this.db.prepare(`SELECT from_id AS "from", to_id AS "to", score, reason FROM relationships WHERE from_id = ? ORDER BY score`).all(id) as Relationship[];
  }

  all(): Relationship[] {
    return this.db.prepare(`SELECT from_id AS "from", to_id AS "to", score, reason FROM relationships`).all() as Relationship[];
  }

  scores(id: CharacterId): Record<string, number> {
    return Object.fromEntries(this.from(id).map((r) => [r.to, r.score]));
  }

  /** Returns the change actually applied. */
  change(from: CharacterId, to: CharacterId, change: number, reason: string, limit: ChangeLimit): number {
    if (from === to) return 0;
    const applied = limit.allow(from, to, change);
    if (applied === 0) return 0;
    this.db.prepare("UPDATE relationships SET score = MAX(-100, MIN(100, score + ?)), reason = CASE WHEN ? = '' THEN reason ELSE ? END WHERE from_id = ? AND to_id = ?")
      .run(applied, reason, reason, from, to);
    return applied;
  }
}
