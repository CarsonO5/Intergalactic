import type { CharacterId } from "../../shared/types.ts";

export interface FactVersion { text: string; isTrue: boolean; heard?: boolean }
export interface FactDef {
  id: string;
  /** What really happened. Characters never see this unless their own version is the true one. */
  truth: string;
  about: CharacterId[];
  /** Learning the truth upends this person's grudge. */
  upends?: CharacterId;
  versions: Partial<Record<CharacterId, FactVersion>>;
}

const T = (text: string): FactVersion => ({ text, isTrue: true });
const F = (text: string, heard = false): FactVersion => ({ text, isTrue: false, heard });

export const FACTS: FactDef[] = [
  {
    id: "recipe", about: ["dorrit", "cyrus"], upends: "dorrit",
    truth: "The plum loaf recipe is printed on the flour bags Cyrus sells. Dorrit's Gran used the same bag.",
    versions: {
      dorrit: F("Cyrus stole Gran's recipe card. Nothing else explains his plum loaf."),
      cyrus: T("My plum loaf recipe is printed on the flour bag. Anyone can use it."),
      hob: F("Cyrus broke into the bakery for that recipe, Dorrit says.", true),
    },
  },
  {
    id: "gran", about: ["dorrit"],
    truth: "Dorrit's famous family recipe came off the back of a flour bag.",
    versions: { dorrit: T("Gran's recipe came off a flour bag. Nobody can ever know.") },
  },
  {
    id: "notebook", about: ["nadia"], upends: "cyrus",
    truth: "Nadia is the undercover judge for the Friendliest Town award.",
    versions: {
      nadia: T("I'm judging this town for the Friendliest Town award. So far it's scoring badly."),
      cyrus: F("Nadia is scouting locations for a chain store. The notes prove it."),
      winifred: F("Cyrus says the newcomer works for a chain store.", true),
    },
  },
  {
    id: "taxjoke", about: ["nadia", "marlo"],
    truth: "Marlo called Nadia \"the tax inspector\" as a joke, and the whole town believed it.",
    versions: {
      nadia: T("Marlo told everyone I was the tax inspector, and now nobody sits near me."),
      marlo: T("I called Nadia the tax inspector for a laugh. It stuck a bit too well."),
      gus: F("Nadia's the tax inspector.", true), imogen: F("Nadia is a tax inspector, according to Marlo.", true),
      dorrit: F("That Nadia is the tax inspector, Hob heard it at the bar.", true),
    },
  },
  {
    id: "pickles", about: ["ansel", "gus", "marlo"], upends: "marlo",
    truth: "Ansel ate 43 baskets of fried pickles and put them on Gus's tab.",
    versions: {
      ansel: T("I ate all 43 baskets of fried pickles and put them on Gus's tab."),
      marlo: F("Gus ran up a tab of 43 baskets of fried pickles and won't pay."),
      gus: F("Marlo invented a pickle bill to squeeze me. I hate pickles."),
      imogen: F("Gus is hiding a fried pickle problem, Marlo says.", true),
    },
  },
  {
    id: "scale", about: ["teo", "gus", "hob"], upends: "gus",
    truth: "Teo's botched repair made the contest scale read two pounds heavy after Gus had weighed in. Gus really won.",
    versions: {
      teo: T("I broke the contest scale mid-contest. Gus really won, and I never told him."),
      gus: F("Hob stuffed lead sinkers in his fish to beat me."),
      hob: F("I won that contest fairly with the biggest salmon this harbor has seen."),
    },
  },
  {
    id: "tip", about: ["gus", "imogen", "hob"], upends: "hob",
    truth: "Gus sent the anonymous tip about sinkers. He had no proof.",
    versions: {
      gus: T("I sent the paper the sinker tip. Had no proof."),
      hob: F("Imogen made up the sinkers story to sell papers."),
      imogen: F("A reliable anonymous source confirmed sinkers in the salmon."),
    },
  },
  {
    id: "seasick", about: ["hob"],
    truth: "Hob gets seasick and only fishes off the end of the dock.",
    versions: { hob: T("I get seasick. I've never fished past the end of the dock.") },
  },
  {
    id: "ads", about: ["winifred", "imogen"],
    truth: "Winifred pulled the town's ads because of the \"MARE OPENS BRIDGE\" typo, not the budget.",
    versions: {
      winifred: T("I pulled the paper's ads because they called me a mare."),
      imogen: F("Winifred cut our ads to bury a scandal. The typo was just her excuse."),
      cyrus: F("The town cut the paper's ads to save money, the mayor says.", true),
    },
  },
  {
    id: "letters", about: ["imogen"],
    truth: "Imogen writes every letter to the editor herself.",
    versions: { imogen: T("I write all the letters to the editor. Every single one.") },
  },
  {
    id: "clogs", about: ["ansel", "teo", "winifred"], upends: "winifred",
    truth: "Ansel measured the fence line by pacing it in clogs. Teo built exactly where Ansel told him to.",
    versions: {
      ansel: T("I paced out the fence line in my clogs. The mistake is mine, not Teo's."),
      teo: T("Ansel paced out the fence in clogs and told me where to dig. Then he let me take the blame."),
      winifred: F("Teo mismeasured and built the fence a foot into my roses."),
      cyrus: F("Teo can't measure. Ask the mayor's roses.", true),
    },
  },
  {
    id: "bun", about: ["ansel", "dorrit"], upends: "ansel",
    truth: "Ansel ate one of the buns and said \"I'd recommend that\" out loud, so Dorrit put it on the label.",
    versions: {
      dorrit: T("Ansel ate the bun and said \"I'd recommend that\". So I wrote it on the label."),
      ansel: F("Dorrit put my name on that bun to mock my profession."),
      teo: F("Ansel gets paid for every Doctor Recommended bun, somebody said.", true),
    },
  },
  {
    id: "coin", about: ["winifred"],
    truth: "The last election was a tie, and Winifred settled it alone with a coin toss.",
    versions: { winifred: T("The election was a tie. I flipped a coin, alone, and I won.") },
  },
  {
    id: "discount", about: ["cyrus"],
    truth: "Cyrus's hand-imported goods come from a discount store one town over.",
    versions: {
      cyrus: T("My hand-imported goods come from the discount store one town over."),
      marlo: F("Cyrus smuggles that jam in by boat. Nobody pays that much for legal jam."),
    },
  },
  {
    id: "book", about: ["marlo"],
    truth: "Marlo runs a betting book on the town's feuds and stirs them up.",
    versions: {
      marlo: T("I run a betting book on the feuds, and I nudge them along."),
      teo: F("Marlo keeps a list of everyone's birthdays in that ledger. So thoughtful."),
    },
  },
];

/** The one fact each character most wants buried */
export const SECRET_FACT: Record<CharacterId, string> = {
  dorrit: "gran", cyrus: "discount", nadia: "notebook", marlo: "book", gus: "tip",
  hob: "seasick", imogen: "letters", winifred: "coin", teo: "scale", ansel: "pickles",
};
