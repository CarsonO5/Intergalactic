/**
 * Claude API prices in US dollars per million tokens.
 *
 * Checked 2026-12-27 against the official docs:
 * https://platform.claude.com/docs/en/about-claude/pricing
 *
 * If you switch models in .env, add the model here first. A model with no price is refused,
 * because the spending cap cannot protect you from a cost it does not know.
 */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  /** 5-minute cache write */
  cacheWrite: number;
}

interface PriceEntry extends ModelPrice {
  /** Some models charge more once the prompt passes a size. */
  longPrompt?: { overTokens: number; price: ModelPrice };
}

const PRICES: Record<string, PriceEntry> = {
  "claude-haiku-5-5": {
    input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125,
    longPrompt: { overTokens: 100_000, price: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 } },
  },
  "claude-sonnet-5-6": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};

export function priceFor(model: string, promptTokens: number): ModelPrice | null {
  const entry = PRICES[model];
  if (!entry) return null;
  return entry.longPrompt && promptTokens > entry.longPrompt.overTokens ? entry.longPrompt.price : entry;
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export function costOf(model: string, usage: Usage): number {
  const price = priceFor(model, usage.input + usage.cacheRead + usage.cacheWrite);
  if (!price) throw new Error(`No price configured for ${model}`);
  return (
    (usage.input * price.input +
      usage.output * price.output +
      usage.cacheRead * price.cacheRead +
      usage.cacheWrite * price.cacheWrite) /
    1_000_000
  );
}
