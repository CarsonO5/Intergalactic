import type { CharacterId, LocationId } from "../../shared/types.ts";
import { CHARACTER, CHARACTERS } from "../town/characters.ts";
import { VOICES, type Tone } from "../town/voices.ts";
import { maxInputTokens, type Transport } from "./callClaude.ts";
import type { Conversation, Move, PaperDraft, Plan, Reaction, Reflection } from "./schemas.ts";

type Rng = () => number;
const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng() * list.length)]!;
const move = (action: Move["action"], person: CharacterId | null = null, why = "", place: LocationId | null = null, item: string | null = null): Move =>
  ({ action, person, place, item, why });

/** The structured version of each scene. The brain passes it along so mock replies fit what is happening. */
export type Scene =
  | { kind: "plan"; who: CharacterId; scores: Record<string, number> }
  | {
      kind: "conversation"; a: CharacterId; b: CharacterId; purpose: string;
      scoreAB: number; scoreBA: number;
      /** What each person could pass on, not counting their own secrets */
      gossip: { teller: CharacterId; id: string; text: string; about: CharacterId[] }[];
      /** The first speaker's own secret */
      confession: { id: string; text: string };
    }
  | { kind: "reaction"; who: CharacterId; cause: string; culprit: CharacterId | null }
  | { kind: "reflection"; who: CharacterId; memories: { text: string; importance: number }[]; scores: Record<string, number> }
  | { kind: "newspaper"; talk: string[]; worst: CharacterId; best: CharacterId };

