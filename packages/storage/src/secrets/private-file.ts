import { randomBytes } from "node:crypto";
import {
  chmodSync,
  closeSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { Restrict } from "./restrict.js";

/** Where the temporary files are made: a folder of our own next to the target, private before anything is put in it. */
const TEMPORARY_FOLDER = ".writing";

/** How a finished temporary file gets its name. The tests replace both, to fail a rename on purpose and not to wait. */
export interface Renaming {
  readonly rename: (from: string, to: string) => void;
  /** Waits, without giving the event loop back: the writes of a secret are synchronous. */
  readonly pause: (ms: number) => void;
}

export const systemRenaming: Renaming = {
  rename: renameSync,
  pause: (ms) => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  },
};

// On Windows a rename over a file that another program holds open for a moment (an antivirus that scans the file that was
// just written, the indexer, a backup tool) fails with EPERM, EACCES or EBUSY, and the same rename a moment later works.
// Three more tries, 0.3 s in all, before the error goes on. On POSIX these codes do not go away by themselves: the
// tries only make that failure 0.3 s later.
const RENAME_PAUSES_MS = [25, 75, 200] as const;
const RENAME_BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);

/** Renames `from` over `to`, and tries again a few times while the system says the file is held by another program. */
export function renameOver(from: string, to: string, renaming: Renaming = systemRenaming): void {
  for (const pause of [...RENAME_PAUSES_MS, undefined]) {
    try {
      renaming.rename(from, to);
      return;
    } catch (error) {
      if (pause === undefined || !RENAME_BUSY.has(String((error as { code?: unknown }).code))) {
        throw error;
      }
      renaming.pause(pause);
    }
  }
}

/**
 * Writes `content` so that no other file or user ever sees it half written or readable. The temporary file is made in a
 * folder next to the target that is restricted *first*: on Windows a file takes the access list of its folder, so it is
 * made with the user alone on it and there is no moment when another user could open it and keep the handle while the
 * secret is written (a later `icacls` on the file does not close a handle that is already open). The file is then
 * restricted too (explicit, no inherited entries), the secret goes into it, and it is renamed over the target (atomic: the
 * old content is there until the new one is complete; a rename that the system refuses for a moment is tried again, see
 * `renameOver`). On any failure the temporary file is removed and the error goes
 * on to the caller, who rewraps it. The folder of the target is made 0700 if it is created here; one that exists is not
 * touched, and the folder of the temporary files is ours and always restricted. With `exclusive` the file is made only if there
 * is none (`EEXIST` otherwise): the way to make a secret that two processes might both try to make.
 */
export function writePrivateFileAtomic(
  path: string,
  content: string,
  restrict: Restrict,
  options: { readonly exclusive?: boolean; readonly renaming?: Renaming } = {},
): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const folder = join(dirname(path), TEMPORARY_FOLDER);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  restrict.folder(folder); // before any file is made in it; if it fails, nothing is written
  removeStaleTemporaries(folder);
  const temporary = join(folder, `${String(process.pid)}.${randomBytes(6).toString("hex")}.tmp`);
  let descriptor: number | undefined;
  try {
    // Made empty and closed, then restricted: on Windows `icacls` changes the access list of a file that no handle holds.
    closeSync(openSync(temporary, "wx", 0o600));
    restrict.file(temporary); // before the secret is written, never after
    descriptor = openSync(temporary, "r+");
    writeSync(descriptor, content);
    fsyncSync(descriptor);
    closeSync(descriptor);
    descriptor = undefined;
    if (options.exclusive === true) {
      publishExclusively(temporary, path, options.renaming);
    } else {
      renameOver(temporary, path, options.renaming);
    }
  } catch (error) {
    if (descriptor !== undefined) {
      try {
        closeSync(descriptor);
      } catch {
        // the error that matters is the first one
      }
    }
    try {
      unlinkSync(temporary);
    } catch {
      // it may not exist
    }
    throw error;
  }
}

/**
 * Gives the finished temporary file the name `path` only if no file has it: of several processes that write at the same time,
 * the first wins and the others get `EEXIST`. A file system that cannot link (`EPERM`, `ENOTSUP`) falls back to the rename,
 * which is what a write that is not exclusive does anyway. The temporary name is removed once the link is made.
 */
function publishExclusively(temporary: string, path: string, renaming?: Renaming): void {
  try {
    linkSync(temporary, path);
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === "EEXIST") {
      throw error;
    }
    renameOver(temporary, path, renaming);
    return;
  }
  unlinkSync(temporary);
}

/**
 * `null` when there is no file (a file larger than `maxBytes` is a `RangeError`). On POSIX a file that is readable by others is made 0600 again (refusing would lock the
 * user out of their own key, and leaving it would keep a secret open to others).
 */
export function readPrivateFile(path: string, maxBytes = Number.POSITIVE_INFINITY): string | null {
  try {
    // A file larger than `maxBytes` is not what the caller keeps there: it is not read into memory, and a `RangeError` says so.
    if (statSync(path).size > maxBytes) {
      throw new RangeError("The file is larger than what is kept in it");
    }
    const content = readFileSync(path, "utf8");
    if (process.platform !== "win32" && (statSync(path).mode & 0o077) !== 0) {
      chmodSync(path, 0o600);
    }
    return content;
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

const STALE_AFTER_MS = 60_000;

/**
 * A crash between making the temporary file and renaming it leaves `<pid>.<hex>.tmp`, private but holding the key. Those
 * older than a minute are removed (a younger one may be another process writing right now).
 */
function removeStaleTemporaries(folder: string): void {
  try {
    for (const name of readdirSync(folder)) {
      if (name.endsWith(".tmp")) {
        const file = join(folder, name);
        if (Date.now() - statSync(file).mtimeMs > STALE_AFTER_MS) {
          unlinkSync(file);
        }
      }
    }
  } catch {
    // a file that went away, or a folder that cannot be listed: the write goes on, and fails there if it must
  }
}
