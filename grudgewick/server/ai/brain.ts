import type { CharacterId, LocationId } from "../../shared/types.ts";
import { PLACE } from "../../shared/map.ts";
import { CHARACTER } from "../town/characters.ts";
import { SECRET_FACT } from "../town/facts.ts";
import { MEMORIES_PER_CALL, type Memory, type MemoryStore } from "../town/memory.ts";
import type { Relationships } from "../town/relationships.ts";
import type { CallClaude, ClaudeResult } from "./callClaude.ts";
import type { Scene } from "./mock.ts";
import { TOWN_RULES } from "./prompts.ts";
import {
  ConversationSchema, PaperSchema, PlanSchema, ReactionSchema, ReflectionSchema,
  type Conversation, type PaperDraft, type Plan, type Reaction, type Reflection,
} from "./schemas.ts";

export interface PersonNow { mood: string; goal: string; items: string[] }
export interface Moment { day: number; time: string; townNews: string[] }

interface Deps {
  call: CallClaude;
  models: { fast: string; deep: string };
  memory: MemoryStore;
  relationships: Relationships;
}

/** Turns the state of the town into the five kinds of request. It never changes the town itself. */
export class Brain {
  private readonly deps: Deps;
  constructor(deps: Deps) {
    this.deps = deps;
  }

  private memories(list: Memory[]) {
    return list.map((m) => ({
      id: `m${m.id}`, text: m.text, importance: m.importance,
      known: m.source === "gossip" ? `heard from ${m.heardFrom ? CHARACTER[m.heardFrom].first : "someone in town"}` : "firsthand",
    }));
  }

  private sheet(id: CharacterId, now: PersonNow) {
    const c = CHARACTER[id];
    return { id, want: c.want, secret: c.secret, original_grudge: c.grudge, mood: now.mood, todays_goal: now.goal, holding: now.items };
  }

  /** The strongest feelings either way, so prompts stay short. */
  private feelings(id: CharacterId) {
    const all = this.deps.relationships.from(id);
    return [...all.slice(0, 3), ...all.slice(-2)].map((r) => ({ toward: r.to, score: Math.round(r.score), why: r.reason }));
  }

  plan(who: CharacterId, now: PersonNow, moment: Moment, clock: number): Promise<ClaudeResult<Plan>> {
    const { memory, relationships, models, call } = this.deps;
    return call({
      kind: "plan", model: models.fast, system: TOWN_RULES, schema: PlanSchema, maxTokens: 2000, effort: "low", townDay: moment.day,
      user: JSON.stringify({
        task: `${who} just woke up. Plan their day. Their normal job routine happens anyway, so choose only what is special about today, and move the story forward.`,
        moment, person: this.sheet(who, now), feelings: this.feelings(who),
        memories: this.memories(memory.relevant(who, [], clock, MEMORIES_PER_CALL)),
      }),
      scene: { kind: "plan", who, scores: relationships.scores(who) } satisfies Scene,
    });
  }

