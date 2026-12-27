import { PLACE, placeAt } from "../../shared/map.ts";
import {
  CHARACTER_IDS, LETTER_MAX,
  type ActionType, type CharacterId, type DramaItem, type GodKind, type LocationId, type Paper, type Profile, type Snapshot, type Tile,
} from "../../shared/types.ts";
import { Brain, type Moment, type PersonNow } from "../ai/brain.ts";
import type { CallClaude } from "../ai/callClaude.ts";
import { speak } from "../ai/mock.ts";
import type { Conversation, Move, Reaction } from "../ai/schemas.ts";
import { readKv, writeKv, type Db } from "../db.ts";
import { whyImpossible, type ActionContext } from "./actions.ts";
import { CHARACTER, CHARACTERS, minutes, ROUNDS } from "./characters.ts";
import { DAY, mentioned, MemoryStore } from "./memory.ts";
import { findPath } from "./pathfind.ts";
import { ChangeLimit, Relationships } from "./relationships.ts";

const WALK_SPEED = 2.7; // tiles per second at normal speed
const NIGHT_START = 23 * 60;
const NIGHT_END = 4 * 60 + 40;
/** Night is squeezed into this share of the real day, because sleeping people are poor television. */
const NIGHT_SHARE = 0.05;
const NIGHT_MINUTES = DAY - NIGHT_START + NIGHT_END;
const START_CLOCK = 7 * 60 + 12;

const TALK_DISTANCE = 1.9;
const EARSHOT = 5;
const CHAT_GAP_SECONDS = 16; // breathing room between one conversation starting and the next
const MAX_CHATS_AT_ONCE = 2;
const MAX_CHATS_PER_DAY = 40;
const PAIR_COOLDOWN = 210; // town minutes
const PERSON_COOLDOWN = 35;
const MAX_ERRANDS = 4;
const MAX_REACTIONS_PER_DAY = 12;

interface Errand { move: Move; at: number; expires: number }

interface CharacterState {
  id: CharacterId;
  x: number;
  y: number;
  path: Tile[];
  asleep: boolean;
  activity: string;
  mood: string;
  goal: string;
  items: string[];
  destination: { place: LocationId | "bed"; spot: Tile } | null;
  override: { place: LocationId; until: number; activity: string } | null;
  errands: Errand[];
  pursuit: Errand | null;
  avoiding: Partial<Record<CharacterId, number>>;
  plannedDay: number;
  reflectedDay: number;
  lastChat: number;
}

interface Chat {
  id: number;
  a: CharacterId;
  b: CharacterId;
  purpose: string;
  place: LocationId | null;
  lines: Conversation["lines"] | null;
  index: number;
  nextAt: number;
  result: Conversation | null;
  heat: number;
}

interface Visitor { name: string; rumor: string; x: number; y: number; path: Tile[]; stops: Tile[]; waitUntil: number }

interface SavedState {
  clock: number;
  rng: number;
  characters: CharacterState[];
  events: { kind: GodKind; until: number }[];
  visitor: Visitor | null;
  lostItem: { x: number; y: number; name: string; owner: CharacterId } | null;
  chatsToday: number;
  reactionsToday: number;
  countedDay: number;
  paperDay: number;
  pairs: Record<string, number>;
  nextId: number;
  paused: boolean;
  speed: number;
}

/** Every story needs an opening scene. Cyrus walks into the bakery to check prices, and Dorrit is waiting. */
const OPENING: Errand = {
  move: { action: "confront", person: "cyrus", place: null, item: null, why: "He has walked into her own bakery to check her prices, with Gran's recipe on his conscience" },
  at: 7 * 60 + 25, expires: 9 * 60,
};

const STRANGERS = [
  { name: "The man with the clipboard", look: "a man with a clipboard who keeps looking at weighing scales", rumor: "The man with the clipboard inspects weighing scales for a living.", truth: "The man with the clipboard is on holiday. It's a crossword.", rattles: ["teo", "gus"] },
  { name: "The woman in the good coat", look: "a woman in a very good coat, asking who writes the letters page", rumor: "The woman in the good coat is an editor from a city paper.", truth: "The woman in the good coat was lost and looking for the motorway.", rattles: ["imogen", "winifred"] },
  { name: "The man with the flour", look: "a man handing out free samples from a flour company", rumor: "The flour man says every bag has a famous plum loaf recipe on the back.", truth: "The flour man was telling the truth. Nobody listened.", rattles: ["dorrit", "cyrus"] },
  { name: "The pickle salesman", look: "a pickle salesman asking who ordered forty-three baskets", rumor: "The pickle salesman knows exactly who eats all those pickles.", truth: "The pickle salesman only knows the bar's address.", rattles: ["ansel", "marlo"] },
] as const;

const EVENT_LABEL: Record<GodKind, string> = {
  power_outage: "The power is out", festival: "Festival in the square", lost_wallet: "Someone lost a wallet",
  anonymous_letter: "An anonymous letter", stranger: "A stranger is in town",
};

export interface WorldOptions {
  db: Db;
  call: CallClaude;
  models: { fast: string; deep: string };
  dayLengthMinutes: number;
  seed?: number;
  /** Lines stay up long enough to read. Tests turn this down. */
  readingPace?: number;
}

