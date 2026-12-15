import { mkdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  FlawDotError,
  SESSION_LIMITS,
  parseOrThrow,
  parseSessionText,
  projectIdSchema,
  runIdSchema,
  sessionStateSchema,
  type ArtifactStore,
  type KeyVault,
  type ProjectId,
} from "@flawdot/core-model";
import { withFileLock } from "./secrets/file-lock.js";
import { readPrivateFile, writePrivateFileAtomic } from "./secrets/private-file.js";
import { platformRestrict, type Restrict } from "./secrets/restrict.js";
import {
  SESSION_FILE_MAX_BYTES,
  isSealedSession,
  openSession,
  sealSession,
} from "./session-crypto.js";

type Kind = Parameters<ArtifactStore["pathFor"]>[1];

const EXTENSION: Readonly<Record<Exclude<Kind, "export">, string>> = {
  screenshot: ".png",
  marked: ".marked.png",
  annotated: ".annotated.png",
  tile: ".tile.png",
};

const NAME_MAX = 150;
const SESSION_FILE = "storage-state.json";
// Letters, digits, "_", "-", "@" and dots in the middle: the names that capture makes ("a1b2c3d4e5f6__mobile@1.5x",
// "...__t3") and an export ("report.pdf"). No separator, no ":" (a stream on Windows), no space, no non-ASCII letter.
const SAFE_NAME = /^[A-Za-z0-9@_-][A-Za-z0-9._@-]*$/;
// A name that Windows reads as a device, with or without an extension ("nul", "CON.txt"): the CI runs on Windows.
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
const EXPORT_EXTENSION = /\.[A-Za-z0-9]{1,8}$/;
// The extension of a kind is added to the name, so a screenshot called "page.marked" would be the file of the marked
// screenshot of "page" ("page.marked.png"). A name that ends like the extension of another kind is refused.
const KIND_SUFFIX = /\.(marked|annotated|tile)$/i;

/** The message names the rule and never the name that was received. */
function checkName(kind: Kind, name: string): void {
  const allowed =
    name.length <= NAME_MAX &&
    SAFE_NAME.test(name) &&
    !name.includes("..") &&
    !name.endsWith(".") &&
    !WINDOWS_DEVICE.test(name) &&
    (kind === "export" ? EXPORT_EXTENSION.test(name) : !KIND_SUFFIX.test(name));
  if (!allowed) {
    throw new FlawDotError(
      "INVALID_INPUT",
      `A file name may have letters, digits, "_", "-", "@" and dots in the middle, up to ${String(NAME_MAX)} characters${kind === "export" ? ", and an export needs an extension" : ", and may not end with .marked, .annotated or .tile"}`,
    );
  }
}

export interface ArtifactStoreOptions {
  /**
   * The key that seals the saved logins. It is required: a store that could be built without one would write logins in the
   * clear, and a store with a key that is thrown away at the end would lose them, and neither is a thing to do by omission.
   * It is asked only when there is a login to save or to read.
   */
  readonly keys: KeyVault;
  /** Makes the folder of a login session private where the system has no modes. Default: `icacls` on Windows, nothing elsewhere. */
  readonly restrict?: Restrict | undefined;
  /** Only tests change these: how long a save waits for another process that is writing the same login, and when its lock is old. */
  readonly lock?: { readonly timeoutMs: number; readonly staleMs: number } | undefined;
}

const SESSION_LOCK = { timeoutMs: 5000, staleMs: 45_000 } as const;
const SESSION_LOCK_FILE = ".lock";
const lockFor = (path: string): string => join(dirname(path), SESSION_LOCK_FILE);
const unreadableLogin = (): FlawDotError =>
  new FlawDotError("INVALID_INPUT", "The saved login of this site cannot be read: log in again.");

/**
 * Hands out paths under `root`, on the disk: `<root>/runs/<runId>/<name><extension>` (an export goes to
 * `<root>/runs/<runId>/exports/<name>` and its name carries the extension, because only the exporter knows the
 * format) and `<root>/sessions/project-<projectId>/storage-state.json`. The folder of a path is made when the
 * path is handed out, so whoever writes the file does not have to. The ids and the name are checked, and a name
 * can hold nothing that moves a path out of the root.
 */
