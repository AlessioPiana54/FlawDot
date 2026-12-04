import { closeSync, openSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { FlawDotError } from "@flawdot/core-model";
import { wrapSqliteError } from "./errors.js";
import { migrate, type Migration } from "./migrations.js";

// The only place that loads `node:sqlite` (the lint rule and `sqlite.boundary.test.ts` hold the others out).
// `process.getBuiltinModule` instead of a static import: a bundler or a test runner that does not know the module
// would try to resolve it as a package.
const { DatabaseSync: Database } = process.getBuiltinModule("node:sqlite");

export interface OpenOptions {
  /** How long a writer waits for another connection's lock before it gives up. Default 5000. */
  readonly busyTimeoutMs?: number | undefined;
  /** For tests: a shorter or longer list than the real one. */
  readonly migrations?: readonly Migration[] | undefined;
}

/** What `readJson` needs of a Zod schema: this package imports only core-model, so it does not import Zod. */
export interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

// Two processes that open a new file together (the web app and the MCP server) can get "busy" from the pragma that
// switches the file to WAL, which does not wait for the other one: measured, 31 opens in 120 with three processes.
// The open is tried again, from the start, a few times.
const OPEN_ATTEMPTS = 8;
const pause = (milliseconds: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
};

/**
 * Opens the file (it must be in a folder that exists), sets the pragmas and migrates. The file is made private to the
 * user where the system has modes (the WAL files follow the mode of the main one). If anything fails the connection is
 * closed before the error goes out: an open handle keeps the file locked on Windows.
 */
export function openDatabase(file: string, options: OpenOptions = {}): DatabaseSync {
  closeSync(openSync(file, "a", 0o600));
  for (let attempt = 1; ; attempt += 1) {
    try {
      return openOnce(file, options);
    } catch (error) {
      const wrapped = wrapSqliteError(error);
      if (!wrapped.retryable || attempt >= OPEN_ATTEMPTS) {
        throw wrapped;
      }
      pause(25 * attempt);
    }
  }
}

function openOnce(file: string, options: OpenOptions): DatabaseSync {
  let db: DatabaseSync | undefined;
  try {
    db = new Database(file, { timeout: options.busyTimeoutMs ?? 5000 });
    // WAL: a reader never blocks a writer, which is what the web app and the MCP server need when both are open.
    // NORMAL is safe under WAL: a crash can lose the last commit, never corrupt the file.
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON");
    migrate(db, options.migrations);
    return db;
  } catch (error) {
    try {
      db?.close();
    } catch {
      // closing is best effort: the error that matters is the first one
    }
    throw error;
  }
}

/** What is stored is not trusted: a value that is not the model is `INTERNAL`, not the caller's fault. */
export function checkStored<T>(schema: Parser<T>, value: unknown, what: string): T {
  const checked = schema.safeParse(value);
  if (!checked.success) {
    throw new FlawDotError("INTERNAL", `A stored ${what} is not valid`);
  }
  return checked.data;
}

/** The `data_json` column of a row, parsed and checked. The message never carries the text. */
export function readJson<T>(schema: Parser<T>, row: unknown, what: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String((row as { data_json: unknown }).data_json));
  } catch {
    throw new FlawDotError("INTERNAL", `A stored ${what} is not valid`);
  }
  return checkStored(schema, parsed, what);
}

/** `table` is one of two names in code, never a value from outside: only the id is bound. */
export function requireRow(
  db: DatabaseSync,
  table: "projects" | "runs",
  id: string,
  notFound: string,
): void {
  if (db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) === undefined) {
    throw new FlawDotError("INVALID_INPUT", notFound);
  }
}