export class World {
  readonly memory: MemoryStore;
  readonly relationships: Relationships;
  private readonly brain: Brain;
  private readonly db: Db;
  private readonly options: WorldOptions;
  private s: SavedState;
  private seconds = 0;
  private lastChatStart = -CHAT_GAP_SECONDS;
  private chats: Chat[] = [];
  private thoughts = new Map<CharacterId, { text: string; until: number }>();
  /** Claude calls whose answers have not arrived yet */
  private readonly pending = new Set<Promise<void>>();

  constructor(options: WorldOptions) {
    this.options = options;
    this.db = options.db;
    this.memory = new MemoryStore(options.db);
    this.relationships = new Relationships(options.db);
    this.brain = new Brain({ call: options.call, models: options.models, memory: this.memory, relationships: this.relationships });
    this.s = readKv<SavedState>(this.db, "world") ?? this.freshState(options.seed ?? Date.now());
  }

  private freshState(seed: number): SavedState {
    return {
      clock: START_CLOCK, rng: seed >>> 0, events: [], visitor: null, lostItem: null, chatsToday: 0, reactionsToday: 0,
      countedDay: 1, paperDay: 0, pairs: {}, nextId: 1, paused: false, speed: 1,
      characters: CHARACTERS.map((c) => ({
        id: c.id, x: c.bed[0], y: c.bed[1], path: [], asleep: true, activity: "sleeping", mood: c.mood, goal: c.want,
        items: [c.item], destination: null, override: null, errands: c.id === "dorrit" ? [OPENING] : [], pursuit: null, avoiding: {},
        plannedDay: 0, reflectedDay: 0, lastChat: 0,
      })),
    };
  }

  save(): void {
    writeKv(this.db, "world", this.s);
  }

  // ---- Time -------------------------------------------------------------------------------

  get clock(): number { return this.s.clock; }
  get day(): number { return Math.floor(this.s.clock / DAY) + 1; }
  get minute(): number { return this.s.clock % DAY; }
  get paused(): boolean { return this.s.paused; }
  set paused(value: boolean) { this.s.paused = value; }
  get speed(): number { return this.s.speed; }
  set speed(value: number) { this.s.speed = value; }

  private isNight(): boolean { return this.minute >= NIGHT_START || this.minute < NIGHT_END; }

  private minutesPerSecond(): number {
    const realDay = this.options.dayLengthMinutes * 60;
    return this.isNight() ? NIGHT_MINUTES / (realDay * NIGHT_SHARE) : (DAY - NIGHT_MINUTES) / (realDay * (1 - NIGHT_SHARE));
  }

