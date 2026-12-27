import type { CharacterId } from "../../shared/types.ts";
import type { Db } from "../db.ts";
import { CHARACTERS } from "./characters.ts";
import { FACTS } from "./facts.ts";

export const DAY = 1440;
/** How many memories any one call to Claude may see */
export const MEMORIES_PER_CALL = 8;

export interface Memory {
  id: number;
  owner: CharacterId;
  text: string;
  clock: number;
  people: CharacterId[];
  importance: number;
  source: "firsthand" | "gossip";
  heardFrom: CharacterId | null;
  factId: string | null;
  isTrue: boolean;
}
type NewMemory = Pick<Memory, "owner" | "text" | "clock" | "people" | "importance"> & Partial<Memory>;

export interface Fact { id: string; truth: string; about: CharacterId[]; upends: CharacterId | null }

interface Row {
  id: number; owner: CharacterId; text: string; clock: number; people: string; importance: number;
  source: Memory["source"]; heard_from: CharacterId | null; fact_id: string | null; is_true: number;
}
const toMemory = (r: Row): Memory => ({
  id: r.id, owner: r.owner, text: r.text, clock: r.clock, people: JSON.parse(r.people), importance: r.importance,
  source: r.source, heardFrom: r.heard_from, factId: r.fact_id, isTrue: r.is_true === 1,
});

/** Recent, important and about whoever is standing here. */
export function relevance(memory: Pick<Memory, "clock" | "importance" | "people">, now: number, present: readonly CharacterId[]): number {
  const recency = 0.5 ** (Math.max(0, now - memory.clock) / DAY / 2);
  const involved = memory.people.some((p) => present.includes(p)) ? 1 : 0;
  return recency + 1.2 * (memory.importance / 10) + involved;
}

export class MemoryStore {
  private readonly db: Db;
  constructor(db: Db) {
    this.db = db;
    if (!(db.prepare("SELECT 1 FROM facts LIMIT 1").get())) db.transaction(() => this.seed())();
  }

  private seed(): void {
    for (const f of FACTS) {
      this.addFact({ id: f.id, truth: f.truth, about: f.about, upends: f.upends ?? null }, 0);
      for (const [owner, v] of Object.entries(f.versions) as [CharacterId, NonNullable<(typeof f.versions)[CharacterId]>][]) {
        this.add({
          owner, text: v.text, clock: 0, people: f.about.filter((p) => p !== owner), factId: f.id, isTrue: v.isTrue,
          importance: v.heard ? 5 : f.about.includes(owner) ? 8 : 6, source: v.heard ? "gossip" : "firsthand",
        });
      }
    }
  }

  addFact(fact: Fact, day: number): void {
    this.db.prepare("INSERT INTO facts (id, truth, about, upends, day) VALUES (?, ?, ?, ?, ?)")
      .run(fact.id, fact.truth, JSON.stringify(fact.about), fact.upends, day);
  }

  fact(id: string): Fact | null {
    const r = this.db.prepare("SELECT * FROM facts WHERE id = ?").get(id) as { id: string; truth: string; about: string; upends: CharacterId | null } | undefined;
    return r ? { id: r.id, truth: r.truth, about: JSON.parse(r.about), upends: r.upends } : null;
  }

  add(m: NewMemory): void {
    this.db
      .prepare(`INSERT INTO memories (owner, text, clock, people, importance, source, heard_from, fact_id, is_true)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(m.owner, m.text, m.clock, JSON.stringify(m.people), Math.min(10, Math.max(1, Math.round(m.importance) || 1)),
        m.source ?? "firsthand", m.heardFrom ?? null, m.factId ?? null, m.isTrue === false ? 0 : 1);
  }

  all(owner: CharacterId): Memory[] {
    return (this.db.prepare("SELECT * FROM memories WHERE owner = ? AND active = 1").all(owner) as Row[]).map(toMemory);
  }

  /** This character's current version of an event */
  version(owner: CharacterId, factId: string): Memory | null {
    const r = this.db.prepare("SELECT * FROM memories WHERE owner = ? AND fact_id = ? AND active = 1 ORDER BY id DESC LIMIT 1").get(owner, factId) as Row | undefined;
    return r ? toMemory(r) : null;
  }

  /** A new version replaces the old one. The true event in `facts` never changes. */
  replaceVersion(m: NewMemory & { factId: string }): void {
    this.db.prepare("UPDATE memories SET active = 0 WHERE owner = ? AND fact_id = ?").run(m.owner, m.factId);
    this.add(m);
  }

  relevant(owner: CharacterId, present: readonly CharacterId[], now: number, limit: number): Memory[] {
    return this.all(owner)
      .map((m) => ({ m, s: relevance(m, now, present) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, limit)
      .map(({ m }) => m);
  }

  /** Swap the day's small memories for the few that lasted. Versions of known events are kept. */
  condense(owner: CharacterId, since: number, now: number, lasting: { text: string; importance: number }[]): void {
    this.db.transaction(() => {
      this.db.prepare(`UPDATE memories SET active = 0 WHERE owner = ? AND clock >= ? AND clock > 0
                       AND (fact_id IS NULL OR (fact_id LIKE 'event-%' AND importance < 7))`).run(owner, since);
      for (const m of lasting.slice(0, 3)) {
        this.add({ owner, text: m.text, importance: m.importance, clock: now, people: mentioned(m.text).filter((p) => p !== owner) });
      }
    })();
  }
}

export function mentioned(text: string): CharacterId[] {
  return CHARACTERS.filter((c) => new RegExp(`\\b${c.first}\\b`, "i").test(text)).map((c) => c.id);
}
