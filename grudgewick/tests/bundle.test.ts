import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("never puts the API key, or the SDK, in the client bundle", () => {
  const out = mkdtempSync(join(tmpdir(), "grudge-dist-"));
  const secret = "sk-ant-test-THIS-MUST-NOT-LEAK";
  try {
    execFileSync("npx", ["vite", "build", "--outDir", out, "--logLevel", "error"], { env: { ...process.env, ANTHROPIC_API_KEY: secret } });
    const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    expect(files.length).toBeGreaterThan(2);
    const bundle = files.map((f) => readFileSync(join(f.parentPath, f.name), "latin1")).join("\n");
    for (const banned of [secret, "ANTHROPIC_API_KEY", "x-api-key", "api.anthropic.com"]) expect(bundle).not.toContain(banned);
  } finally { rmSync(out, { recursive: true }); }
}, 120_000);
