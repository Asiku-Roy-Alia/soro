import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * SQLite via Node's built-in driver: no native build step and nothing extra to
 * install on the host. Set SORO_DB_PATH to move the file somewhere durable.
 * it defaults to ./data/soro.db relative to the working directory.
 */

const DB_PATH = resolve(
  /* turbopackIgnore: true */ process.env.SORO_DB_PATH || "data/soro.db"
);

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS matches (
  id           TEXT PRIMARY KEY,
  code         TEXT NOT NULL UNIQUE,
  stake        INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL,
  board        TEXT NOT NULL,
  turn         TEXT NOT NULL,
  first_turns  TEXT NOT NULL,
  baskets      TEXT NOT NULL,
  winner       TEXT,
  end_reason   TEXT,
  version      INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  match_id   TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seat       TEXT NOT NULL,
  token      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  paid       INTEGER NOT NULL DEFAULT 0,
  last_seen  INTEGER NOT NULL,
  PRIMARY KEY (match_id, seat)
);

CREATE TABLE IF NOT EXISTS moves (
  match_id    TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  ply         INTEGER NOT NULL,
  seat        TEXT NOT NULL,
  from_pit    TEXT NOT NULL,
  to_pit      TEXT NOT NULL,
  sown        INTEGER NOT NULL,
  captured    INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (match_id, ply)
);

CREATE TABLE IF NOT EXISTS payments (
  reference_id             TEXT PRIMARY KEY,
  external_id              TEXT NOT NULL UNIQUE,
  match_id                 TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seat                     TEXT NOT NULL,
  amount                   INTEGER NOT NULL,
  currency                 TEXT NOT NULL,
  provider_status          TEXT NOT NULL,
  financial_transaction_id TEXT,
  created_at               INTEGER NOT NULL,
  updated_at               INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_matches_code ON matches(code);
CREATE INDEX IF NOT EXISTS idx_seats_token ON seats(token);
CREATE INDEX IF NOT EXISTS idx_payments_match ON payments(match_id, seat);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_active_seat
  ON payments(match_id, seat)
  WHERE provider_status IN ('CREATED', 'PENDING', 'SUCCESSFUL');
`;

type Globals = typeof globalThis & { __soroDb?: DatabaseSync };

function open(): DatabaseSync {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(SCHEMA);
  return db;
}

/**
 * Held on globalThis so Next's dev-mode module reloading does not open a new
 * handle to the same file on every edit.
 */
export function database(): DatabaseSync {
  const globals = globalThis as Globals;
  if (!globals.__soroDb) globals.__soroDb = open();
  return globals.__soroDb;
}

export const databasePath = () => DB_PATH;

/** Release the file handle. Used by tests; the server keeps its handle open. */
export function closeDatabase() {
  const globals = globalThis as Globals;
  globals.__soroDb?.close();
  globals.__soroDb = undefined;
}
