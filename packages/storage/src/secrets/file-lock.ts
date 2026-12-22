import { randomBytes } from "node:crypto";
import {
  linkSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

export interface FileLockOptions {
  /** How long to wait for a lock that another process holds. */
  readonly timeoutMs: number;
  /** A lock older than this is the lock of a process that is gone, and is taken over. */
  readonly staleMs: number;
}

/** The lock stayed with another process for the whole wait. */
export class LockBusyError extends Error {
  constructor() {
    super("The lock is held by another process");
    this.name = "LockBusyError";
  }
}

const POLL_MS = 25;

const isStale = (path: string, staleMs: number): boolean => {
  try {
    return Date.now() - statSync(path).mtimeMs > staleMs;
  } catch {
    return false; // it went away: the next try takes it
  }
};

/**
 * A lock that is old is moved away and not deleted: of two processes that find it old, only one can move it, and the other
 * finds nothing. If what was moved is a lock that another process made a moment ago, it is put back.
 */
function takeOver(path: string, staleMs: number): void {
  const moved = `${path}.${randomBytes(4).toString("hex")}.old`;
  try {
    renameSync(path, moved);
  } catch {
    return;
  }
  try {
    if (!isStale(moved, staleMs)) {
      linkSync(moved, path);
    }
  } catch {
    // the lock was made again meanwhile: that one stands
  }
  try {
    rmSync(moved, { force: true });
  } catch {
    // an old lock that cannot be removed is only a file that nothing reads
  }
}

/**
 * Runs `work` while this process holds the lock file `path` (made with `wx`, so the system lets one process have it).
 * The file holds a token of this call, and only a file that still holds it is removed at the end: a lock that another
 * process made after taking ours over is never removed by us. Throws `LockBusyError` when the wait is over, and what the
 * system says for any other failure to make the lock (the caller turns both into a message of its own).
 */
export async function withFileLock<T>(
  path: string,
  options: FileLockOptions,
  work: () => Promise<T>,
): Promise<T> {
  const token = randomBytes(8).toString("hex");
  const deadline = Date.now() + options.timeoutMs;
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  for (;;) {
    try {
      writeFileSync(path, token, { flag: "wx", mode: 0o600 });
      break;
    } catch (error) {
      if ((error as { code?: unknown }).code !== "EEXIST") {
        throw error;
      }
    }
    if (isStale(path, options.staleMs)) {
      // Several processes find the old lock together: each waits a different moment and looks again, so that the first to
      // take it over has made a new lock before the others move anything, and they find it fresh.
      await new Promise<void>((resolve) => setTimeout(resolve, Math.random() * POLL_MS * 2));
      if (isStale(path, options.staleMs)) {
        takeOver(path, options.staleMs);
      }
      // A lock that cannot be moved (a tool of the system holds it) must not keep this call here beyond its time.
      if (Date.now() >= deadline) {
        throw new LockBusyError();
      }
      continue;
    }
    if (Date.now() >= deadline) {
      throw new LockBusyError();
    }
    await new Promise<void>((resolve) => setTimeout(resolve, POLL_MS));
  }
  try {
    return await work();
  } finally {
    try {
      if (readFileSync(path, "utf8") === token) {
        unlinkSync(path);
      }
    } catch {
      // gone, or no longer ours: nothing to remove
    }
  }
}
