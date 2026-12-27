import { z } from "zod";
import { ClaudeGate, type ClaudeRequest, type Transport } from "../server/ai/callClaude.ts";
import { Ledger } from "../server/ai/ledger.ts";
import { mockTransport } from "../server/ai/mock.ts";
import { openDb, type Db } from "../server/db.ts";
import { World } from "../server/town/world.ts";

export const MODELS = { fast: "claude-haiku-5-5", deep: "claude-sonnet-5-6" };
export const USAGE = { input: 1000, output: 200, cacheRead: 0, cacheWrite: 0 };

export const reply = (value: unknown, stopReason = "end_turn"): Transport =>
  async () => ({ text: typeof value === "string" ? value : JSON.stringify(value), stopReason, usage: USAGE });

export function request(over: Partial<ClaudeRequest<{ ok: boolean }>> = {}): ClaudeRequest<{ ok: boolean }> {
  return {
    kind: "reaction", model: MODELS.fast, system: "rules", user: "{}", schema: z.object({ ok: z.boolean() }),
    maxTokens: 1000, effort: "low", townDay: 1, ...over,
  };
}

export function makeGate(options: { db?: Db; budgetUsd?: number; maxCalls?: number; transport?: Transport; mayRun?: () => boolean; now?: () => Date } = {}) {
  const db = options.db ?? openDb(":memory:");
  const ledger = new Ledger(db, { budgetUsd: options.budgetUsd ?? 1, maxCalls: options.maxCalls ?? 300, now: options.now });
  const problems: string[] = [];
  const gate = new ClaudeGate({
    ledger, transport: options.transport ?? reply({ ok: true }), mayRun: options.mayRun ?? (() => true),
    onProblem: (p) => problems.push(p), backoffMs: 1,
  });
  return { db, ledger, gate, problems };
}

export function makeWorld(options: Parameters<typeof makeGate>[0] & { seed?: number } = {}) {
  const made = makeGate({ budgetUsd: 100, maxCalls: 10_000, transport: mockTransport(seeded(1)), ...options });
  const world = new World({ db: made.db, call: made.gate.callClaude, models: MODELS, dayLengthMinutes: 20, seed: options.seed ?? 42 });
  return { ...made, world };
}

export async function runUntil(world: World, done: () => boolean, maxSteps = 20_000): Promise<void> {
  for (let i = 0; i < maxSteps && !done(); i++) {
    world.tick(0.4);
    await new Promise((r) => setImmediate(r));
  }
  await world.settle();
  if (!done()) throw new Error(`Never happened. The town got to day ${world.day}, minute ${Math.round(world.minute)}`);
}

export function seeded(seed: number): () => number {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
