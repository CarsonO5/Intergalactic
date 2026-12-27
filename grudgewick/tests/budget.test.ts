import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { costOf } from "../config/pricing.ts";
import { TransportError, worstCaseCost, type Transport } from "../server/ai/callClaude.ts";
import { openDb } from "../server/db.ts";
import { makeGate, reply, request, USAGE } from "./helpers.ts";

const WORST = worstCaseCost(request())!;

describe("spending cap", () => {
  it("blocks a call that would go over budget, without sending it", async () => {
    let sent = 0;
    const transport: Transport = async (r, s) => { sent++; return reply({ ok: true })(r, s); };
    const { gate, ledger } = makeGate({ budgetUsd: WORST * 0.99, transport });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "budget" });
    expect(sent).toBe(0);
    expect(ledger.totals()).toEqual({ spent: 0, calls: 0 });
  });

  it("allows a call that fits exactly", async () => {
    expect((await makeGate({ budgetUsd: WORST }).gate.callClaude(request())).ok).toBe(true);
  });

  it("blocks once the daily call limit is reached", async () => {
    const { gate } = makeGate({ maxCalls: 2 });
    await gate.callClaude(request());
    await gate.callClaude(request());
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "calls" });
  });

  it("survives a server restart", async () => {
    const dir = mkdtempSync(join(tmpdir(), "grudge-"));
    try {
      const file = join(dir, "town.db");
      const first = makeGate({ db: openDb(file), maxCalls: 1 });
      expect((await first.gate.callClaude(request())).ok).toBe(true);
      first.db.close();
      const second = makeGate({ db: openDb(file), maxCalls: 1 });
      expect(second.ledger.totals()).toEqual({ calls: 1, spent: costOf(request().model, USAGE) });
      expect(await second.gate.callClaude(request())).toEqual({ ok: false, reason: "calls" });
      second.db.close();
    } finally { rmSync(dir, { recursive: true }); }
  });

  it("does not let simultaneous calls share the last of the budget", async () => {
    let sent = 0;
    const transport: Transport = async (r, s) => { sent++; await new Promise((d) => setTimeout(d, 10)); return reply({ ok: true })(r, s); };
    const { gate } = makeGate({ budgetUsd: WORST * 1.5, transport });
    const results = await Promise.all([gate.callClaude(request()), gate.callClaude(request())]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, reason: "budget" });
    expect(sent).toBe(1);
  });

  it("holds even when two servers share one database", () => {
    const dir = mkdtempSync(join(tmpdir(), "grudge-"));
    try {
      const file = join(dir, "town.db");
      const [a, b] = [makeGate({ db: openDb(file), budgetUsd: 1 }), makeGate({ db: openDb(file), budgetUsd: 1 })];
      const entry = { kind: "plan", model: "claude-haiku-5-5", townDay: 1, worstCaseUsd: 0.6 };
      expect(a.ledger.reserve(entry)).toHaveProperty("id");
      expect(b.ledger.reserve(entry)).toEqual({ refused: "budget" });
      a.db.close(); b.db.close();
    } finally { rmSync(dir, { recursive: true }); }
  });

  it("starts fresh on a new calendar day", async () => {
    let now = new Date(2026, 0, 1, 23, 59);
    const { gate } = makeGate({ maxCalls: 1, now: () => now });
    await gate.callClaude(request());
    expect((await gate.callClaude(request())).ok).toBe(false);
    now = new Date(2026, 0, 2, 0, 1);
    expect((await gate.callClaude(request())).ok).toBe(true);
  });

  it("records real usage, cached tokens included", async () => {
    const usage = { input: 500, output: 300, cacheRead: 1500, cacheWrite: 200 };
    const { gate, ledger, db } = makeGate({ transport: async () => ({ text: '{"ok":true}', stopReason: "end_turn", usage }) });
    await gate.callClaude(request());
    // 500 at $0.10 + 300 at $0.50 + 1500 at $0.01 + 200 at $0.125, per million
    expect(ledger.totals().spent).toBeCloseTo((50 + 150 + 15 + 25) / 1e6, 12);
    expect(db.prepare("SELECT cache_read_tokens r, cache_write_tokens w FROM ai_calls").get()).toEqual({ r: 1500, w: 200 });
  });

  it("refuses a model with no known price", async () => {
    expect(await makeGate().gate.callClaude(request({ model: "claude-mystery-9" }))).toEqual({ ok: false, reason: "no_price" });
  });
});

describe("failures", () => {
  const failing = (error: TransportError) => { const t = { sent: 0, send: (async () => { t.sent++; throw error; }) as Transport }; return t; };

  it("retries at most twice and counts every attempt", async () => {
    const t = failing(new TransportError("529", true, false));
    const { gate, ledger } = makeGate({ transport: t.send });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "error" });
    expect(t.sent).toBe(3);
    expect(ledger.totals()).toEqual({ calls: 3, spent: 0 });
  });

  it("stops retrying when the call limit runs out", async () => {
    const t = failing(new TransportError("529", true, false));
    expect(await makeGate({ transport: t.send, maxCalls: 2 }).gate.callClaude(request())).toEqual({ ok: false, reason: "calls" });
    expect(t.sent).toBe(2);
  });

  it("does not retry a request that can never work", async () => {
    const t = failing(new TransportError("401", false, false));
    await makeGate({ transport: t.send }).gate.callClaude(request());
    expect(t.sent).toBe(1);
  });

  it("keeps the worst-case cost when a lost reply may have been billed", async () => {
    const { gate, ledger } = makeGate({ transport: failing(new TransportError("timeout", false, true)).send });
    await gate.callClaude(request());
    expect(ledger.totals().spent).toBeCloseTo(WORST, 12);
  });

  it.each([["not json", "end_turn"], ['{"ok":"maybe"}', "end_turn"], ['{"ok":true', "max_tokens"], ['{"ok":true}', "refusal"], ["", "schema_enforcement_failed"]])(
    "treats %j with stop reason %s as unusable but still pays for it", async (text, stop) => {
      const { gate, ledger } = makeGate({ transport: reply(text, stop) });
      expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "invalid" });
      expect(ledger.totals()).toEqual({ calls: 1, spent: costOf(request().model, USAGE) });
    });
});

describe("switches", () => {
  it("makes no calls while nobody is watching", async () => {
    const { gate, ledger } = makeGate({ mayRun: () => false });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "no_viewer" });
    expect(ledger.totals().calls).toBe(0);
  });

  it("cancels calls in flight when AI is stopped", async () => {
    const transport: Transport = (_, signal) => new Promise((_, fail) => signal.addEventListener("abort", () => fail(new Error("aborted"))));
    const { gate } = makeGate({ transport });
    const call = gate.callClaude(request());
    await new Promise((r) => setTimeout(r, 5));
    gate.setStopped(true);
    expect(await call).toEqual({ ok: false, reason: "stopped" });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "stopped" });
  });
});

it("only callClaude.ts imports the SDK", () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
  const offenders = ["server", "client", "shared", "config", "scripts"].flatMap(files).filter((f) => readFileSync(f, "utf8").includes("@anthropic-ai/"));
  expect(offenders).toEqual([join("server", "ai", "callClaude.ts")]);
});