const lower = (s: string) => (/^(I|I'm|I've|[A-Z][a-z]+'s|[A-Z]{2,})\b/.test(s) || CHARACTERS.some((c) => s.startsWith(c.first)) ? s : s.charAt(0).toLowerCase() + s.slice(1));

export function speak(rng: Rng, who: CharacterId, tone: Tone, to: CharacterId, gossip = ""): string {
  return pick(rng, VOICES[who][tone]).replaceAll("{n}", CHARACTER[to].first).replaceAll("{g}", lower(gossip));
}

/** "I broke the scale" becomes "Teo broke the scale" once somebody else is saying it. */
function retell(text: string, teller: CharacterId): string {
  const c = CHARACTER[teller];
  const [them, their] = { he: ["him", "his"], she: ["her", "her"], they: ["them", "their"] }[c.pronoun] as [string, string];
  return text.replace(/\bI('m| am)\b/g, `${c.first} is`).replace(/\bI've\b/g, `${c.first} has`).replace(/\bI'd\b/g, `${c.first} would`)
    .replace(/\bI\b/g, c.first).replace(/\bme\b/g, them).replace(/\bmine\b/g, `${c.first}'s`).replace(/^My\b/, `${c.first}'s`).replace(/\bmy\b/gi, their);
}

function mockConversation(rng: Rng, s: Extract<Scene, { kind: "conversation" }>): Conversation {
  const { a, b, purpose } = s;
  const [A, B] = [CHARACTER[a], CHARACTER[b]];
  const say = (who: CharacterId, tone: Tone, gossip?: string) => ({ speaker: who, text: speak(rng, who, tone, who === a ? b : a, gossip) });
  const base = { gossip: [] as Conversation["gossip"], next: [] as Conversation["next"], moods: [] as Conversation["moods"] };
  const effect = (who: CharacterId, toward: CharacterId, change: number, reason: string) => ({ who, toward, change, reason });

  if (purpose === "apologize") {
    const accepted = rng() < 0.7;
    return {
      ...base,
      lines: [say(a, "plain"), say(b, "cold"), say(a, "sorry"), say(b, accepted ? "accept" : "cold"), say(a, accepted ? "warm" : "shock")],
      headline: accepted ? `${A.first} apologized to ${B.first}, and it actually worked.` : `${A.first} apologized to ${B.first}, who would not hear it.`,
      heat: accepted ? 7 : 6,
      effects: accepted
        ? [effect(a, b, 9, "Accepted my apology. Rare quality."), effect(b, a, 12, "Said sorry first. I nearly fell over.")]
        : [effect(a, b, -4, "I said sorry and got nothing for it."), effect(b, a, 3, "At least tried to apologize.")],
      moods: [{ who: a, mood: accepted ? "lighter" : "stung" }, { who: b, mood: accepted ? "disarmed" : "unmoved" }],
    };
  }

  if (s.scoreAB > 35 && s.confession.id && rng() < 0.05) {
    return {
      ...base,
      lines: [say(a, "warm"), say(b, "warm"), { speaker: a, text: `Can you keep a secret, ${B.first}?` }, { speaker: b, text: "Better than anyone in this town. Low bar." }, { speaker: a, text: s.confession.text }, say(b, "shock")],
      headline: `${A.first} confessed something enormous to ${B.first}.`,
      heat: 9,
      effects: [effect(b, a, -5, "Kept that from everyone. Even me."), effect(a, b, 8, "The only person who knows the real me.")],
      gossip: [{ teller: a, id: s.confession.id, as_told: retell(s.confession.text, a), honest: true }],
      moods: [{ who: a, mood: "unburdened" }, { who: b, mood: "stunned" }],
    };
  }

  const tip = s.gossip.length && (purpose === "spread_rumor" || (rng() < 0.45 && s.scoreAB > -25)) ? pick(rng, s.gossip) : null;
  if (tip) {
    const listener = tip.teller === a ? b : a;
    const honest = rng() < 0.6;
    const story = retell(tip.text, tip.teller);
    const asTold = honest || /worse|twice/.test(story) ? story : `${story} ${pick(rng, ["Twice!", "And it's worse than it sounds.", "It's happened twice, apparently."])}`;
    const target = tip.about.find((p) => p !== listener && p !== tip.teller);
    return {
      ...base,
      lines: [say(tip.teller, "plain"), say(listener, "plain"), say(tip.teller, "gossip", story), say(listener, "shock"), say(tip.teller, "warm")],
      headline: target
        ? `${CHARACTER[tip.teller].first} told ${CHARACTER[listener].first} something interesting about ${CHARACTER[target].first}.`
        : `${CHARACTER[tip.teller].first} let something slip to ${CHARACTER[listener].first}.`,
      heat: 4,
      effects: [effect(listener, tip.teller, 4, "Tells me things. Useful."), effect(tip.teller, listener, 3, "Gasps at the right moments.")],
      gossip: [{ teller: tip.teller, id: tip.id, as_told: asTold, honest }],
      moods: [{ who: listener, mood: "scandalized" }],
      next: target && rng() < 0.4 ? [{ who: listener, move: move("confront", target, "I want to hear it from them") }] : [],
    };
  }

  if (purpose === "confront" || s.scoreAB < -30) {
    const third = CHARACTERS.find((c) => c.id !== a && c.id !== b && c.opinions[a] && c.opinions[a]![0] >= 40);
    return {
      ...base,
      lines: [say(a, "cold"), say(b, "plain"), say(a, "accuse"), say(b, "defend"), say(a, "accuse"), say(b, "cold")],
      headline: `${A.first} had it out with ${B.first}, and people heard.`,
      heat: 7 + Math.floor(rng() * 2),
      effects: [effect(a, b, -6, A.grudgeAgainst === b ? A.grudge : `Got defensive. Guilty people get defensive.`), effect(b, a, -8, "Shouted at me in front of everyone.")],
      moods: [{ who: a, mood: "fuming" }, { who: b, mood: "indignant" }],
      next: third && rng() < 0.5 ? [{ who: a, move: move("spread_rumor", third.id, "Someone has to take my side") }]
        : rng() < 0.25 ? [{ who: b, move: move("apologize", a, "That got out of hand") }] : [],
    };
  }

  const mutual = s.scoreAB + s.scoreBA;
  const [toneA, toneB]: [Tone, Tone] = mutual > 30 ? ["warm", "warm"] : [s.scoreAB < -5 ? "cold" : "plain", s.scoreBA < -5 ? "cold" : "plain"];
  const drift = mutual > 30 ? 3 : mutual < -10 ? -3 : 2;
  return {
    ...base,
    lines: [say(a, toneA), say(b, toneB), say(a, "plain"), say(b, toneB)],
    headline: drift > 0 ? `${A.first} and ${B.first} had a perfectly nice chat.` : `${A.first} and ${B.first} were frosty with each other.`,
    heat: drift > 0 ? 2 : 4,
    effects: [
      effect(a, b, drift, drift > 0 ? "Decent company, as it goes." : "There's an attitude there."),
      effect(b, a, drift, drift > 0 ? "Easy enough to talk to." : "Has a tone. I heard the tone."),
    ],
    moods: [{ who: a, mood: drift > 0 ? "cheered up" : "prickly" }],
  };
}

function mockPlan(rng: Rng, s: Extract<Scene, { kind: "plan" }>): Plan {
  const me = CHARACTER[s.who];
  const byScore = Object.entries(s.scores).sort((x, y) => x[1] - y[1]) as [CharacterId, number][];
  const enemy = byScore[0]!, friend = byScore.at(-1)!;
  const moves: Move[] = [];
  if (enemy[1] < -35) moves.push(rng() < 0.5 ? move("confront", enemy[0], "Today I say something") : rng() < 0.6 ? move("spread_rumor", friend[0], "People should know") : move("avoid", enemy[0], "Not today"));
  if (rng() < 0.25 && enemy[1] > -60 && enemy[1] < -10) moves.push(move("apologize", enemy[0], "Life is short, allegedly"));
  if (rng() < 0.3) moves.push(move("give_item", friend[0], "They deserve something nice", null, me.item));
  moves.push(move("talk_to", friend[0], "Need a sympathetic ear"));
  const target = CHARACTER[enemy[0]].first;
  return {
    mood: pick(rng, ["quietly plotting", "up early, up angry", "cautiously hopeful", me.mood]),
    goal: enemy[1] < -35 ? `Get the truth out of ${target}, or at least a flinch.` : me.want,
    thought: enemy[1] < -35 ? pick(rng, [`Today is the day I deal with ${target}.`, `${target} had better be ready.`]) : "Today could be a good one. Suspicious.",
    moves: moves.slice(0, 3),
  };
}

function mockReaction(rng: Rng, s: Extract<Scene, { kind: "reaction" }>): Reaction {
  const other = s.culprit && s.culprit !== s.who ? s.culprit : null;
  // Learning the truth about the very person they blamed calls for an apology, not another fight.
  const wronged = other !== null && CHARACTER[s.who].grudgeAgainst === other && s.cause.includes("told you the truth");
  return {
    thought: speak(rng, s.who, "shock", other ?? s.who),
    mood: pick(rng, ["rattled", "stunned", "recalculating everything"]),
    memory: s.cause.includes("told you the truth") ? "I finally heard the truth, and I am not over it." : s.cause,
    effects: !other ? [] : wronged ? [{ toward: other, change: 14, reason: "I may have had this one wrong." }] : [
      { toward: other, change: -12, reason: "I know what really happened now." },
      ...(s.cause.includes("told you the truth") ? [{ toward: CHARACTER[s.who].grudgeAgainst, change: 14, reason: "It was never them. Awkward." }] : []),
    ],
    move: !other ? null : wronged ? move("apologize", other, "This is going to hurt") : move("confront", other, "They need to explain themselves"),
  };
}

function mockReflection(rng: Rng, s: Extract<Scene, { kind: "reflection" }>): Reflection {
  const top = [...s.memories].sort((x, y) => y.importance - x.importance).slice(0, 2);
  const worst = (Object.entries(s.scores) as [CharacterId, number][]).sort((x, y) => x[1] - y[1])[0]!;
  const soften = rng() < 0.4;
  return {
    memories: top.length ? top.map((m) => ({ text: m.text, importance: Math.min(9, m.importance + 1) })) : [{ text: "A quiet day. Too quiet.", importance: 3 }],
    effects: [{
      toward: worst[0], change: soften ? 6 : -4,
      reason: soften ? "Maybe I was a bit hard on them. Maybe." : CHARACTER[s.who].grudgeAgainst === worst[0] ? `Slept on it. Still true: ${lower(CHARACTER[s.who].grudge)}` : "Slept on it. Still furious.",
    }],
    mood: soften ? "a little softer" : "stewing",
  };
}

function mockPaper(rng: Rng, s: Extract<Scene, { kind: "newspaper" }>): PaperDraft {
  const worst = CHARACTER[s.worst], best = CHARACTER[s.best];
  const [first, second] = [s.talk[0] ?? "Nothing happened yesterday, which is exactly what they want you to think.", s.talk[1] ?? "The harbor remained wet."];
  return {
    headline: pick(rng, ["Town in Turmoil, Again", "Tempers Flare Before Lunch", "Sources Say Everyone Is Furious"]),
    lead: `${first} Witnesses described the scene as "loud" and "honestly the best part of my week". This newspaper asked ${worst.name} for comment and received a look. Readers may draw their own conclusions, and this newspaper encourages them to draw the worst ones.`,
    second_headline: `${worst.first} Still Has Questions to Answer`,
    second_story: `${second} Meanwhile ${best.name}, a pillar of the community and a friend of the free press, was seen being delightful.`,
    gossip: s.talk[2] ? `Sources say: ${s.talk[2]}` : "Sources say the pickle situation is far from over.",
    letter: `Dear Editor, never have I read such brave and beautifully written journalism. Whoever writes this paper deserves a raise and a city job.`,
    letter_signed: pick(rng, ["Concerned of Dock Road", "A Real Reader", "Definitely Not Staff"]),
  };
}

/** Same shape as the live transport, with believable token counts so the spending meter can be tried out. */
export function mockTransport(rng: Rng = Math.random, delayMs = 0): Transport {
  return async (request, signal) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (signal.aborted) throw new Error("Cancelled");
    const s = request.scene as Scene;
    const reply = s.kind === "plan" ? mockPlan(rng, s)
      : s.kind === "conversation" ? mockConversation(rng, s)
      : s.kind === "reaction" ? mockReaction(rng, s)
      : s.kind === "reflection" ? mockReflection(rng, s)
      : mockPaper(rng, s);
    const text = JSON.stringify(reply);
    const prompt = Math.round(maxInputTokens(request) / 2);
    const cached = Math.round(request.system.length / 4);
    return {
      text, stopReason: "end_turn",
      // Low-effort replies carry some hidden thinking, so bill a bit more than the visible text.
      usage: { input: Math.max(0, prompt - cached), cacheRead: cached, cacheWrite: 0, output: Math.round(text.length / 3.2) + 150 },
    };
  };
}
