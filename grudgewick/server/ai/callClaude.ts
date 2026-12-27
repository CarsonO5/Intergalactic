/**
 * The only door to Claude. Nothing else in the project may import the SDK (a test enforces it).
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { costOf, priceFor, type Usage } from "../../config/pricing.ts";
import type { Ledger, Refusal } from "./ledger.ts";

export type CallKind = "plan" | "conversation" | "reaction" | "reflection" | "newspaper";

export interface ClaudeRequest<T> {
  kind: CallKind;
  model: string;
  /** Fixed rules. Identical on every call so it can be cached. */
  system: string;
  /** What is happening right now, as JSON data */
  user: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  townDay: number;
  /** Structured scene details that only mock mode reads */
  scene?: unknown;
}

export interface RawReply { text: string; stopReason: string | null; usage: Usage }
export type Transport = (request: ClaudeRequest<unknown>, signal: AbortSignal) => Promise<RawReply>;

export type FailReason = Refusal | "stopped" | "no_viewer" | "no_price" | "bad_key" | "invalid" | "error";
export type ClaudeResult<T> = { ok: true; data: T } | { ok: false; reason: FailReason };
export type CallClaude = <T>(request: ClaudeRequest<T>) => Promise<ClaudeResult<T>>;

/** Thrown by transports so the caller knows whether to retry and whether money may have been spent. */
export class TransportError extends Error {
  readonly retryable: boolean;
  readonly mayHaveBeenBilled: boolean;
  readonly badKey: boolean;
  constructor(message: string, retryable: boolean, mayHaveBeenBilled: boolean, badKey = false) {
    super(message);
    this.retryable = retryable;
    this.mayHaveBeenBilled = mayHaveBeenBilled;
    this.badKey = badKey;
  }
}

const MAX_RETRIES = 2;
const MAX_PARALLEL = 3;
const CALL_TIMEOUT_MS = 60_000;
/** Covers the message wrapper and the schema instructions the API adds on its side. */
const OVERHEAD_TOKENS = 800;

/**
 * An upper bound, not a guess at the average. English runs near 4 characters per token, so 2 leaves
 * ample room, and anything outside plain ASCII is counted at a full token per byte.
 */
export function maxInputTokens(request: ClaudeRequest<unknown>): number {
  const text = request.system + request.user + JSON.stringify(zodOutputFormat(request.schema).schema);
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return Math.ceil(ascii / 2) + (Buffer.byteLength(text) - ascii) + OVERHEAD_TOKENS;
}

/** Every input token at the dearest input rate (a cache write) plus every output token allowed. */
export function worstCaseCost(request: ClaudeRequest<unknown>): number | null {
  const inputTokens = maxInputTokens(request);
  const price = priceFor(request.model, inputTokens);
  if (!price) return null;
  return (inputTokens * Math.max(price.input, price.cacheWrite) + request.maxTokens * price.output) / 1_000_000;
}

export interface GateOptions {
  ledger: Ledger;
  transport: Transport;
  /** False when nobody is watching and RUN_UNWATCHED is off */
  mayRun: () => boolean;
  onProblem?: (message: string) => void;
  backoffMs?: number;
}

export class ClaudeGate {
  stopped = false;
  /** Why the most recent call did not go through, cleared by the next success */
  lastFailure: FailReason | null = null;
  private readonly options: GateOptions;
  private readonly inFlight = new Set<AbortController>();
  private readonly waiting: (() => void)[] = [];
  private running = 0;
  /** A rejected key stays rejected until a restart, so stop spending calls on it. */
  private keyRejected = false;

  constructor(options: GateOptions) {
    this.options = options;
  }

  /** The big red switch. Cancels calls in flight as well as future ones. */
  setStopped(stopped: boolean): void {
    this.stopped = stopped;
    if (stopped) for (const call of this.inFlight) call.abort();
  }

  /** Never throws. Callers get data or a reason, and carry on with a scripted action. */
  readonly callClaude: CallClaude = async <T>(request: ClaudeRequest<T>): Promise<ClaudeResult<T>> => {
    while (this.running >= MAX_PARALLEL) await new Promise<void>((go) => this.waiting.push(go));
    this.running++;
    try {
      const result = await this.attempt(request);
      this.lastFailure = result.ok ? null : result.reason;
      return result;
    } catch (error) {
      this.options.onProblem?.(`Unexpected failure in ${request.kind}: ${String(error)}`);
      this.lastFailure = "error";
      return { ok: false, reason: "error" };
    } finally {
      this.running--;
      this.waiting.shift()?.();
    }
  };

