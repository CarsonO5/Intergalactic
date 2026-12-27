import type { Usage } from "../../config/pricing.ts";
import type { Db } from "../db.ts";

export type Refusal = "budget" | "calls";

export interface LedgerOptions {
  budgetUsd: number;
  maxCalls: number;
  now?: () => Date;
}

/** Money is compared in dollars with a hair of tolerance for floating point. */
const EPSILON = 1e-9;

/**
 * The spending record and the cap. Every attempt is written down BEFORE it is sent, at its
 * worst-case cost, so calls in flight count against the cap and a crash can only over-count.
 */
export class Ledger {
  private readonly db: Db;
  private readonly options: LedgerOptions;
  constructor(db: Db, options: LedgerOptions) {
    this.db = db;
    this.options = options;
  }

  /** The user's own calendar day, not UTC. */
  private today(): string {
    const d = this.options.now?.() ?? new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  totals(): { spent: number; calls: number } {
    return this.db
      .prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent, COUNT(*) AS calls FROM ai_calls WHERE real_day = ?")
      .get(this.today()) as { spent: number; calls: number };
  }

  /** What stops the next call of this size, or null. */
  blockedBy(worstCaseUsd: number): Refusal | null {
    const { spent, calls } = this.totals();
    if (calls + 1 > this.options.maxCalls) return "calls";
    if (spent + worstCaseUsd > this.options.budgetUsd + EPSILON) return "budget";
    return null;
  }

  /** Check and reserve in one immediate transaction, so two calls can never share the last of the budget. */
  reserve(entry: { kind: string; model: string; townDay: number; worstCaseUsd: number }): { id: number } | { refused: Refusal } {
    return this.db
      .transaction((): { id: number } | { refused: Refusal } => {
        const refused = this.blockedBy(entry.worstCaseUsd);
        if (refused) return { refused };
        const { lastInsertRowid } = this.db
          .prepare(
            "INSERT INTO ai_calls (real_day, at, town_day, kind, model, status, cost_usd) VALUES (?, ?, ?, ?, ?, 'reserved', ?)",
          )
          .run(this.today(), (this.options.now?.() ?? new Date()).toISOString(), entry.townDay, entry.kind, entry.model, entry.worstCaseUsd);
        return { id: Number(lastInsertRowid) };
      })
      .immediate();
  }

  /** Replace the worst case with what the response says it really cost. */
  settle(id: number, status: "ok" | "invalid", usage: Usage, costUsd: number): void {
    this.db
      .prepare(
        `UPDATE ai_calls SET status = ?, cost_usd = ?, input_tokens = ?, output_tokens = ?,
         cache_read_tokens = ?, cache_write_tokens = ? WHERE id = ?`,
      )
      .run(status, costUsd, usage.input, usage.output, usage.cacheRead, usage.cacheWrite, id);
  }

  /** A failed attempt still counts as a call. If it may have been billed, keep the worst-case cost. */
  fail(id: number, status: "error" | "stopped", mayHaveBeenBilled: boolean): void {
    this.db
      .prepare(`UPDATE ai_calls SET status = ? ${mayHaveBeenBilled ? "" : ", cost_usd = 0"} WHERE id = ?`)
      .run(status, id);
  }

  perTownDay(currentTownDay: number): number | null {
    const row = this.db
      .prepare(
        `SELECT AVG(total) AS avg FROM (SELECT SUM(cost_usd) AS total FROM ai_calls
         WHERE town_day < ? GROUP BY town_day ORDER BY town_day DESC LIMIT 10)`,
      )
      .get(currentTownDay) as { avg: number | null };
    return row.avg;
  }

  /** Average spend on real days with any calls, times 30. */
  projectedMonth(): number | null {
    const row = this.db
      .prepare("SELECT AVG(total) AS avg FROM (SELECT SUM(cost_usd) AS total FROM ai_calls GROUP BY real_day ORDER BY real_day DESC LIMIT 14)")
      .get() as { avg: number | null };
    return row.avg === null ? null : row.avg * 30;
  }
}
