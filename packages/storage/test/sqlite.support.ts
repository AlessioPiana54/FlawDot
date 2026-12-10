import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";
import { ManualClock } from "@flawdot/test-support";
import { createSqliteStorage, type SqliteStorage } from "../src/index.js";
import { noRestrict } from "./secrets.support.js";

// Named `sqlite.*` on purpose: `sqlite.boundary.test.ts` lets only the files with this prefix name the driver.

/** An open connection keeps the file locked on Windows, so a folder is removed only after it is closed. */
export function removeFolder(folder: string): void {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

/**
 * Folders and storages that a test file makes: `afterEach` closes every storage and then removes every folder.
 * Call it once at the top of the file.
 */
export function useSqliteHomes(): {
  newHome: () => string;
  open: (home: string, busyTimeoutMs?: number) => SqliteStorage;
} {
  const folders: string[] = [];
  const opened: SqliteStorage[] = [];
  afterEach(() => {
    for (const storage of opened.splice(0)) {
      storage.close();
    }
    for (const folder of folders.splice(0)) {
      removeFolder(folder);
    }
  });
  return {
    newHome: () => {
      const folder = mkdtempSync(join(tmpdir(), "flawdot-sqlite-"));
      folders.push(folder);
      return folder;
    },
    open: (home, busyTimeoutMs) => {
      const storage = createSqliteStorage({
        home,
        clock: new ManualClock(),
        busyTimeoutMs,
        restrict: noRestrict, // the access lists have tests of their own; here every storage would run icacls
      });
      opened.push(storage);
      return storage;
    },
  };
}

export interface HeldLock {
  /** Resolves when the other process has committed, closed the file and gone. */
  readonly released: Promise<void>;
  /** Makes the other process commit now, instead of when its time is up. */
  release(): void;
}

/**
 * Another process that opens `file`, takes a lock with `begin`, runs `sql` inside it, and holds the lock for
 * `holdMs` before it commits. Resolves when the lock is held. A lock held by a second connection of this process
 * could not make this process wait: the driver is synchronous.
 */
export function holdLock(
  file: string,
  begin: "BEGIN IMMEDIATE" | "BEGIN EXCLUSIVE",
  holdMs: number,
  sql = "",
): Promise<HeldLock> {
  const script = fileURLToPath(new URL("./sqlite.hold-lock.mjs", import.meta.url));
  const child = spawn(process.execPath, [script, file, begin, String(holdMs), sql], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  let errors = "";
  child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
  const released = new Promise<void>((resolve, reject) => {
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`the process that holds the lock failed (${String(code)}): ${errors}`));
      }
    });
  });
  released.catch(() => undefined); // reported where it is awaited, not as an unhandled rejection
  return new Promise<HeldLock>((resolve, reject) => {
    child.stdout.on("data", (chunk: Buffer) => {
      if (chunk.toString().includes("locked")) {
        resolve({ released, release: () => child.stdin.write("release") });
      }
    });
    child.on("error", reject);
    child.on("close", () =>
      reject(new Error(`the process ended before it held the lock: ${errors}`)),
    );
  });
}
