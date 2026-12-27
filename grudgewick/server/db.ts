import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import Database from "better-sqlite3";

export type Db = Database.Database;

export function openDb(file: string): Db {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 3000");
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_calls (
      id INTEGER PRIMARY KEY,
      real_day TEXT NOT NULL,
      at TEXT NOT NULL,
      town_day INTEGER NOT NULL,
      kind TEXT NOT NULL,
      model TEXT NOT NULL,
      status TEXT NOT NULL,            -- reserved, ok, invalid, error, stopped
      cost_usd REAL NOT NULL,          -- the worst case until the real cost is known
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cache_read_tokens INTEGER NOT NULL DEFAULT 0,
      cache_write_tokens INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS ai_calls_day ON ai_calls(real_day);

    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);

    CREATE TABLE IF NOT EXISTS relationships (
      from_id TEXT NOT NULL, to_id TEXT NOT NULL,
      score REAL NOT NULL CHECK (score BETWEEN -100 AND 100),
      reason TEXT NOT NULL,
      PRIMARY KEY (from_id, to_id)
    );

    -- What really happened. Each character's version lives in memories.
    CREATE TABLE IF NOT EXISTS facts (
      id TEXT PRIMARY KEY, truth TEXT NOT NULL, about TEXT NOT NULL, upends TEXT, day INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY,
      owner TEXT NOT NULL,
      text TEXT NOT NULL,
      clock REAL NOT NULL,
      people TEXT NOT NULL,
      importance INTEGER NOT NULL CHECK (importance BETWEEN 1 AND 10),
      source TEXT NOT NULL CHECK (source IN ('firsthand', 'gossip')),
      heard_from TEXT,
      fact_id TEXT REFERENCES facts(id),
      is_true INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS memories_owner ON memories(owner, active);

    CREATE TABLE IF NOT EXISTS drama (
      id INTEGER PRIMARY KEY, clock REAL NOT NULL, importance INTEGER NOT NULL, text TEXT NOT NULL,
      people TEXT NOT NULL, public INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS papers (day INTEGER PRIMARY KEY, content TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY, clock REAL NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL,
      place TEXT NOT NULL, purpose TEXT NOT NULL, source TEXT NOT NULL, content TEXT NOT NULL
    );
  `);
  return db;
}

export function readKv<T>(db: Db, key: string): T | null {
  const row = db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : null;
}

export function writeKv(db: Db, key: string, value: unknown): void {
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(key, JSON.stringify(value));
}
