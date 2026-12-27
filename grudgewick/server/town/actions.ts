import type { ActionType, CharacterId, LocationId } from "../../shared/types.ts";
import type { Move } from "../ai/schemas.ts";

/** What the rule check needs to know about the town */
export interface ActionContext {
  isAsleep(id: CharacterId): boolean;
  holds(id: CharacterId, item: string): boolean;
  isOpen(place: LocationId): boolean;
  knowsGossip(id: CharacterId, except: CharacterId): boolean;
}

const NEEDS_PERSON: ReadonlySet<ActionType> = new Set(["talk_to", "give_item", "take_item", "spread_rumor", "apologize", "confront", "avoid"]);

/** Claude proposes, this decides. Returns why the move is impossible, or null if it can go ahead. */
export function whyImpossible(who: CharacterId, move: Move, town: ActionContext): string | null {
  if (NEEDS_PERSON.has(move.action)) {
    if (!move.person) return "nobody was named";
    if (move.person === who) return "you cannot do that to yourself";
    if (move.action !== "avoid" && town.isAsleep(move.person)) return "they are asleep";
  }
  switch (move.action) {
    case "go_to":
      if (!move.place) return "no place was named";
      return town.isOpen(move.place) ? null : "it is closed";
    case "give_item":
      return move.item && town.holds(who, move.item) ? null : "they are not holding that";
    case "take_item":
      return move.item && town.holds(move.person!, move.item) ? null : "the other person is not holding that";
    case "spread_rumor":
      return town.knowsGossip(who, move.person!) ? null : "they have nothing to spread";
    default:
      return null;
  }
}