  private rng = (): number => {
    this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0;
    let t = this.s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /** Advance by real seconds. Speed is applied here, in small steps so nobody walks through a wall. */
  tick(realSeconds: number): void {
    if (this.s.paused) return;
    for (let left = realSeconds * this.s.speed; left > 1e-6; left -= 0.2) this.step(Math.min(0.2, left));
  }

  private step(dt: number): void {
    this.seconds += dt;
    this.s.clock += dt * this.minutesPerSecond();
    this.s.events = this.s.events.filter((e) => e.until > this.s.clock);
    if (this.s.countedDay !== this.day) {
      this.s.countedDay = this.day;
      this.s.chatsToday = 0;
      this.s.reactionsToday = 0;
    }
    for (const c of this.s.characters) this.stepCharacter(c, dt);
    this.stepChats();
    this.stepVisitor(dt);
    this.maybeStartChat();
    this.maybeFindWallet();
    this.maybeEndDay();
  }

  /** Wait for every outstanding Claude reply to be applied. Used by tests and scripts. */
  async settle(): Promise<void> {
    while (this.pending.size) await Promise.all(this.pending);
  }

  private background(work: Promise<void>): void {
    const tracked = work.catch((error) => console.error("[town] A character lost their train of thought:", error))
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }

  // ---- People -----------------------------------------------------------------------------

  private who(id: CharacterId): CharacterState { return this.s.characters[CHARACTER_IDS.indexOf(id)]!; }
  private now(c: CharacterState): PersonNow { return { mood: c.mood, goal: c.goal, items: c.items }; }
  private chatOf(id: CharacterId): Chat | undefined { return this.chats.find((c) => c.a === id || c.b === id); }
  private event(kind: GodKind): boolean { return this.s.events.some((e) => e.kind === kind); }

  private moment(): Moment {
    const m = Math.floor(this.minute);
    return {
      day: this.day,
      time: `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
      townNews: this.s.events.map((e) => EVENT_LABEL[e.kind]),
    };
  }

  private readonly rules: ActionContext = {
    isAsleep: (id) => this.who(id).asleep,
    holds: (id, item) => this.who(id).items.includes(item),
    isOpen: (place) => !(this.event("power_outage") && place !== "square" && place !== "dock" && !place.startsWith("home")),
    knowsGossip: (id, except) => this.memory.all(id).some((m) => m.factId !== null && m.heardFrom !== except && !m.people.includes(except)),
  };

  private routineNow(c: CharacterState): { place: LocationId | "bed"; activity: string } {
    const m = this.minute;
    const routine = CHARACTER[c.id].routine;
    let current = routine.at(-1)!;
    routine.forEach((step, i) => {
      // A few minutes of drift, different each day, so the town never moves in lockstep
      const drift = ((this.day * 7 + i * 5 + CHARACTER_IDS.indexOf(c.id) * 3) % 11) - 5;
      if (m >= minutes(step[0]) + drift) current = step;
    });
    const [, place, activity] = current;
    if (place === "bed") return { place, activity };
    if (this.event("festival")) return { place: "square", activity: "enjoying the festival" };
    if (this.event("power_outage") && (place === "rounds" || !this.rules.isOpen(place))) return { place: "square", activity: "complaining about the power cut" };
    if (place === "rounds") {
      const [morning, afternoon] = ROUNDS[(this.day - 1) % ROUNDS.length]!;
      const spot = m < 12 * 60 ? morning : afternoon;
      return { place: spot, activity: m < 12 * 60 ? `fixing something at ${PLACE[spot].name}` : `nearly done at ${PLACE[spot].name}` };
    }
    return { place, activity };
  }

  private stepCharacter(c: CharacterState, dt: number): void {
    if (this.chatOf(c.id)) return;
    const wanted = this.routineNow(c);

    if (wanted.place === "bed") {
      c.pursuit = null;
      c.override = null;
      this.headTo(c, "bed", wanted.activity);
      this.walk(c, dt);
      if (!c.path.length && !c.asleep) c.asleep = true;
      if (c.asleep) c.activity = "sleeping";
      return;
    }
    if (c.asleep) {
      c.asleep = false;
      c.avoiding = {};
    }
    if (c.plannedDay !== this.day) {
      c.plannedDay = this.day;
      this.planDay(c);
    }

    if (c.override && c.override.until <= this.s.clock) c.override = null;
    c.errands = c.errands.filter((e) => e.expires > this.s.clock);
    if (c.pursuit && c.pursuit.expires <= this.s.clock) c.pursuit = null;
    if (!c.pursuit) this.beginErrand(c);
    if (c.pursuit) this.pursue(c, c.pursuit);
    else if (c.override) this.headTo(c, c.override.place, c.override.activity);
    else this.headTo(c, wanted.place, wanted.activity);
    this.walk(c, dt);
  }

  private headTo(c: CharacterState, place: LocationId | "bed", activity: string): void {
    c.activity = activity;
    if (c.destination?.place === place) return;
    const spot = place === "bed" ? CHARACTER[c.id].bed : this.freeSpot(c, place);
    c.destination = { place, spot };
    c.path = findPath([Math.round(c.x), Math.round(c.y)], spot) ?? [];
  }

  private freeSpot(c: CharacterState, id: LocationId): Tile {
    const place = PLACE[id];
    const regular = CHARACTER[c.id].workplace === id && c.id !== "teo";
    const isTaken = ([x, y]: Tile) => this.s.characters.some((o) => o !== c && o.destination?.spot[0] === x && o.destination.spot[1] === y);
    if (regular || (place.id.startsWith("home_") && CHARACTER[c.id].home === id)) return place.work;
    if (id === "garden" && !isTaken(place.work)) return place.work;
    const free = place.visit.filter((spot) => !isTaken(spot));
    const options = free.length ? free : place.visit;
    return options[Math.floor(this.rng() * options.length)]!;
  }

  private walk(c: { x: number; y: number; path: Tile[] }, dt: number): void {
    let left = WALK_SPEED * dt;
    while (left > 0 && c.path.length) {
      const [tx, ty] = c.path[0]!;
      const d = Math.hypot(tx - c.x, ty - c.y);
      if (d <= left) {
        [c.x, c.y] = [tx, ty];
        c.path.shift();
        left -= d;
      } else {
        c.x += ((tx - c.x) / d) * left;
        c.y += ((ty - c.y) / d) * left;
        left = 0;
      }
    }
  }

  // ---- Choices ----------------------------------------------------------------------------

  private planDay(c: CharacterState): void {
    const day = this.day;
    this.background(this.brain.plan(c.id, this.now(c), this.moment(), this.s.clock).then((r) => {
      if (!r.ok || this.day !== day) return;
      const plan = r.data;
      c.mood = trim(plan.mood, 40);
      c.goal = trim(plan.goal, 140);
      this.think(c.id, plan.thought);
      // One move each for the morning, afternoon and evening, at a different time for everyone
      const slots = [8.6, 13, 18.7].map((h) => (day - 1) * DAY + (h + this.rng() * 2.8) * 60).filter((at) => at > this.s.clock);
      plan.moves.slice(0, 3).forEach((move, i) => this.addErrand(c, move, slots[i] ?? this.s.clock + 60 * (i + 1)));
    }));
  }

  private addErrand(c: CharacterState, move: Move, at: number): void {
    if (c.errands.length >= MAX_ERRANDS) return;
    c.errands.push({ move, at, expires: at + 150 });
  }

  /** Start the next errand that is due and possible. Impossible ones are dropped. */
  private beginErrand(c: CharacterState): void {
    const i = c.errands.findIndex((e) => e.at <= this.s.clock);
    if (i < 0) return;
    const [errand] = c.errands.splice(i, 1) as [Errand];
    const { move } = errand;
    const problem = whyImpossible(c.id, move, this.rules);
    if (problem === "they are asleep") c.errands.push({ ...errand, at: this.s.clock + 10 }); // wait until they are up
    if (problem) return;
    const quiet = move.action === "go_to" || move.action === "work" || move.action === "avoid";
    if (!quiet && this.s.chatsToday >= this.chatAllowance() + 2) {
      c.errands.push({ ...errand, at: this.s.clock + 15 }); // the town is busy talking, so try again shortly
      return;
    }
    if (move.action === "go_to") c.override = { place: move.place!, until: this.s.clock + 50, activity: trim(move.why, 60) || `visiting ${PLACE[move.place!].name}` };
    else if (move.action === "work") c.override = { place: CHARACTER[c.id].workplace, until: this.s.clock + 90, activity: "burying themselves in work" };
    else if (move.action === "avoid") c.avoiding[move.person!] = this.day * DAY;
    else {
      c.pursuit = { ...errand, expires: this.s.clock + 75 };
      c.destination = null;
    }
  }

  private pursue(c: CharacterState, errand: Errand): void {
    const target = this.who(errand.move.person!);
    if (whyImpossible(c.id, errand.move, this.rules)) {
      c.pursuit = null;
      c.path = [];
      return;
    }
    c.activity = PURSUIT[errand.move.action]!(CHARACTER[target.id].first);
    if (distance(c, target) <= TALK_DISTANCE) {
      c.path = [];
      if (this.chatOf(target.id) || this.chats.length > MAX_CHATS_AT_ONCE) return; // wait for them to finish
      c.pursuit = null;
      if (this.s.chatsToday >= MAX_CHATS_PER_DAY) return;
      this.arrive(c, target, errand.move);
      return;
    }
    const end = c.path.at(-1);
    if (!end || Math.hypot(end[0] - target.x, end[1] - target.y) > 1.6) {
      const goal: Tile = [Math.round(target.x), Math.round(target.y)];
      c.path = findPath([Math.round(c.x), Math.round(c.y)], goal) ?? [];
      if (!c.path.length) c.pursuit = null;
    }
  }

  private arrive(c: CharacterState, target: CharacterState, move: Move): void {
    const [me, them] = [CHARACTER[c.id], CHARACTER[target.id]];
    if (move.action === "take_item") {
      c.items = c.items.filter((i) => i !== move.item);
      target.items = target.items.filter((i) => i !== move.item);
      c.items.push(move.item!);
      this.drama(`${me.first} pinched ${them.first}'s ${bare(move.item!)}.`, 7, [c.id, target.id], false);
      this.remember(c.id, `I took ${them.first}'s ${bare(move.item!)}. Nobody saw.`, [target.id], 6);
      this.remember(target.id, `My ${bare(move.item!)} has vanished. ${me.first} was standing right next to me.`, [c.id], 6);
      this.think(c.id, "Nobody saw that.");
      return;
    }
    if (move.action === "give_item") {
      c.items = c.items.filter((i) => i !== move.item);
      target.items.push(move.item!);
      this.drama(`${me.first} gave ${them.first} ${withArticle(move.item!)}.`, 5, [c.id, target.id], true);
      this.remember(target.id, `${me.first} gave me ${withArticle(move.item!)}.`, [c.id], 5);
    }
    const detail = move.action === "give_item" ? `${me.first} just handed over ${withArticle(move.item!)}. ${move.why}` : move.why;
    this.startChat(c.id, target.id, move.action, trim(detail, 160));
  }

  // ---- Conversations ----------------------------------------------------------------------

  private isFree(c: CharacterState): boolean { return !c.asleep && !c.pursuit && !this.chatOf(c.id); }

  /** The code decides who talks: people near each other, favoring strong feelings and fresh pairs. */
  private maybeStartChat(): void {
    if (this.seconds - this.lastChatStart < CHAT_GAP_SECONDS * (this.event("festival") ? 0.6 : 1)) return;
    if (this.chats.length >= MAX_CHATS_AT_ONCE || this.isNight() || this.s.chatsToday >= this.chatAllowance()) return;
    let best: { a: CharacterState; b: CharacterState; score: number } | null = null;
    const cs = this.s.characters;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i]!, b = cs[j]!;
      if (!this.isFree(a) || !this.isFree(b) || distance(a, b) > 2.6 || a.avoiding[b.id] || b.avoiding[a.id]) continue;
      if (placeAt(a.x, a.y) !== placeAt(b.x, b.y)) continue; // no talking through walls
      if (this.s.clock - Math.max(a.lastChat, b.lastChat) < PERSON_COOLDOWN) continue;
      if (this.s.clock - (this.s.pairs[pair(a.id, b.id)] ?? -DAY) < PAIR_COOLDOWN) continue;
      const feeling = Math.max(Math.abs(this.relationships.get(a.id, b.id).score), Math.abs(this.relationships.get(b.id, a.id).score));
      const score = feeling / 50 + this.rng();
      if (!best || score > best.score) best = { a, b, score };
    }
    if (!best) return;
    const { a, b } = best;
    // Whoever feels more strongly speaks first
    const first = Math.abs(this.relationships.get(a.id, b.id).score) >= Math.abs(this.relationships.get(b.id, a.id).score) ? a : b;
    this.startChat(first.id, first === a ? b.id : a.id, "ran_into_each_other", "They happened to be in the same spot.");
  }

  /** Spread the day's conversations out, so there are still some left when the bar fills up. */
  private chatAllowance(): number {
    const awake = (this.minute - 7 * 60) / (15 * 60);
    return Math.min(MAX_CHATS_PER_DAY, 4 + (MAX_CHATS_PER_DAY - 4) * Math.max(0, awake));
  }

  private startChat(a: CharacterId, b: CharacterId, purpose: string, detail: string): void {
    const [ca, cb] = [this.who(a), this.who(b)];
    const place = placeAt(ca.x, ca.y);
    const chat: Chat = { id: this.s.nextId++, a, b, purpose, place, lines: null, index: -1, nextAt: 0, result: null, heat: 1 };
    this.chats.push(chat);
    this.lastChatStart = this.seconds;
    this.s.chatsToday++;
    this.s.pairs[pair(a, b)] = this.s.clock;
    // Whatever goes wrong, these two must get something to say, or they would stand there forever.
    const reply = async () => this.brain.converse({ id: a, now: this.now(ca) }, { id: b, now: this.now(cb) }, { purpose, detail }, place, this.moment(), this.s.clock);
    this.background(reply().catch((error) => {
      console.error("[town] Could not set up a conversation:", error);
      return { ok: false as const };
    }).then((r) => {
      const lines = r.ok ? r.data.lines.filter((l) => l.speaker === a || l.speaker === b).slice(0, 8).map((l) => ({ speaker: l.speaker, text: trim(l.text, 180) })) : [];
      if (r.ok && lines.length >= 2) {
        chat.lines = lines;
        chat.result = r.data;
        chat.heat = clampInt(r.data.heat, 1, 10);
      } else chat.lines = this.smallTalk(a, b);
      chat.nextAt = this.seconds;
    }));
  }

  /** What people say when Claude is unavailable. It changes nothing between them. */
  private smallTalk(a: CharacterId, b: CharacterId): Conversation["lines"] {
    const tone = (from: CharacterId, to: CharacterId) => (this.relationships.get(from, to).score < -20 ? "cold" : "plain");
    return [
      { speaker: a, text: speak(this.rng, a, tone(a, b), b) },
      { speaker: b, text: speak(this.rng, b, tone(b, a), a) },
    ];
  }

  private stepChats(): void {
    for (const chat of [...this.chats]) {
      if (!chat.lines || this.seconds < chat.nextAt) continue;
      chat.index++;
      const line = chat.lines[chat.index];
      if (line) {
        chat.nextAt = this.seconds + (this.options.readingPace ?? 1) * Math.min(5.5, 1.5 + line.text.length * 0.045);
        continue;
      }
      this.chats.splice(this.chats.indexOf(chat), 1);
      for (const id of [chat.a, chat.b]) this.who(id).lastChat = this.s.clock;
      if (chat.result) this.finishChat(chat, chat.result);
    }
  }

  /** Apply what the conversation changed, inside the rules. */
  private finishChat(chat: Chat, result: Conversation): void {
    const pairIds = [chat.a, chat.b];
    const other = (id: CharacterId) => (id === chat.a ? chat.b : chat.a);
    const inChat = (id: CharacterId) => pairIds.includes(id);
    const headline = trim(result.headline, 180);
    this.db.prepare("INSERT INTO conversations (clock, a, b, place, purpose, source, content) VALUES (?, ?, ?, ?, ?, 'claude', ?)")
      .run(this.s.clock, chat.a, chat.b, chat.place ?? "road", chat.purpose, JSON.stringify(result));

    const limit = new ChangeLimit();
    for (const e of result.effects) if (inChat(e.who) && e.toward === other(e.who)) this.feel(e.who, e.toward, e.change, e.reason, limit);
    for (const m of result.moods) if (inChat(m.who)) this.who(m.who).mood = trim(m.mood, 40);

    // A heated conversation is itself an event that others can see and pass on.
    let factId: string | null = null;
    if (chat.heat >= 5) {
      factId = `event-${this.s.nextId++}`;
      this.memory.addFact({ id: factId, truth: headline, about: pairIds, upends: null }, this.day);
      this.drama(headline, chat.heat, pairIds, true);
    }
    for (const id of pairIds) this.memory.add({ owner: id, text: headline, clock: this.s.clock, people: [other(id)], importance: Math.max(2, chat.heat - 1), factId });
    if (factId) {
      const [ca, cb] = [this.who(chat.a), this.who(chat.b)];
      for (const c of this.s.characters) {
        if (inChat(c.id) || c.asleep || placeAt(c.x, c.y) !== chat.place || Math.min(distance(c, ca), distance(c, cb)) > EARSHOT) continue;
        this.memory.add({ owner: c.id, text: headline, clock: this.s.clock, people: pairIds, importance: Math.max(3, chat.heat - 3), factId });
      }
    }

    for (const g of result.gossip.slice(0, 3)) {
      if (!inChat(g.teller)) continue;
      const known = this.memory.all(g.teller).find((m) => `m${m.id}` === g.id);
      // They can only pass on something they actually know.
      if (known) this.hear(other(g.teller), g.teller, known, trim(g.as_told, 180), g.honest);
    }

    for (const { who, move } of result.next.slice(0, 2)) if (inChat(who)) this.addErrand(this.who(who), move, this.s.clock + 12 + this.rng() * 25);
  }

  /** Gossip travels. A false story can never turn true by being repeated. */
  private hear(listener: CharacterId, teller: CharacterId, told: { factId: string | null; isTrue: boolean; importance: number; people: CharacterId[] }, text: string, honest: boolean): void {
    if (!told.factId) return;
    const fact = this.memory.fact(told.factId);
    if (!fact || !text) return;
    const isTrue = told.isTrue && honest;
    const before = this.memory.version(listener, fact.id);
    if (before?.isTrue) return; // they already know what really happened
    this.memory.replaceVersion({
      owner: listener, text, clock: this.s.clock, people: fact.about.filter((p) => p !== listener), factId: fact.id,
      importance: isTrue && !fact.id.startsWith("event-") ? 9 : Math.max(4, told.importance - 1), source: "gossip", heardFrom: teller, isTrue,
    });
    if (fact.id.startsWith("event-")) return;
    const [L, T] = [CHARACTER[listener], CHARACTER[teller]];
    if (!isTrue) {
      this.drama(`${T.first} told ${L.first}: "${text}" That's not what happened.`, 6, [teller, listener], false);
      return;
    }
    this.drama(`${L.first} found out the truth from ${T.first}: ${fact.truth}`, fact.upends === listener ? 10 : 8, [listener, teller], false);
    if (fact.upends === listener || fact.about.includes(listener)) {
      const culprit = fact.about.find((p) => p !== listener && p !== CHARACTER[listener].grudgeAgainst) ?? fact.about.find((p) => p !== listener) ?? null;
      this.react(listener, `${T.first} just told you the truth: "${text}" ${before ? `Until now you believed: "${before.text}"` : ""}`, culprit);
    }
  }

  // ---- Reactions --------------------------------------------------------------------------

  private react(id: CharacterId, cause: string, culprit: CharacterId | null, fallback?: () => void): void {
    const c = this.who(id);
    if (this.s.reactionsToday >= MAX_REACTIONS_PER_DAY) return void fallback?.();
    this.s.reactionsToday++;
    this.background(this.brain.react(id, this.now(c), cause, culprit, this.moment(), this.s.clock).then((r) => {
      if (r.ok) this.applyReaction(c, r.data);
      else {
        this.think(id, speak(this.rng, id, "shock", culprit ?? id));
        fallback?.();
      }
    }));
  }

  private applyReaction(c: CharacterState, r: Reaction): void {
    const limit = new ChangeLimit();
    c.mood = trim(r.mood, 40);
    this.think(c.id, r.thought);
    this.remember(c.id, trim(r.memory, 200), mentioned(r.memory).filter((p) => p !== c.id), 7);
    for (const e of r.effects.slice(0, 2)) this.feel(c.id, e.toward, e.change, e.reason, limit);
    if (r.move) this.addErrand(c, r.move, this.s.clock + 8);
  }

  private feel(from: CharacterId, to: CharacterId, change: number, reason: string, limit: ChangeLimit): void {
    const before = this.relationships.get(from, to)?.score;
    if (before === undefined) return;
    const after = before + this.relationships.change(from, to, change, trim(reason, 120), limit);
    const [f, t] = [CHARACTER[from].first, CHARACTER[to].first];
    if (before > -40 && after <= -40) this.drama(`${f} now has a proper grudge against ${t}. "${trim(reason, 120)}"`, 8, [from, to], false);
    else if (before <= -40 && after > -40) this.drama(`${f} is no longer holding a grudge against ${t}. "${trim(reason, 120)}"`, 8, [from, to], false);
    else if (before < 50 && after >= 50) this.drama(`${f} now counts ${t} as a real friend.`, 7, [from, to], false);
  }

  private think(id: CharacterId, text: string): void {
    const line = trim(text, 140);
    if (line) this.thoughts.set(id, { text: line, until: this.seconds + 5.5 });
  }

  private remember(owner: CharacterId, text: string, people: CharacterId[], importance: number): void {
    this.memory.add({ owner, text, people, importance, clock: this.s.clock });
  }

  private drama(text: string, importance: number, people: CharacterId[], isPublic: boolean): void {
    this.db.prepare("INSERT INTO drama (clock, importance, text, people, public) VALUES (?, ?, ?, ?, ?)")
      .run(this.s.clock, clampInt(importance, 1, 10), text, JSON.stringify(people), isPublic ? 1 : 0);
  }

  // ---- Night ------------------------------------------------------------------------------

  private maybeEndDay(): void {
    if (this.minute < NIGHT_START || this.s.paperDay >= this.day + 1) return;
    const day = this.day;
    const since = (day - 1) * DAY;
    this.s.paperDay = day + 1;
    // The paper goes first so Imogen still has her full day of memories to twist.
    const seen = (this.db.prepare("SELECT text FROM drama WHERE clock >= ? AND public = 1 ORDER BY importance DESC, id DESC LIMIT 6").all(since) as { text: string }[]).map((r) => r.text);
    const paper = this.brain.newspaper(this.now(this.who("imogen")), seen, this.moment(), this.s.clock).then((r) => {
      if (!r.ok) return;
      const d = r.data;
      const content: Paper = {
        day: day + 1, headline: trim(d.headline, 90), lead: trim(d.lead, 800), second_headline: trim(d.second_headline, 90),
        second_story: trim(d.second_story, 500), gossip: trim(d.gossip, 300), letter: trim(d.letter, 400), letter_signed: trim(d.letter_signed, 60),
      };
      this.db.prepare("INSERT OR REPLACE INTO papers (day, content) VALUES (?, ?)").run(day + 1, JSON.stringify(content));
    });
    this.background(paper);
    for (const c of this.s.characters) {
      if (c.reflectedDay === day) continue;
      c.reflectedDay = day;
      this.background(paper.then(() => this.brain.reflect(c.id, this.now(c), this.moment(), this.s.clock)).then((r) => {
        if (!r.ok) return;
        this.memory.condense(c.id, since, this.s.clock, r.data.memories.map((m) => ({ text: trim(m.text, 220), importance: m.importance })));
        const limit = new ChangeLimit();
        for (const e of r.data.effects.slice(0, 3)) this.feel(c.id, e.toward, e.change, e.reason, limit);
        c.mood = trim(r.data.mood, 40);
      }));
    }
  }

  // ---- God mode ---------------------------------------------------------------------------

  /** Returns a problem to show the viewer, or null when it worked. */
  god(kind: GodKind, detail: { text?: string; to?: CharacterId } = {}): string | null {
    const awake = this.s.characters.filter((c) => !c.asleep);
    if (!awake.length && kind !== "festival") return "Everyone is asleep. Try again in the morning.";
    const all = [...awake.map((c) => c.id)];
    const tellAll = (text: string, importance: number) => all.forEach((id) => this.remember(id, text, [], importance));

    switch (kind) {
      case "power_outage": {
        if (this.event(kind)) return "The power is already out.";
        this.s.events.push({ kind, until: this.s.clock + 120 });
        this.drama("The power went out across town. Everyone is outside, blaming each other.", 7, [], true);
        tellAll("The power went out and everyone ended up in the square, annoyed.", 5);
        this.reactAwake(["teo", "winifred"], "The power just went out across the whole town. People are gathering in the square and looking for someone to blame.");
        return null;
      }
      case "festival": {
        if (this.event(kind)) return "The festival is already on.";
        if (this.minute < 7 * 60 || this.minute > 20 * 60) return "Festivals start between 7 in the morning and 8 at night.";
        this.s.events.push({ kind, until: this.s.clock + 180 });
        this.drama("A festival has started in the square. Attendance is compulsory, socially speaking.", 6, [], true);
        tellAll("There was a surprise festival in the square and everyone had to be nice.", 5);
        this.reactAwake(["dorrit", "winifred"], "A surprise festival has just started in the square. The whole town will be there, enemies included.");
        return null;
      }
      case "lost_wallet": {
        if (this.s.lostItem) return `${CHARACTER[this.s.lostItem.owner].first} is still missing a wallet.`;
        const owner = awake[Math.floor(this.rng() * awake.length)]!;
        const spots: Tile[] = [[22, 11], [16, 14], [25, 9], [20, 17], [10, 13], [32, 13]];
        const [x, y] = spots[Math.floor(this.rng() * spots.length)]!;
        const name = `${CHARACTER[owner.id].first}'s wallet`;
        this.s.lostItem = { x, y, name, owner: owner.id };
        this.drama(`${CHARACTER[owner.id].first} has lost a wallet. It is lying in the open.`, 6, [owner.id], true);
        this.remember(owner.id, "My wallet is gone. Someone in this town has it, I'm sure of it.", [], 7);
        this.think(owner.id, "Where is my wallet?");
        return null;
      }
      case "anonymous_letter": {
        const text = cleanLetter(detail.text ?? "");
        if (!text) return "Write something in the letter first.";
        const to = detail.to ? this.who(detail.to) : awake[Math.floor(this.rng() * awake.length)]!;
        if (to.asleep) return `${CHARACTER[to.id].first} is asleep. Try someone else.`;
        const about = mentioned(text).filter((p) => p !== to.id);
        const factId = `letter-${this.s.nextId++}`;
        this.memory.addFact({ id: factId, truth: "An anonymous letter said it. Nobody knows if it's true.", about, upends: null }, this.day);
        this.memory.add({ owner: to.id, text: `An anonymous letter told me: "${text}"`, clock: this.s.clock, people: about, importance: 9, factId, isTrue: false });
        this.drama(`${CHARACTER[to.id].first} got an anonymous letter. It said: "${text}"`, 8, [to.id, ...about], false);
        this.react(to.id, `An anonymous letter was pushed under ${CHARACTER[to.id].first}'s door. Words on the paper: ${JSON.stringify(text)}`, about[0] ?? null);
        return null;
      }
      case "stranger": {
        if (this.s.visitor) return "One stranger at a time. This town can barely cope.";
        const s = STRANGERS[Math.floor(this.rng() * STRANGERS.length)]!;
        const stops: Tile[] = [[22, 9], [...PLACE.square.visit[2]!], [...PLACE.shop.visit[1]!], [...PLACE.bar.visit[6]!], [24, 9], [0, 9]];
        this.s.visitor = { name: s.name, rumor: s.rumor, x: 0, y: 9, path: [], stops, waitUntil: 0 };
        const factId = `visitor-${this.s.nextId++}`;
        this.memory.addFact({ id: factId, truth: s.truth, about: [], upends: null }, this.day);
        for (const id of all) this.memory.add({ owner: id, text: s.rumor, clock: this.s.clock, people: [], importance: 6, factId, isTrue: false, source: "gossip" });
        this.s.events.push({ kind, until: this.s.clock + 300 });
        this.drama(`A stranger has arrived: ${s.look}.`, 7, [], true);
        this.reactAwake([...s.rattles], `A stranger just walked into town: ${s.look}. People are already saying: "${s.rumor}"`);
        return null;
      }
    }
  }

  private reactAwake(ids: CharacterId[], cause: string): void {
    for (const id of ids) if (!this.who(id).asleep) this.react(id, cause, null);
  }

  private maybeFindWallet(): void {
    const item = this.s.lostItem;
    if (!item) return;
    const finder = this.s.characters.find((c) => !c.asleep && !this.chatOf(c.id) && Math.hypot(c.x - item.x, c.y - item.y) < 2.2);
    if (!finder) return;
    this.s.lostItem = null;
    const owner = CHARACTER[item.owner];
    if (finder.id === item.owner) {
      this.drama(`${owner.first} found the wallet exactly where ${owner.pronoun} dropped it, and will not be apologizing.`, 5, [item.owner], true);
      return;
    }
    const me = CHARACTER[finder.id];
    finder.items.push(item.name);
    this.drama(`${me.first} found ${item.name}. Nobody was looking.`, 7, [finder.id, item.owner], false);
    this.remember(finder.id, `I found ${item.name} on the ground.`, [item.owner], 7);
    this.react(finder.id, `You found ${item.name} on the ground and picked it up. You are now holding the item "${item.name}". Nobody saw. You could give it back, or not.`, null,
      () => this.addErrand(finder, { action: "give_item", person: item.owner, place: null, item: item.name, why: "Giving back the wallet" }, this.s.clock + 10));
  }

  private stepVisitor(dt: number): void {
    const v = this.s.visitor;
    if (!v) return;
    if (v.path.length) return this.walk(v, dt);
    if (this.s.clock < v.waitUntil) return;
    const next = v.stops.shift();
    if (!next) {
      this.s.visitor = null;
      this.drama(`${v.name} left town without explaining anything.`, 5, [], true);
      return;
    }
    v.path = findPath([Math.round(v.x), Math.round(v.y)], next) ?? [];
    v.waitUntil = this.s.clock + 45;
  }

  // ---- What the browser sees --------------------------------------------------------------

  snapshot(): Snapshot {
    for (const [id, t] of this.thoughts) if (t.until < this.seconds) this.thoughts.delete(id);
    return {
      type: "snapshot", day: this.day, minute: this.minute, paused: this.s.paused, speed: this.s.speed,
      characters: this.s.characters.map((c) => ({
        id: c.id, x: round(c.x), y: round(c.y), moving: c.path.length > 0 && !this.chatOf(c.id), asleep: c.asleep,
        activity: this.describe(c), mood: c.mood,
      })),
      visitor: this.s.visitor && { name: this.s.visitor.name, x: round(this.s.visitor.x), y: round(this.s.visitor.y), moving: this.s.visitor.path.length > 0 },
      chats: this.chats.map((c) => ({ id: c.id, a: c.a, b: c.b, line: c.lines?.[Math.max(0, c.index)] ?? null, heat: c.heat })),
      thoughts: [...this.thoughts].filter(([id]) => !this.chatOf(id)).map(([who, t]) => ({ who, text: t.text })),
      lostItem: this.s.lostItem && { x: this.s.lostItem.x, y: this.s.lostItem.y, name: this.s.lostItem.name },
      events: this.s.events.map((e) => ({ kind: e.kind, label: EVENT_LABEL[e.kind] })),
    };
  }

  private describe(c: CharacterState): string {
    const chat = this.chatOf(c.id);
    return chat ? `talking to ${CHARACTER[chat.a === c.id ? chat.b : chat.a].first}` : c.activity;
  }

  profile(id: CharacterId): Profile {
    const c = this.who(id);
    return {
      type: "profile", id, mood: c.mood, goal: c.goal, items: c.items,
      memories: this.memory.relevant(id, [], this.s.clock, 8).map((m) => ({
        text: m.text, old: m.clock === 0, day: Math.floor(m.clock / DAY) + 1, minute: m.clock % DAY, importance: m.importance, source: m.source, people: m.people,
        truth: m.factId ? this.memory.fact(m.factId)?.truth ?? null : null, isTrue: m.isTrue,
      })),
    };
  }

  dramaFeed(limit = 40): DramaItem[] {
    const rows = this.db.prepare("SELECT * FROM drama WHERE importance >= 5 ORDER BY id DESC LIMIT ?").all(limit) as { id: number; clock: number; importance: number; text: string; people: string }[];
    return rows.map((r) => ({ id: r.id, day: Math.floor(r.clock / DAY) + 1, minute: r.clock % DAY, importance: r.importance, text: r.text, people: JSON.parse(r.people) }));
  }

  papers(): Paper[] {
    const latest = this.minute >= 6 * 60 ? this.day : this.day - 1;
    return (this.db.prepare("SELECT content FROM papers WHERE day <= ? ORDER BY day DESC LIMIT 7").all(latest) as { content: string }[]).map((r) => JSON.parse(r.content) as Paper);
  }
}

