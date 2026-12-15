import { FlawDotError } from "@flawdot/core-model";

// The primary SQLite result codes that are told apart. Everything else is a plain "Database error".
const BUSY = new Set([5, 6]); // SQLITE_BUSY, SQLITE_LOCKED
const DAMAGED = new Set([11, 26]); // SQLITE_CORRUPT, SQLITE_NOTADB
const UNUSABLE = new Set([8, 10, 13, 14]); // READONLY, IOERR, FULL, CANTOPEN
const CONSTRAINT = new Set([19]); // SQLITE_CONSTRAINT

/**
 * Messages never carry the SQL, a path or a value: the original error is `cause` only, and `toShape` drops it.
 * The code is the low byte of the extended code (3091 is a constraint, 19). A busy database is the only error
 * that is `retryable`, and `openDatabase` relies on that.
 */
export function wrapSqliteError(error: unknown): FlawDotError {
  if (error instanceof FlawDotError) {
    return error;
  }
  const raw = error as { code?: unknown; errcode?: unknown };
  if (raw.code === "ERR_INVALID_STATE") {
    return new FlawDotError("INTERNAL", "The database is closed", { cause: error });
  }
  const code = typeof raw.errcode === "number" ? raw.errcode % 256 : undefined;
  if (code !== undefined && BUSY.has(code)) {
    return new FlawDotError("INTERNAL", "The database is busy: try again", {
      cause: error,
      retryable: true,
    });
  }
  if (code !== undefined && DAMAGED.has(code)) {
    return new FlawDotError("INTERNAL", "The database file is damaged", { cause: error });
  }
  if (code !== undefined && UNUSABLE.has(code)) {
    return new FlawDotError("INTERNAL", "The database cannot be read or written", {
      cause: error,
    });
  }
  if (code !== undefined && CONSTRAINT.has(code)) {
    return new FlawDotError("INTERNAL", "A database rule was broken", { cause: error });
  }
  return new FlawDotError("INTERNAL", "Database error", { cause: error });
}
