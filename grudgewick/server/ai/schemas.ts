import { z } from "zod";
import { ACTIONS, CHARACTER_IDS, LOCATION_IDS } from "../../shared/types.ts";

/**
 * Shapes only. Lengths, score limits and whether an action is possible are enforced in the world
 * code, which trims and clamps instead of throwing away a good reply over one long sentence.
 */
const person = z.enum(CHARACTER_IDS);

export const MoveSchema = z.object({
  action: z.enum(ACTIONS),
  person: person.nullable().describe("Who the action is aimed at, or null"),
  place: z.enum(LOCATION_IDS).nullable().describe("Only for go_to"),
  item: z.string().nullable().describe("Only for give_item and take_item: the exact item name"),
  why: z.string().describe("Under 12 words"),
});
export type Move = z.infer<typeof MoveSchema>;

const Effect = z.object({
  who: person, toward: person,
  change: z.number().describe("-15 to 15"),
  reason: z.string().describe("Their opinion now, in their own words, under 14 words"),
});

export const PlanSchema = z.object({
  mood: z.string().describe("2 to 4 words"),
  goal: z.string().describe("Today's goal in one short sentence"),
  thought: z.string().describe("What they mutter on waking, under 14 words"),
  moves: z.array(MoveSchema).describe("1 to 3 moves for today, in order"),
});
export type Plan = z.infer<typeof PlanSchema>;

export const ConversationSchema = z.object({
  lines: z.array(z.object({ speaker: person, text: z.string().describe("Under 22 words") }))
    .refine((lines) => lines.length >= 2).describe("4 to 7 lines"),
  headline: z.string().describe("What happened, past tense, one sentence under 18 words, naming both people"),
  heat: z.number().describe("Drama from 1 (small talk) to 10 (the town will talk for weeks)"),
  effects: z.array(Effect).describe("How each now feels about the other"),
  gossip: z.array(z.object({
    teller: person,
    id: z.string().describe("The id of something the teller knows, copied from the input"),
    as_told: z.string().describe("What the listener now believes, one sentence under 20 words"),
    honest: z.boolean().describe("true only if told accurately, with no exaggeration or lie"),
  })).describe("Things one told the other. Empty if none"),
  moods: z.array(z.object({ who: person, mood: z.string() })),
  next: z.array(z.object({ who: person, move: MoveSchema })).describe("0 to 2 follow-up moves. Empty if none"),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const ReactionSchema = z.object({
  thought: z.string().describe("Said out loud to nobody, in their voice, under 18 words"),
  mood: z.string(),
  memory: z.string().describe("How they will remember this, one sentence"),
  effects: z.array(z.object({ toward: person, change: z.number().describe("-15 to 15"), reason: z.string() }))
    .describe("0 to 2 people they now see differently"),
  move: MoveSchema.nullable().describe("What they do about it, or null"),
});
export type Reaction = z.infer<typeof ReactionSchema>;

export const ReflectionSchema = z.object({
  memories: z.array(z.object({ text: z.string(), importance: z.number().describe("1 to 10") })).describe("1 to 3 lasting memories"),
  effects: z.array(z.object({ toward: person, change: z.number().describe("-15 to 15"), reason: z.string() }))
    .describe("0 to 3 grudges or friendships that shifted overnight"),
  mood: z.string(),
});
export type Reflection = z.infer<typeof ReflectionSchema>;

export const PaperSchema = z.object({
  headline: z.string().describe("Under 9 words"),
  lead: z.string().describe("Lead story, 50 to 80 words"),
  second_headline: z.string().describe("Under 9 words"),
  second_story: z.string().describe("30 to 50 words"),
  gossip: z.string().describe("One gossip item, under 35 words"),
  letter: z.string().describe("A letter to the editor, under 40 words"),
  letter_signed: z.string().describe("A made-up signature such as 'Concerned of Dock Road'"),
});
export type PaperDraft = z.infer<typeof PaperSchema>;