// ---- Small helpers ------------------------------------------------------------------------

const PURSUIT: Partial<Record<ActionType, (name: string) => string>> = {
  talk_to: (n) => `looking for ${n}`, give_item: (n) => `bringing something to ${n}`, take_item: (n) => `eyeing ${n}'s things`,
  spread_rumor: (n) => `bursting to tell ${n} something`, apologize: (n) => `working up an apology to ${n}`, confront: (n) => `marching toward ${n}`,
};

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const pair = (a: CharacterId, b: CharacterId) => [a, b].sort().join("+");
const round = (n: number) => Math.round(n * 100) / 100;
const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));
const bare = (item: string) => item.replace(/^a certain /, "").replace(/^\w+'s /, "");
const withArticle = (item: string) => (/^(a |\w+'s )/.test(item) ? item : `a ${item}`);

export function trim(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** The letter is a prop. Strip control characters and markup so it stays plain words on paper. */
export function cleanLetter(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}<>{}`]/gu, " ").replace(/\s+/g, " ").trim().slice(0, LETTER_MAX);
}

/** Every spot anyone may be sent to, for the reachability test */
export function allSpots(): Tile[] {
  return [...Object.values(PLACE).flatMap((p) => [p.work, ...p.visit]), ...CHARACTERS.map((c) => c.bed)];
}
