import type { DatabaseSync } from "node:sqlite";
import { wrapSqliteError } from "./errors.js";

/**
 * Runs `work` in `BEGIN IMMEDIATE … COMMIT`: the write lock is taken at the start, so two connections queue on the
 * busy timeout instead of failing halfway (a read that turns into a write would fail at once when another process
 * wrote in between). `work` is synchronous on purpose: nothing else can use this connection until it returns, so one
 * connection needs no queue. Any error rolls everything back.
 */
export function tx<T>(db: DatabaseSync, work: () => T): T {
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      rollback(db);
      throw error;
    }
  } catch (error) {
    throw wrapSqliteError(error);
  }
}

/** A read of one statement is consistent by itself; this only turns a driver error into a `FlawDotError`. */
export function read<T>(work: () => T): T {
  try {
    return work();
  } catch (error) {
    throw wrapSqliteError(error);
  }
}

/** SQLite may have rolled back by itself (disk full, I/O error). A rollback that fails must not hide the first error. */
function rollback(db: DatabaseSync): void {
  try {
    if (db.isTransaction) {
      db.exec("ROLLBACK");
    }
  } catch {
    // the error that matters is the one that made us roll back
  }
}
