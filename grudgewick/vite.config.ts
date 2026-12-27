import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { defineConfig } from "vite";

// Take the port, and nothing else, from .env so the key never enters the client build.
const port = process.env.PORT ?? (existsSync(".env") ? parse(readFileSync(".env")).PORT : undefined) ?? "8787";

export default defineConfig({
  root: "client",
  // Vite looks for env files in client/, which has none. The .env with the key is one level up.
  envDir: ".",
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 900 },
  server: { port: 5173, proxy: { "/ws": { target: `ws://127.0.0.1:${port}`, ws: true } } },
});