export function createDirectoryArtifactStore(
  root: string,
  options: ArtifactStoreOptions,
): ArtifactStore {
  const base = resolve(root);
  const restrict =
    options.restrict ?? (process.platform === "win32" ? platformRestrict : undefined);
  const fileRestrict = restrict ?? platformRestrict; // on POSIX the file is 0600 whatever the options: a login is as private as the key
  const lock = options.lock ?? SESSION_LOCK;
  const restricted = new Set<string>();
  const sessionFolder = (projectId: ProjectId): string => {
    const id = parseOrThrow(projectIdSchema, projectId, { what: "project id" });
    // Windows drops a dot at the end of a folder name, so "example." and "example" would be one folder.
    if (id.endsWith(".")) {
      throw new FlawDotError("INVALID_INPUT", "A project id may not end with a dot");
    }
    // The prefix keeps a site such as "con", "nul" or "aux.com", which Windows reads as a device, from being one.
    return join(base, "sessions", `project-${id}`);
  };

  const self: ArtifactStore = {
    pathFor(runId, kind, name) {
      const run = parseOrThrow(runIdSchema, runId, { what: "run id" });
      checkName(kind, name);
      const folder = join(base, "runs", run, ...(kind === "export" ? ["exports"] : []));
      mkdirSync(folder, { recursive: true });
      return join(folder, kind === "export" ? name : `${name}${EXTENSION[kind]}`);
    },
    sessionPath(projectId) {
      const folder = sessionFolder(projectId);
      mkdirSync(folder, { recursive: true, mode: 0o700 }); // the session holds cookies: the owner only (POSIX)
      // Windows has no modes, and a file takes the access list of its folder, so the folder is restricted and the file that
      // is written in it later is private from its first byte. Once per folder (it also covers a folder that an earlier
      // version made), and if it cannot be done the path is not handed out.
      if (restrict !== undefined && !restricted.has(folder)) {
        try {
          restrict.folder(folder);
        } catch {
          throw new FlawDotError("INTERNAL", "The session folder could not be made private");
        }
        restricted.add(folder);
      }
      return join(folder, SESSION_FILE);
    },
    clearSession: async (projectId) => {
      await rm(join(sessionFolder(projectId), SESSION_FILE), { force: true });
    },
    saveSession: async (projectId, state) => {
      // The messages are fixed: the one of a schema repeats the names of what it read, and this is a login.
      const checked = sessionStateSchema.safeParse(state);
      if (!checked.success) {
        throw new FlawDotError("INVALID_INPUT", "The login to save is not valid.");
      }
      const text = JSON.stringify(checked.data);
      if (text.length > SESSION_LIMITS.totalChars) {
        throw new FlawDotError("INVALID_INPUT", "The login to save is too big.");
      }
      await writeSealed(self.sessionPath(projectId), projectId, text);
    },
    loadSession: async (projectId) => {
      const path = self.sessionPath(projectId);
      let text: string | null;
      try {
        text = readPrivateFile(path, SESSION_FILE_MAX_BYTES);
      } catch (error) {
        // A file longer than any login is not one (and is not read into memory): the same answer as for any file that is not.
        throw error instanceof RangeError
          ? unreadableLogin()
          : new FlawDotError("INTERNAL", "The saved login could not be read.");
      }
      // No file, no key: a site that was never logged in to never asks the key store (a locked keychain would ask the user).
      if (text === null) {
        return null;
      }
      if (!isSealedSession(text)) {
        // A login that an earlier version saved in the clear, or a file that is not a login (that says so, as before).
        const state = parseSessionText(text);
        await sealAgain(path, projectId, text);
        return state;
      }
      let key: Uint8Array | null;
      try {
        key = await options.keys.get();
      } catch {
        throw new FlawDotError("INTERNAL", "The saved login could not be read.");
      }
      // No key, a wrong key, another project's file, a changed byte: all one answer, and the same as for a file that is
      // not a login. Only a key store that does not answer is not "log in again".
      const plain = key === null ? null : openSession(key, projectId, text);
      if (plain === null) {
        throw unreadableLogin();
      }
      return parseSessionText(plain);
    },
  };

  /**
   * Seals `text` and writes it, under a lock on the folder of the login: the rewrite of a login that was read in the clear
   * (`sealAgain`) takes the same lock, so a save of another process can never fall between its check and its write. Any
   * failure is the one fixed message: the key store, the lock and the disk say nothing else.
   */
  async function writeSealed(path: string, projectId: ProjectId, text: string): Promise<void> {
    try {
      const key = await options.keys.getOrCreate();
      await withFileLock(lockFor(path), lock, () => {
        writePrivateFileAtomic(path, sealSession(key, projectId, text), fileRestrict);
        return Promise.resolve();
      });
    } catch {
      throw new FlawDotError("INTERNAL", "The login could not be saved.");
    }
  }

  /**
   * Best effort, after a login in the clear was read: it is written again sealed, unless the file is no longer what was
   * read (another process saved a login in the meantime, and that one is not ours to replace). A failure is not the
   * reader's: the login was read, and it is tried again the next time.
   */
  async function sealAgain(path: string, projectId: ProjectId, readText: string): Promise<void> {
    try {
      const key = await options.keys.getOrCreate();
      await withFileLock(lockFor(path), lock, () => {
        if (readPrivateFile(path, SESSION_FILE_MAX_BYTES) === readText) {
          writePrivateFileAtomic(path, sealSession(key, projectId, readText), fileRestrict);
        }
        return Promise.resolve();
      });
    } catch {
      // not sealed now: the key store, the lock or the disk did not answer, and the next read tries again
    }
  }
  return self;
}
