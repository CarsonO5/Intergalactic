/**
 * Runs 20 conversations and reports what they really cost, plus an estimate for a full town day.
 * Uses the same cap and spending record as the town, but a throwaway copy of the story.
 */
import { join } from "node:path";
import { ClaudeGate, liveTransport, type CallKind } from "../server/ai/callClaude.ts";
import { Brain } from "../server/ai/brain.ts";
import { Ledger } from "../server/ai/ledger.ts";
import { mockTransport } from "../server/ai/mock.ts";
import { loadConfig } from "../server/config.ts";
import { openDb } from "../server/db.ts";
import { CHARACTER, CHARACTERS } from "../server/town/characters.ts";
import { MemoryStore } from "../server/town/memory.ts";
import { Relationships } from "../server/town/relationships.ts";
import type { CharacterId } from "../shared/types.ts";

const CONVERSATIONS = 20;
/** A busy town day, from three simulated days in mock mode */
const TYPICAL_DAY: Record<CallKind, number> = { plan: 10, conversation: 40, reaction: 3, reflection: 10, newspaper: 1 };

const config = loadConfig();
const spending = openDb(join(config.dataDir, config.mock ? "mock.db" : "live.db"));
const ledger = new Ledger(spending, { budgetUsd: config.budgetUsd, maxCalls: config.maxCalls });
const gate = new ClaudeGate({ ledger, transport: config.mock ? mockTransport() : liveTransport(), mayRun: () => true, onProblem: (p) => console.warn(`  ! ${p}`) });
const story = openDb(":memory:");
const memory = new MemoryStore(story);
const relationships = new Relationships(story);
const brain = new Brain({ call: gate.callClaude, models: { fast: config.modelFast, deep: config.modelDeep }, memory, relationships });

const { last } = spending.prepare("SELECT COALESCE(MAX(id), 0) AS last FROM ai_calls").get() as { last: number };
const moment = { day: 0, time: "12:30", townNews: [] };
const now = (id: CharacterId) => ({ mood: CHARACTER[id].mood, goal: CHARACTER[id].want, items: [CHARACTER[id].item] });
const side = (id: CharacterId) => ({ id, now: now(id) });

console.log(`${config.mock ? "MOCK MODE: these costs are simulated." : "LIVE: this spends real money."} Cap: $${config.budgetUsd} and ${config.maxCalls} calls a day.\n`);

// Every grudge once, then every closest friendship once
const pairs = [
  ...CHARACTERS.map((c) => [c.id, c.grudgeAgainst, "confront"] as const),
  ...CHARACTERS.map((c) => [c.id, relationships.from(c.id).at(-1)!.to, "talk_to"] as const),
].slice(0, CONVERSATIONS);

for (const [i, [a, b, purpose]] of pairs.entries()) {
  const r = await brain.converse(side(a), side(b), { purpose, detail: "Lunch in the square." }, "square", moment, 750);
  console.log(`${i + 1}. ${CHARACTER[a].first} and ${CHARACTER[b].first}: ${r.ok ? r.data.headline : `no conversation (${r.reason})`}`);
  if (r.ok) for (const line of r.data.lines) console.log(`     ${CHARACTER[line.speaker].first}: ${line.text}`);
  if (!r.ok && r.reason !== "invalid") break;
}
// One or two of each other kind, so the day estimate rests on measurements too
await brain.plan("gus", now("gus"), moment, 750);
await brain.plan("nadia", now("nadia"), moment, 750);
await brain.react("winifred", now("winifred"), "The power just went out across town.", null, moment, 750);
await brain.reflect("teo", now("teo"), moment, 1390);
await brain.reflect("dorrit", now("dorrit"), moment, 1390);
await brain.newspaper(now("imogen"), ["Dorrit had it out with Cyrus in the bakery."], moment, 1390);

const rows = spending.prepare(`SELECT kind, COUNT(*) AS calls, AVG(cost_usd) AS usd, AVG(input_tokens) AS input, AVG(cache_read_tokens) AS cached,
  AVG(output_tokens) AS output, SUM(status != 'ok') AS failed FROM ai_calls WHERE id > ? GROUP BY kind`)
  .all(last) as { kind: CallKind; calls: number; usd: number; input: number; cached: number; output: number; failed: number }[];

console.log("\nAverage per call");
console.table(Object.fromEntries(rows.map((r) => [r.kind, {
  calls: r.calls, failed: r.failed, "cost ($)": Number(r.usd.toFixed(6)), "input tokens": Math.round(r.input), "cached tokens": Math.round(r.cached), "output tokens": Math.round(r.output),
}])));
const day = rows.reduce((sum, r) => sum + r.usd * TYPICAL_DAY[r.kind], 0);
const callsPerDay = Object.values(TYPICAL_DAY).reduce((a, b) => a + b);
const daysByMoney = config.budgetUsd / day, daysByCalls = config.maxCalls / callsPerDay;
const watchable = Math.min(daysByMoney, daysByCalls);
console.log(`Full town day: about $${day.toFixed(3)} across ${callsPerDay} calls.`);
console.log(`Your daily cap covers about ${watchable.toFixed(1)} town days, or ${((watchable * config.dayLengthMinutes) / 60).toFixed(1)} hours of watching. The ${daysByMoney < daysByCalls ? "dollar" : "call"} limit runs out first.`);
if (rows.length < Object.keys(TYPICAL_DAY).length) console.log("Some kinds of call never ran, so this estimate is low.");