  private async attempt<T>(request: ClaudeRequest<T>): Promise<ClaudeResult<T>> {
    const { ledger, transport, mayRun, onProblem } = this.options;
    const worstCaseUsd = worstCaseCost(request);
    if (worstCaseUsd === null) {
      onProblem?.(`No price for model "${request.model}". Add it to config/pricing.ts.`);
      return { ok: false, reason: "no_price" };
    }

    for (let tries = 0; ; tries++) {
      // Checked before every attempt, because a retry can outlive the budget or the audience.
      if (this.stopped) return { ok: false, reason: "stopped" };
      if (this.keyRejected) return { ok: false, reason: "bad_key" };
      if (!mayRun()) return { ok: false, reason: "no_viewer" };
      const slot = ledger.reserve({ kind: request.kind, model: request.model, townDay: request.townDay, worstCaseUsd });
      if ("refused" in slot) return { ok: false, reason: slot.refused };

      const controller = new AbortController();
      this.inFlight.add(controller);
      let reply: RawReply;
      try {
        reply = await transport(request, controller.signal);
      } catch (error) {
        const aborted = controller.signal.aborted;
        const known = error instanceof TransportError ? error : new TransportError(String(error), false, true);
        ledger.fail(slot.id, aborted ? "stopped" : "error", aborted || known.mayHaveBeenBilled);
        if (aborted) return { ok: false, reason: "stopped" };
        onProblem?.(`${request.kind} call failed (attempt ${tries + 1}): ${known.message}`);
        if (known.badKey) {
          this.keyRejected = true;
          return { ok: false, reason: "bad_key" };
        }
        if (!known.retryable || tries >= MAX_RETRIES) return { ok: false, reason: "error" };
        await new Promise((r) => setTimeout(r, (this.options.backoffMs ?? 1000) * 3 ** tries));
        continue;
      } finally {
        this.inFlight.delete(controller);
      }

      const cost = costOf(request.model, reply.usage);
      const data = reply.stopReason === "end_turn" ? parseReply(reply.text, request.schema) : null;
      ledger.settle(slot.id, data === null ? "invalid" : "ok", reply.usage, cost);
      if (data !== null) return { ok: true, data };
      onProblem?.(`${request.kind} reply was unusable (stop reason: ${reply.stopReason}). Using a scripted action.`);
      return { ok: false, reason: "invalid" };
    }
  }
}

function parseReply<T>(text: string, schema: z.ZodType<T>): T | null {
  try {
    const result = schema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** The real thing. The key is read from the environment by the SDK and never leaves this process. */
export function liveTransport(): Transport {
  // Retries happen in ClaudeGate, where each one is checked against the cap and counted.
  const client = new Anthropic({ maxRetries: 0, timeout: CALL_TIMEOUT_MS });
  return async (request, signal) => {
    if (!process.env.ANTHROPIC_API_KEY) throw new TransportError("ANTHROPIC_API_KEY is not set in .env", false, false, true);
    try {
      const { type, schema } = zodOutputFormat(request.schema);
      const message = await client.messages.create(
        {
          model: request.model,
          max_tokens: request.maxTokens,
          system: [{ type: "text", text: request.system, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: request.user }],
          output_config: { effort: request.effort, format: { type, schema } },
          // No server-side model fallback: a rescue would bill at another model's price, which the
          // worst-case estimate could not have known. A refusal becomes a scripted action instead.
        },
        { signal },
      );
      return {
        text: message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(""),
        stopReason: message.stop_reason,
        usage: {
          input: message.usage.input_tokens,
          output: message.usage.output_tokens,
          cacheRead: message.usage.cache_read_input_tokens ?? 0,
          cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
        },
      };
    } catch (error) {
      if (error instanceof Anthropic.APIUserAbortError) throw new TransportError("Cancelled", false, true);
      // Timeouts and dropped connections: the reply may exist and be billed without reaching us.
      if (error instanceof Anthropic.APIConnectionError) throw new TransportError(error.message, true, true);
      if (error instanceof Anthropic.APIError) {
        const status = error.status ?? 0;
        throw new TransportError(`${status} ${error.name}`, status === 408 || status === 409 || status === 429 || status >= 500, false, status === 401);
      }
      throw error;
    }
  };
}
