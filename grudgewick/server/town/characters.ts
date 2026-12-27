import type { CharacterCard, CharacterId, LocationId, Tile } from "../../shared/types.ts";

/** [start time "HH:MM", where, what they are doing]. The last entry of the day is bedtime. */
export type RoutineStep = [time: string, place: LocationId | "bed" | "rounds", activity: string];

export interface CharacterDef extends CharacterCard {
  pronoun: "he" | "she" | "they";
  home: LocationId;
  bed: Tile;
  workplace: LocationId;
  item: string;
  mood: string;
  routine: RoutineStep[];
  opinions: Record<string, [score: number, reason: string]>;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: "dorrit", name: "Dorrit Pell", first: "Dorrit", pronoun: "she", job: "baker", age: 61,
    traits: ["proud", "generous", "unforgiving"],
    voice: "Sweet as icing with a knife in it. Says \"my love\" just before an insult.",
    want: "To win the Golden Whisk at the town fair.",
    secret: "Gran's famous plum loaf recipe came off the back of a flour bag.",
    grudge: "Cyrus stole Gran's plum loaf recipe and sells it as his own.", grudgeAgainst: "cyrus",
    home: "bakery", bed: [2, 15], workplace: "bakery", item: "plum loaf", mood: "floury and formidable",
    routine: [
      ["04:50", "bakery", "baking"], ["12:00", "square", "having lunch"], ["13:00", "bakery", "selling loaves"],
      ["15:00", "square", "taking the air"], ["16:00", "shop", "inspecting the competition"], ["17:00", "square", "sitting by the fountain"],
      ["18:30", "bakery", "prepping dough"], ["20:30", "bed", "sleeping"],
    ],
    opinions: {
      cyrus: [-70, "He stole Gran's plum loaf recipe."], nadia: [-10, "Buys one roll a day and writes something down."],
      marlo: [15, "Orders bread on time and flirts with everyone."], gus: [20, "Fixed the oven door and refused payment."],
      hob: [60, "Listens to the fish story, gets the loaf ends. It works."], imogen: [-15, "Reviewed the scones as 'brave'."],
      winifred: [10, "Orders buns for every ribbon cutting."], teo: [25, "Such a sweet boy, never finishes a shelf."],
      ansel: [-20, "Lectures about butter with crumbs on his collar."],
    },
  },
  {
    id: "cyrus", name: "Cyrus Nettle", first: "Cyrus", pronoun: "he", job: "shopkeeper", age: 52,
    traits: ["suspicious", "fussy", "ambitious"],
    voice: "Talks in prices and store policy. \"That's policy.\" Itemizes his feelings.",
    want: "To take Dorrit's seat as head of the Merchants' Table.",
    secret: "His hand-imported goods come from a discount store one town over, with the labels soaked off.",
    grudge: "Nadia is scouting the town for a chain store that will ruin him.", grudgeAgainst: "nadia",
    home: "shop", bed: [18, 24], workplace: "shop", item: "jar of 'imported' jam", mood: "counting everything",
    routine: [
      ["07:15", "bakery", "checking Dorrit's prices"], ["08:00", "shop", "minding the shop"], ["12:20", "square", "having lunch"],
      ["13:10", "shop", "minding the shop"], ["16:45", "townhall", "calling on the mayor"], ["17:30", "shop", "counting the till"],
      ["18:30", "bar", "nursing one small sherry"], ["21:30", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [-25, "Glares at my plum loaf and won't say why."], nadia: [-50, "Takes notes in my aisles and never buys."],
      marlo: [5, "Overcharges for sherry. Respect."], gus: [-10, "Handles the fruit with oily hands."],
      hob: [-5, "Tries to pay in fish."], imogen: [10, "Buys ink in bulk."],
      winifred: [45, "A woman of standards. Also a loyal account."], teo: [-15, "The shelf he put up is not level."],
      ansel: [15, "Buys antacids discreetly and often."],
    },
  },
  {
    id: "nadia", name: "Nadia Farrow", first: "Nadia", pronoun: "she", job: "newcomer", age: 36,
    traits: ["observant", "polite", "lonely"],
    voice: "Careful and courteous. Answers questions with questions.",
    want: "One person who is kind to her for no reason at all.",
    secret: "She is the undercover judge for the Friendliest Town award, and the town is failing.",
    grudge: "Marlo introduced her as \"the tax inspector\" and nobody has sat near her since.", grudgeAgainst: "marlo",
    home: "bar", bed: [22, 24], workplace: "square", item: "sketchbook", mood: "politely braced",
    routine: [
      ["07:30", "bakery", "buying one roll"], ["08:30", "square", "sketching birds"], ["11:00", "shop", "browsing"],
      ["12:00", "square", "eating lunch alone"], ["13:30", "dock", "watching the boats"], ["15:00", "townhall", "reading the notice board"],
      ["16:00", "square", "sketching birds"], ["18:30", "bar", "sitting at the end of the bar"], ["22:00", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [5, "The bread is excellent. The looks are not."], cyrus: [-20, "Follows me around the aisles with a feather duster."],
      marlo: [-45, "Told the whole bar I was the tax inspector."], gus: [5, "Nodded once. Practically a hug here."],
      hob: [25, "The only person who says good morning."], imogen: [-10, "Asked for my real name twice."],
      winifred: [-20, "Three loitering notices in three weeks."], teo: [15, "Apologized for the weather."],
      ansel: [0, "Diagnosed me with 'being new'."],
    },
  },
  {
    id: "marlo", name: "Marlo Finch", first: "Marlo", pronoun: "they", job: "bartender", age: 34,
    traits: ["charming", "nosy", "mischievous"],
    voice: "Dry and unhurried. Bets on everything. \"Five says she cries.\"",
    want: "To turn the old ferry into a floating bar, which needs Gus to fix its engine.",
    secret: "Runs a betting book on the town's feuds and stirs them up to keep the odds interesting.",
    grudge: "Gus owes for 43 baskets of fried pickles and pretends he doesn't.", grudgeAgainst: "gus",
    home: "bar", bed: [32, 24], workplace: "bar", item: "tab ledger", mood: "amused",
    routine: [
      ["09:45", "shop", "buying lemons"], ["10:45", "square", "collecting gossip"], ["12:00", "bar", "opening up"],
      ["15:30", "dock", "looking at the old ferry"], ["16:30", "bar", "tending bar"], ["22:30", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [15, "Best grudge in town. Pays out weekly."], cyrus: [0, "Counts his change twice."],
      nadia: [-5, "Hard to read. Bad for business."], gus: [-55, "43 baskets of fried pickles, unpaid."],
      hob: [20, "Every fish story sells a round."], imogen: [50, "We trade secrets like stamps."],
      winifred: [-10, "Fined me for a stool on the pavement."], teo: [15, "Fixed the stools. Mostly."],
      ansel: [10, "Always collecting orders for Gus. What a pal."],
    },
  },
  {
    id: "gus", name: "Gus Tarrow", first: "Gus", pronoun: "he", job: "mechanic", age: 47,
    traits: ["blunt", "loyal", "stubborn"],
    voice: "As few words as possible. Compares people to engines.",
    want: "To win this year's fishing contest fair and square.",
    secret: "He sent the paper the anonymous tip about sinkers in Hob's fish, with no proof at all.",
    grudge: "Hob put lead sinkers in his fish to win the contest.", grudgeAgainst: "hob",
    home: "garage", bed: [2, 24], workplace: "garage", item: "lucky spark plug", mood: "idling rough",
    routine: [
      ["07:00", "bakery", "getting a roll"], ["07:50", "garage", "under a car"], ["12:00", "square", "having lunch with Teo"],
      ["13:00", "garage", "fixing an engine"], ["17:00", "dock", "practicing his cast"], ["18:45", "bar", "having a pint"],
      ["22:00", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [30, "Good bread. Good oven."], cyrus: [-10, "Charges for the bag."],
      nadia: [0, "Quiet. Fine by me."], marlo: [-15, "Keeps on about pickles. I hate pickles."],
      hob: [-65, "Sinkers in the fish. Cheated."], imogen: [5, "Prints what she's told."],
      winifred: [-5, "Her car's fine. She isn't."], teo: [55, "Best friend I've got."],
      ansel: [-5, "Tells me to eat greens."],
    },
  },
  {
    id: "hob", name: "Hob Kesterly", first: "Hob", pronoun: "he", job: "fisherman", age: 66,
    traits: ["boastful", "warm", "touchy"],
    voice: "Tall tales. The prize fish gets bigger every time he mentions it.",
    want: "To clear his name and get it carved on the harbor wall.",
    secret: "He gets seasick and has only ever fished off the end of the dock.",
    grudge: "Imogen invented the \"SINKERS IN THE SALMON?\" story and ruined his good name.", grudgeAgainst: "imogen",
    home: "houseboat", bed: [40, 19], workplace: "dock", item: "smoked salmon", mood: "wronged but hearty",
    routine: [
      ["05:45", "dock", "fishing"], ["08:15", "bakery", "collecting loaf ends"], ["09:15", "dock", "mending nets"],
      ["12:15", "square", "telling the fish story"], ["13:30", "dock", "fishing"], ["16:30", "square", "telling the fish story again"],
      ["18:15", "bar", "holding court"], ["21:45", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [60, "Saves me the loaf ends and laughs in the right places."], cyrus: [-10, "Won't take fish as payment."],
      nadia: [25, "Listens to the whole story. Rare."], marlo: [25, "Pours a fair measure."],
      gus: [-10, "Sour since I beat him."], imogen: [-60, "She made up the sinkers story."],
      winifred: [0, "Won't put me on the harbor wall until it's 'resolved'."], teo: [15, "Jumpy lad whenever I mention the contest."],
      ansel: [5, "Told me to try yoga."],
    },
  },
  {
    id: "imogen", name: "Imogen Sprat", first: "Imogen", pronoun: "she", job: "journalist", age: 29,
    traits: ["relentless", "dramatic", "thin-skinned"],
    voice: "Speaks in headlines. \"Baker Denies Everything.\"",
    want: "A story big enough for a city paper to hire her.",
    secret: "She writes every letter to the editor herself.",
    grudge: "Winifred pulled the town's ads over one typo, \"MARE OPENS BRIDGE\".", grudgeAgainst: "winifred",
    home: "newspaper", bed: [36, 3], workplace: "newspaper", item: "press pass", mood: "smelling a story",
    routine: [
      ["07:20", "bakery", "getting coffee and quotes"], ["08:45", "newspaper", "typing loudly"], ["10:30", "townhall", "demanding documents"],
      ["11:45", "square", "interviewing pigeons, then people"], ["13:15", "newspaper", "writing copy"], ["15:00", "dock", "looking for a scoop"],
      ["16:15", "newspaper", "laying out tomorrow's page"], ["18:30", "bar", "buying drinks for sources"], ["22:15", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [0, "Took 'brave scones' badly."], cyrus: [10, "Pays for his ad on time."],
      nadia: [-5, "No past, no paper trail. Delicious."], marlo: [50, "Best source in town."],
      gus: [5, "Four-word interviews."], hob: [-15, "Shouted 'libel' at me from a dock."],
      winifred: [-60, "Killed our ads over one missing letter."], teo: [10, "Sweats when asked anything."],
      ansel: [-5, "Asked me to correct my posture in print."],
    },
  },
  {
    id: "winifred", name: "Winifred Oakhurst", first: "Winifred", pronoun: "she", job: "mayor", age: 58,
    traits: ["polished", "controlling", "image-obsessed"],
    voice: "Press statements. Refers to herself as \"this office\".",
    want: "To win the Friendliest Town award.",
    secret: "The last election was a tie, and she settled it alone with a coin toss.",
    grudge: "Teo built a fence one foot into her rose garden.", grudgeAgainst: "teo",
    home: "home_winifred", bed: [2, 3], workplace: "townhall", item: "a certain lucky coin", mood: "camera-ready",
    routine: [
      ["06:45", "garden", "glaring at the fence"], ["08:00", "bakery", "being seen buying local"], ["09:00", "townhall", "running the town"],
      ["12:15", "square", "greeting voters"], ["13:15", "townhall", "drafting notices"], ["17:00", "square", "inspecting benches"],
      ["18:00", "garden", "tending what's left of the roses"], ["19:15", "bar", "mingling, officially"], ["21:15", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [15, "Reliable buns. Unreliable temper."], cyrus: [45, "Compliments this office regularly."],
      nadia: [-25, "Loiters. Bad for the town's image."], marlo: [-10, "Has a stool on public pavement."],
      gus: [0, "Grunts at voters."], hob: [5, "Colorful. Tourists like colorful."],
      imogen: [-25, "Called me a horse on the front page."], teo: [-50, "His fence ate a foot of my roses."],
      ansel: [40, "A civilized neighbor. So sorry about the fence."],
    },
  },
  {
    id: "teo", name: "Teo Bramwell", first: "Teo", pronoun: "he", job: "handyman", age: 31,
    traits: ["kind", "anxious", "conflict-avoidant"],
    voice: "Apologizes first, trails off... Everything is \"nearly done\".",
    want: "To build the town bandstand, his first real project.",
    secret: "He botched a repair on the contest scale halfway through, which cost his best friend Gus the win.",
    grudge: "Ansel won't pay for the fence and lets everyone blame Teo.", grudgeAgainst: "ansel",
    home: "home_teo", bed: [12, 12], workplace: "square", item: "tape measure", mood: "sorry in advance",
    routine: [
      ["07:30", "bakery", "getting breakfast"], ["08:30", "rounds", "fixing something"], ["12:00", "square", "having lunch with Gus"],
      ["13:00", "rounds", "nearly done fixing something"], ["16:00", "square", "measuring for a bandstand"], ["17:30", "home_teo", "sanding"],
      ["18:45", "bar", "having a lemonade"], ["21:45", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [45, "Gives me buns. I still owe her a shelf."], cyrus: [-5, "Brought a spirit level to our chat."],
      nadia: [15, "Seems nice. Does she need a shelf?"], marlo: [15, "Lets me pay in stool repairs."],
      gus: [55, "Best friend. If he knew, oh no."], hob: [10, "He's so proud of that fish. Oh no."],
      imogen: [-5, "Asks questions. I sweat."], winifred: [-15, "Leaves notes on the fence. Laminated ones."],
      ansel: [-45, "He paced it out in clogs, and now it's my fault."],
    },
  },
  {
    id: "ansel", name: "Dr. Ansel Quill", first: "Ansel", pronoun: "he", job: "doctor", age: 39,
    traits: ["smug", "meticulous", "secretly weak-willed"],
    voice: "Diagnoses everyone. \"Mm. As I suspected.\"",
    want: "One patient who actually follows his advice.",
    secret: "He told the town to give up fried food, then ate 43 baskets of fried pickles on Gus's tab.",
    grudge: "Dorrit sells an enormous bun labeled \"Doctor Recommended\".", grudgeAgainst: "dorrit",
    home: "home_ansel", bed: [12, 3], workplace: "clinic", item: "basket of fried pickles", mood: "clinically superior",
    routine: [
      ["07:00", "square", "power walking"], ["08:00", "bakery", "disapproving of butter"], ["09:00", "clinic", "seeing patients"],
      ["12:15", "square", "commenting on lunches"], ["13:15", "clinic", "writing prescriptions for kale"], ["17:15", "garden", "admiring the fence"],
      ["18:45", "bar", "\"collecting an order for Gus\""], ["20:15", "home_ansel", "dining privately"], ["22:00", "bed", "sleeping"],
    ],
    opinions: {
      dorrit: [-40, "That bun has my good name on it."], cyrus: [10, "Discreet about the antacids."],
      nadia: [5, "Good posture. Suspicious."], marlo: [15, "Never asks who the pickles are for."],
      gus: [5, "Poor man. High pickle bill."], hob: [-5, "Refuses yoga."],
      imogen: [-10, "Slouches."], winifred: [40, "An excellent neighbor. She must never ask about the clogs."],
      teo: [-10, "Measures things. Awkward."],
    },
  },
];

export const CHARACTER = Object.fromEntries(CHARACTERS.map((c) => [c.id, c])) as Record<CharacterId, CharacterDef>;

/** Where Teo works, by day. Shared chores keep him bumping into everyone. */
export const ROUNDS: [morning: LocationId, afternoon: LocationId][] = [
  ["townhall", "garage"], ["bar", "clinic"], ["shop", "newspaper"], ["dock", "bakery"], ["clinic", "shop"],
];

export function minutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}
