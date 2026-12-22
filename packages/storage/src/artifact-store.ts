import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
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
  type SessionState,
} from "@flawdot/core-model";
import { ownerOfLogin, sharedLegacyId } from "./project-id.js";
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

/**
 * Windows and macOS keep "Report.pdf" and "report.pdf" as one file, so the second would overwrite the first there and not
 * on Linux. A name that differs from another of the same folder only in letter case is refused everywhere, the same way:
 * the other is a file of the folder, or a path that this store handed out and that is not written yet. A name that is
 * exactly the same is the same file, and is handed out again.
 */
function checkCase(
  folder: string,
  file: string,
  handedOut: Map<string, Map<string, string>>,
): void {
  const folded = file.toLowerCase();
  const names = handedOut.get(folder) ?? new Map<string, string>();
  const other =
    names.get(folded) ?? readdirSync(folder).find((name) => name.toLowerCase() === folded);
  if (other !== undefined && other !== file) {
    throw new FlawDotError(
      "INVALID_INPUT",
      "A file name may not differ only in letter case from another file of the same run",
    );
  }
  names.set(folded, file);
  handedOut.set(folder, names);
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
 * can hold nothing that moves a path out of the root, nor be another file of its folder written in other letter case.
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
  const handedOut = new Map<string, Map<string, string>>();
  const sessionFolder = (projectId: ProjectId): string => {
    const id = parseOrThrow(projectIdSchema, projectId, { what: "project id" });
    // Windows drops a dot at the end of a folder name, so "example." and "example" would be one folder.
    if (id.endsWith(".")) {
      throw new FlawDotError("INVALID_INPUT", "A project id may not end with a dot");
    }
    // The prefix keeps a site such as "con", "nul" or "aux.com", which Windows reads as a device, from being one.
    return join(base, "sessions", `project-${id}`);
  };

  /**
   * Up to the Task 24a, port 3000 of localhost and a host called "localhost-3000" had one id and one folder,
   * `project-localhost-3000` (see `sharedLegacyId`). Before either of the two saves, reads or clears its login, the login in
   * that folder is given to the one it belongs to, read from its origins and cookies (`ownerOfLogin`), never guessed: a login
   * of the port is sealed again for "localhost~3000" and written in its folder (or dropped, if the port has a login of its
   * own already: that one is newer), and the old file is removed; any other login stays where it is, for the host. Under
   * the lock of the old folder, so a save of the host cannot fall between the read and the removal. Best effort: a key store
   * that does not answer, or a disk that fails, leaves the file where it is, and `loadSession` still never gives a login of
   * the port to the host.
   */
  async function settleShared(projectId: ProjectId): Promise<void> {
    const shared = sharedLegacyId(projectId);
    if (shared === null) {
      return;
    }
    const legacyPath = join(base, "sessions", `project-${shared.legacy}`, SESSION_FILE);
    if (!existsSync(legacyPath)) {
      return;
    }
    try {
      await withFileLock(lockFor(legacyPath), lock, async () => {
        const text = readPrivateFile(legacyPath, SESSION_FILE_MAX_BYTES);
        const plain = text === null ? null : await plainOf(text, shared.legacy);
        if (plain === null || ownerOfLogin(parseSessionText(plain), shared) !== "port") {
          return;
        }
        const target = self.sessionPath(shared.withPort);
        const key = await options.keys.getOrCreate();
        // Under the lock of the port too: a save of the port in another process is newer, and is never replaced.
        await withFileLock(lockFor(target), lock, () => {
          if (!existsSync(target)) {
            writePrivateFileAtomic(target, sealSession(key, shared.withPort, plain), fileRestrict);
          }
          return Promise.resolve();
        });
        rmSync(legacyPath, { force: true });
      });
    } catch {
      // left where it is: tried again at the next call, and never read by the host (see loadSession)
    }
  }

  /** The text of a login, sealed for `projectId` or in the clear; `null` when there is no key or it does not open. */
  async function plainOf(text: string, projectId: string): Promise<string | null> {
    if (!isSealedSession(text)) {
      return text;
    }
    const key = await options.keys.get();
    return key === null ? null : openSession(key, projectId, text);
  }

  const self: ArtifactStore = {
    pathFor(runId, kind, name) {
      const run = parseOrThrow(runIdSchema, runId, { what: "run id" });
      checkName(kind, name);
      const folder = join(base, "runs", run, ...(kind === "export" ? ["exports"] : []));
      mkdirSync(folder, { recursive: true });
      const file = kind === "export" ? name : `${name}${EXTENSION[kind]}`;
      checkCase(folder, file, handedOut);
      return join(folder, file);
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
      await settleShared(projectId);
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
      await settleShared(projectId);
      await writeSealed(self.sessionPath(projectId), projectId, text);
    },
    loadSession: async (projectId) => {
      await settleShared(projectId);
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
        const state = ownLogin(projectId, parseSessionText(text));
        await sealAgain(path, projectId, text, text);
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
      return ownLogin(projectId, parseSessionText(plain));
    },
  };

  /**
   * The folder of a host called "localhost-3000" was also the folder of port 3000 of localhost (see `settleShared`). A login
   * of the port that could not be moved out of it is not the host's: it says "log in again" (a save of the host replaces it),
   * and so does a login that names both. Any other project, and a login that names neither (nothing in it to give away),
   * is read as it is.
   */
  function ownLogin(projectId: ProjectId, state: SessionState): SessionState {
    const shared = sharedLegacyId(projectId);
    if (shared !== null && shared.legacy === projectId) {
      const owner = ownerOfLogin(state, shared);
      if (owner === "port" || owner === "both") {
        throw unreadableLogin();
      }
    }
    return state;
  }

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
   * Best effort, after a login in the clear (or sealed for the old id of the project) was read: `plain` is written again,
   * sealed for `projectId`, unless the file is no longer `readText`, what was read (another process saved a login in the
   * meantime, and that one is not ours to replace). A failure is not the reader's: the login was read, and it is tried
   * again the next time.
   */
  async function sealAgain(
    path: string,
    projectId: ProjectId,
    readText: string,
    plain: string,
  ): Promise<void> {
    try {
      const key = await options.keys.getOrCreate();
      await withFileLock(lockFor(path), lock, () => {
        if (readPrivateFile(path, SESSION_FILE_MAX_BYTES) === readText) {
          writePrivateFileAtomic(path, sealSession(key, projectId, plain), fileRestrict);
        }
        return Promise.resolve();
      });
    } catch {
      // not sealed now: the key store, the lock or the disk did not answer, and the next read tries again
    }
  }
  return self;
}
