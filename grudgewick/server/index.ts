import { createServer } from "node:http";
import { join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { z } from "zod";
import { NEWSPAPER_NAME, TOWN_NAME } from "../config/town.ts";
import { CHARACTER_IDS, GOD_KINDS, LETTER_MAX, SPEEDS, type CharacterCard, type CharacterId, type Hello, type Meter, type ServerMessage, type SlowUpdate } from "../shared/types.ts";
import { ClaudeGate, liveTransport, type FailReason } from "./ai/callClaude.ts";
import { Ledger } from "./ai/ledger.ts";
import { mockTransport } from "./ai/mock.ts";
import { loadConfig } from "./config.ts";
import { openDb, readKv, writeKv } from "./db.ts";
import { CHARACTERS } from "./town/characters.ts";
import { World } from "./town/world.ts";

const config = loadConfig();
// Separate files, so practice runs never use up the real budget or put canned lines in anyone's real memories.
const db = openDb(join(config.dataDir, config.mock ? "mock.db" : "live.db"));
const ledger = new Ledger(db, { budgetUsd: config.budgetUsd, maxCalls: config.maxCalls });

const viewers = new Set<WebSocket>();
const watched = () => viewers.size > 0 || config.runUnwatched;

const gate = new ClaudeGate({
  ledger,
  transport: config.mock ? mockTransport(Math.random, 700) : liveTransport(),
  mayRun: watched,
  onProblem: (message) => console.warn(`[claude] ${message}`),
});
gate.setStopped(readKv<boolean>(db, "ai_stopped") ?? false);

const world = new World({
  db, call: gate.callClaude, models: { fast: config.modelFast, deep: config.modelDeep }, dayLengthMinutes: config.dayLengthMinutes,
});

// ---- Messages out ---------------------------------------------------------------------------

const cards: CharacterCard[] = CHARACTERS.map(({ id, name, first, job, age, traits, voice, want, secret, grudge, grudgeAgainst }) =>
  ({ id, name, first, job, age, traits, voice, want, secret, grudge, grudgeAgainst }));
const hello: Hello = { type: "hello", town: TOWN_NAME, newspaper: NEWSPAPER_NAME, cards };

const QUIET: Record<FailReason, string> = {
  stopped: "You switched AI calls off. The town is quiet today.",
  budget: "Today's budget is used up. The town is quiet today.",
  calls: "Today's calls are used up. The town is quiet today.",
  no_viewer: "Nobody was watching. The town is waking up.",
  no_price: "This model has no price set, so calls are blocked. The town is quiet today.",
  bad_key: "The API key is missing or was rejected. Check .env, then restart. The town is quiet today.",
  invalid: "", // one odd reply is not worth a notice
  error: "Claude can't be reached. The town is quiet today.",
};

function quietReason(): string | null {
  if (gate.stopped) return QUIET.stopped;
  const blocked = ledger.blockedBy(0);
  if (blocked) return QUIET[blocked];
  const last = gate.lastFailure;
  return last && last !== "no_viewer" && last !== "stopped" ? QUIET[last] || null : null;
}

function meter(): Meter {
  const { spent, calls } = ledger.totals();
  return {
    mock: config.mock, spentToday: spent, budget: config.budgetUsd, callsToday: calls, maxCalls: config.maxCalls,
    perTownDay: ledger.perTownDay(world.day), projectedMonth: ledger.projectedMonth(), stopped: gate.stopped, quiet: quietReason(),
  };
}

const slow = (): SlowUpdate => ({ type: "slow", relationships: world.relationships.all(), drama: world.dramaFeed(), papers: world.papers(), meter: meter() });
const send = (to: WebSocket, message: ServerMessage | { type: "notice"; text: string }) => {
  if (to.readyState === to.OPEN) to.send(JSON.stringify(message));
};
const broadcast = (message: ServerMessage) => viewers.forEach((v) => send(v, message));

// ---- Messages in ----------------------------------------------------------------------------

const Command = z.discriminatedUnion("type", [
  z.object({ type: z.literal("pause"), on: z.boolean() }),
  z.object({ type: z.literal("speed"), value: z.union(SPEEDS.map((s) => z.literal(s))) }),
  z.object({ type: z.literal("stop_ai"), on: z.boolean() }),
  z.object({ type: z.literal("inspect"), id: z.enum(CHARACTER_IDS) }),
  z.object({
    type: z.literal("god"), kind: z.enum(GOD_KINDS),
    text: z.string().max(LETTER_MAX).optional(), to: z.enum(CHARACTER_IDS).optional(),
  }),
]);

function handle(from: WebSocket, raw: string): void {
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return; }
  const parsed = Command.safeParse(json);
  if (!parsed.success) return;
  const command = parsed.data;
  switch (command.type) {
    case "pause": world.paused = command.on; break;
    case "speed": world.speed = command.value; break;
    case "stop_ai":
      gate.setStopped(command.on);
      writeKv(db, "ai_stopped", command.on);
      break;
    case "inspect": return send(from, world.profile(command.id as CharacterId));
    case "god": {
      const problem = world.god(command.kind, { text: command.text, to: command.to });
      if (problem) send(from, { type: "notice", text: problem });
      break;
    }
  }
  broadcast(world.snapshot());
  broadcast(slow());
}

// ---- Server ---------------------------------------------------------------------------------

/** Only pages served from this machine may connect, so another website cannot spend your budget. */
function isLocalPage(origin: string | undefined): boolean {
  if (!origin) return false;
  try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname); } catch { return false; }
}

const http = createServer((_, res) => res.writeHead(404).end());
const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 4096, verifyClient: ({ origin }: { origin?: string }) => isLocalPage(origin) });

wss.on("connection", (socket) => {
  viewers.add(socket);
  send(socket, hello);
  send(socket, world.snapshot());
  send(socket, slow());
  socket.on("message", (data) => handle(socket, String(data)));
  socket.on("close", () => viewers.delete(socket));
  socket.on("error", () => socket.close());
});

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const elapsed = Math.min(0.5, (now - last) / 1000);
  last = now;
  // With nobody watching, time stands still, so the story is where you left it.
  if (!watched()) return;
  try { world.tick(elapsed); } catch (error) { console.error("[town] Skipped a beat:", error); }
  broadcast(world.snapshot());
}, 100);
setInterval(() => broadcast(slow()), 1000);
setInterval(() => world.save(), 5000);

function shutDown(): void {
  world.save();
  db.close();
  process.exit(0);
}
process.on("SIGINT", shutDown);
process.on("SIGTERM", shutDown);

http.listen(config.port, "127.0.0.1", () => {
  console.log(`${TOWN_NAME} is awake in ${config.mock ? "mock mode (canned lines, no spending)" : `live mode (cap: $${config.budgetUsd.toFixed(2)} and ${config.maxCalls} calls a day)`}.`);
  console.log("Open http://localhost:5173 to watch.");
});
http.on("error", (error: NodeJS.ErrnoException) => {
  console.error(error.code === "EADDRINUSE" ? `Port ${config.port} is in use. Set a different PORT in .env.` : error);
  process.exit(1);
});