  converse(
    a: { id: CharacterId; now: PersonNow }, b: { id: CharacterId; now: PersonNow },
    why: { purpose: string; detail: string }, place: LocationId | null, moment: Moment, clock: number,
  ): Promise<ClaudeResult<Conversation>> {
    const { memory, relationships, models, call } = this.deps;
    const half = MEMORIES_PER_CALL / 2;
    // The id lets a slip or a confession travel through the gossip system like any other story.
    const secretOf = (id: CharacterId) => {
      const own = memory.version(id, SECRET_FACT[id]);
      return { id: own ? `m${own.id}` : "", text: CHARACTER[id].secret };
    };
    const known = { [a.id]: memory.relevant(a.id, [b.id], clock, half), [b.id]: memory.relevant(b.id, [a.id], clock, half) };
    const side = (me: { id: CharacterId; now: PersonNow }, other: CharacterId) => {
      const r = relationships.get(me.id, other);
      return { ...this.sheet(me.id, me.now), secret: secretOf(me.id), feels_about_the_other: { score: Math.round(r.score), why: r.reason }, memories: this.memories(known[me.id]!) };
    };
    const [ab, ba] = [relationships.get(a.id, b.id).score, relationships.get(b.id, a.id).score];
    const shareable = [a.id, b.id].flatMap((teller) => known[teller]!
      // Nobody passes on a false story about someone to that person's face
      .filter((m) => m.factId && (m.isTrue || !m.people.includes(teller === a.id ? b.id : a.id)) && !(m.isTrue && m.importance >= 8 && memory.fact(m.factId)!.about.includes(teller)))
      .map((m) => ({ teller, id: `m${m.id}`, text: m.text, about: m.people })));
    return call({
      kind: "conversation", model: models.fast, system: TOWN_RULES, schema: ConversationSchema, maxTokens: 3000, effort: "low", townDay: moment.day,
      user: JSON.stringify({
        task: `Write the whole conversation between ${a.id} and ${b.id}. ${a.id} speaks first.`,
        moment, place: place ? PLACE[place].name : "out on the road", why_now: why, people: [side(a, b.id), side(b, a.id)],
      }),
      scene: { kind: "conversation", a: a.id, b: b.id, purpose: why.purpose, scoreAB: ab, scoreBA: ba, gossip: shareable, confession: { id: secretOf(a.id).id, text: memory.version(a.id, SECRET_FACT[a.id])?.text ?? "" } } satisfies Scene,
    });
  }

  react(who: CharacterId, now: PersonNow, cause: string, culprit: CharacterId | null, moment: Moment, clock: number): Promise<ClaudeResult<Reaction>> {
    const { memory, models, call } = this.deps;
    return call({
      kind: "reaction", model: models.fast, system: TOWN_RULES, schema: ReactionSchema, maxTokens: 2000, effort: "low", townDay: moment.day,
      user: JSON.stringify({
        task: `Something important just happened to ${who}. How do they react, and what do they do about it?`,
        what_happened: cause, moment, person: this.sheet(who, now), feelings: this.feelings(who),
        memories: this.memories(memory.relevant(who, culprit ? [culprit] : [], clock, MEMORIES_PER_CALL)),
      }),
      scene: { kind: "reaction", who, cause, culprit } satisfies Scene,
    });
  }

  reflect(who: CharacterId, now: PersonNow, moment: Moment, clock: number): Promise<ClaudeResult<Reflection>> {
    const { memory, relationships, models, call } = this.deps;
    const top = memory.relevant(who, [], clock, MEMORIES_PER_CALL);
    return call({
      kind: "reflection", model: models.deep, system: TOWN_RULES, schema: ReflectionSchema, maxTokens: 3000, effort: "low", townDay: moment.day,
      user: JSON.stringify({
        task: `${who} is lying awake. Boil the day down to at most 3 memories that will last, written in their own voice, and adjust any grudges that shifted. Name people by first name in the memories.`,
        moment, person: this.sheet(who, now), feelings: this.feelings(who), memories: this.memories(top),
      }),
      scene: { kind: "reflection", who, memories: top.filter((m) => !m.factId), scores: relationships.scores(who) } satisfies Scene,
    });
  }

  newspaper(now: PersonNow, townTalk: string[], moment: Moment, clock: number): Promise<ClaudeResult<PaperDraft>> {
    const { memory, relationships, models, call } = this.deps;
    const feelings = relationships.from("imogen");
    return call({
      kind: "newspaper", model: models.deep, system: TOWN_RULES, schema: PaperSchema, maxTokens: 4000, effort: "low", townDay: moment.day,
      user: JSON.stringify({
        task: "Write tomorrow's front page as imogen. Lead with the juiciest thing people saw today. Slant everything by her feelings below. She may only use what she knows or what people saw.",
        moment, person: this.sheet("imogen", now), what_people_saw_today: townTalk,
        all_her_feelings: feelings.map((r) => ({ toward: r.to, score: Math.round(r.score), why: r.reason })),
        memories: this.memories(memory.relevant("imogen", [], clock, MEMORIES_PER_CALL)),
      }),
      scene: { kind: "newspaper", talk: townTalk, worst: feelings[0]!.to, best: feelings.at(-1)!.to } satisfies Scene,
    });
  }
}
