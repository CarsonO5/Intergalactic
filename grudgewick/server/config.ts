import "dotenv/config";

const num = (name: string, fallback: number): number => {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a number of 0 or more, got "${raw}"`);
  return value;
};
const bool = (name: string, fallback: boolean): boolean => {
  const raw = process.env[name]?.trim().toLowerCase();
  return raw ? raw === "true" || raw === "1" : fallback;
};

export interface Config {
  mock: boolean;
  budgetUsd: number;
  maxCalls: number;
  runUnwatched: boolean;
  dayLengthMinutes: number;
  modelFast: string;
  modelDeep: string;
  port: number;
  dataDir: string;
}

export function loadConfig(): Config {
  return {
    // Without a key there is nothing to call, so stay in mock mode instead of failing every call.
    mock: bool("MOCK_CLAUDE", !process.env.ANTHROPIC_API_KEY),
    budgetUsd: num("DAILY_BUDGET_USD", 1),
    maxCalls: Math.floor(num("MAX_CALLS_PER_DAY", 300)),
    runUnwatched: bool("RUN_UNWATCHED", false),
    dayLengthMinutes: Math.max(1, num("DAY_LENGTH_MINUTES", 20)),
    modelFast: process.env.MODEL_FAST || "claude-haiku-5-5",
    modelDeep: process.env.MODEL_DEEP || "claude-sonnet-5-6",
    port: num("PORT", 8787),
    dataDir: process.env.DATA_DIR || "data",
  };
}
