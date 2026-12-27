export const CHARACTER_IDS = [
  "dorrit", "cyrus", "nadia", "marlo", "gus", "hob", "imogen", "winifred", "teo", "ansel",
] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const LOCATION_IDS = [
  "bakery", "garage", "townhall", "clinic", "bar", "dock", "newspaper", "shop", "square",
  "garden", "home_winifred", "home_ansel", "home_teo", "houseboat",
] as const;
export type LocationId = (typeof LOCATION_IDS)[number];

/** The only things a character can ever choose to do. */
export const ACTIONS = [
  "go_to", "talk_to", "work", "give_item", "take_item", "spread_rumor", "apologize", "confront", "avoid",
] as const;
export type ActionType = (typeof ACTIONS)[number];

export type Tile = readonly [x: number, y: number];

/** What every browser may know about a character. The viewer is in on the secrets; the townsfolk are not. */
export interface CharacterCard {
  id: CharacterId;
  name: string;
  first: string;
  job: string;
  age: number;
  traits: [string, string, string];
  voice: string;
  want: string;
  secret: string;
  grudge: string;
  grudgeAgainst: CharacterId;
}

export interface CharacterView {
  id: CharacterId;
  x: number;
  y: number;
  moving: boolean;
  asleep: boolean;
  activity: string;
  mood: string;
}

export interface VisitorView { name: string; x: number; y: number; moving: boolean }

export interface ChatView {
  id: number;
  a: CharacterId;
  b: CharacterId;
  /** null while the town waits for the conversation to be written */
  line: { speaker: CharacterId; text: string } | null;
  heat: number;
}

export interface ThoughtView { who: CharacterId; text: string }

export interface TownEventView { kind: GodKind; label: string }

export interface Snapshot {
  type: "snapshot";
  day: number;
  minute: number;
  paused: boolean;
  speed: number;
  characters: CharacterView[];
  visitor: VisitorView | null;
  chats: ChatView[];
  thoughts: ThoughtView[];
  lostItem: { x: number; y: number; name: string } | null;
  events: TownEventView[];
}

export interface Relationship { from: CharacterId; to: CharacterId; score: number; reason: string }

export interface DramaItem {
  id: number;
  day: number;
  minute: number;
  importance: number;
  text: string;
  people: CharacterId[];
}

export interface Paper {
  day: number;
  headline: string;
  lead: string;
  second_headline: string;
  second_story: string;
  gossip: string;
  letter: string;
  letter_signed: string;
}

export interface Meter {
  mock: boolean;
  spentToday: number;
  budget: number;
  callsToday: number;
  maxCalls: number;
  perTownDay: number | null;
  projectedMonth: number | null;
  stopped: boolean;
  /** Plain-language reason the characters are on routine, or null when Claude is available */
  quiet: string | null;
}

export interface SlowUpdate {
  type: "slow";
  relationships: Relationship[];
  drama: DramaItem[];
  papers: Paper[];
  meter: Meter;
}

export interface MemoryView {
  text: string;
  /** From before day 1 */
  old: boolean;
  day: number;
  minute: number;
  importance: number;
  source: "firsthand" | "gossip";
  people: CharacterId[];
  /** Set when this memory is one version of a known event */
  truth: string | null;
  isTrue: boolean;
}

export interface Profile {
  type: "profile";
  id: CharacterId;
  mood: string;
  goal: string;
  items: string[];
  memories: MemoryView[];
}

export interface Hello {
  type: "hello";
  town: string;
  newspaper: string;
  cards: CharacterCard[];
}

export type ServerMessage = Hello | Snapshot | SlowUpdate | Profile;

export const GOD_KINDS = ["power_outage", "lost_wallet", "festival", "anonymous_letter", "stranger"] as const;
export type GodKind = (typeof GOD_KINDS)[number];

export const SPEEDS = [1, 2, 4, 8] as const;
export const LETTER_MAX = 280;
