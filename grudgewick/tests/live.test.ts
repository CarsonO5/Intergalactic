import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { liveTransport } from "../server/ai/callClaude.ts";
import { TOWN_RULES } from "../server/ai/prompts.ts";
import { ConversationSchema, PaperSchema, PlanSchema, ReactionSchema, ReflectionSchema } from "../server/ai/schemas.ts";
import { makeGate, request } from "./helpers.ts";

/** The real SDK talking to a stand-in for the API, so the live path is tested without a key or a cent. */
let server: Server, seen: { headers: Record<string, unknown>; body: any }[], respond: (n: number) => { status: number; body: object };
const message = (over: object = {}) => ({
  id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", stop_sequence: null,
  content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: '{"ok":true}' }],
  usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 1500, cache_creation_input_tokens: 7 }, ...over,
});
const saved = { ...process.env };

beforeEach(async () => {
  seen = [];
  respond = () => ({ status: 200, body: message() });
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d)).on("end", () => {
      seen.push({ headers: req.headers, body: JSON.parse(raw) });
      const { status, body } = respond(seen.length);
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.ANTHROPIC_API_KEY = "test-key";
});
afterEach(async () => {
  process.env = { ...saved };
  await new Promise((r) => server.close(r));
});

describe("the live transport", () => {
  it("sends a cacheable system prompt and a strict schema, and reads past thinking blocks", async () => {
    const { gate, db } = makeGate({ transport: liveTransport() });
    expect(await gate.callClaude(request({ system: TOWN_RULES }))).toEqual({ ok: true, data: { ok: true } });
    const { body } = seen[0]!;
    expect(body.system).toEqual([{ type: "text", text: TOWN_RULES, cache_control: { type: "ephemeral" } }]);
    expect(body.output_config.effort).toBe("low");
    expect(body.output_config.format).toMatchObject({ type: "json_schema", schema: { type: "object", additionalProperties: false } });
    for (const gone of ["temperature", "top_p", "top_k", "thinking"]) expect(body).not.toHaveProperty(gone);
    expect(db.prepare("SELECT input_tokens i, output_tokens o, cache_read_tokens r, cache_write_tokens w FROM ai_calls").get()).toEqual({ i: 100, o: 50, r: 1500, w: 7 });
  });

  it("retries an overloaded API without help from the SDK, counting each attempt", async () => {
    respond = (n) => (n < 3 ? { status: 529, body: { type: "error", error: { type: "overloaded_error", message: "busy" } } } : { status: 200, body: message() });
    const { gate, ledger } = makeGate({ transport: liveTransport() });
    expect((await gate.callClaude(request())).ok).toBe(true);
    expect(seen).toHaveLength(3);
    expect(ledger.totals().calls).toBe(3);
  });

  it("spends nothing and sends nothing without a key", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const { gate, ledger } = makeGate({ transport: liveTransport() });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "bad_key" });
    expect(seen).toHaveLength(0);
    expect(ledger.totals().spent).toBe(0);
  });

  it("gives up for good on a rejected key, for free", async () => {
    respond = () => ({ status: 401, body: { type: "error", error: { type: "authentication_error", message: "no" } } });
    const { gate, ledger } = makeGate({ transport: liveTransport() });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "bad_key" });
    expect(await gate.callClaude(request())).toEqual({ ok: false, reason: "bad_key" });
    expect(ledger.totals()).toEqual({ calls: 1, spent: 0 });
  });

  it("produces schemas the API accepts", async () => {
    const { gate } = makeGate({ transport: liveTransport() });
    for (const schema of [ConversationSchema, PlanSchema, ReactionSchema, ReflectionSchema, PaperSchema]) await gate.callClaude(request({ schema: schema as never }));
    const check = (node: any): void => {
      if (!node || typeof node !== "object") return;
      if (node.type === "object") {
        expect(node.additionalProperties).toBe(false);
        expect([...node.required].sort()).toEqual(Object.keys(node.properties).sort());
      }
      for (const banned of ["nullable", "minLength", "maxLength", "minimum", "maximum", "maxItems"]) if (typeof node[banned] === "number" || node[banned] === true) throw new Error(`Schema uses ${banned}`);
      Object.values(node).forEach(check);
    };
    expect(seen).toHaveLength(5);
    for (const { body } of seen) check(body.output_config.format.schema);
  });

  it("uses a fixed prompt long enough to cache", () => {
    // Both default models need 512 tokens. Even at a generous 6 characters per token this clears it.
    expect(TOWN_RULES.length / 6).toBeGreaterThan(512);
    expect(TOWN_RULES).not.toMatch(/\d{4}-\d\d-\d\d|\d\d:\d\d/);
  });
});
