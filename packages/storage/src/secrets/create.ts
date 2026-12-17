import { join } from "node:path";
import { FlawDotError, type SecretStore } from "@flawdot/core-model";
import { assertApiKey } from "./api-key.js";
import { secretError } from "./errors.js";
import { LockBusyError, withFileLock, type FileLockOptions } from "./file-lock.js";
import { createFileSecretStore, type FileSecretStore } from "./file.js";
import {
  KEYRING_ACCOUNT,
  KEYRING_SERVICE,
  bounded,
  createKeyringSecretStore,
  limited,
  type KeyringEntry,
} from "./keyring.js";
import type { Restrict } from "./restrict.js";

export type SecretBackend = "keyring" | "file";

export interface SecretStoreOptions {
  /** The data folder (`~/.flawdot`): the fallback file is `<home>/secret`. */
  readonly home: string;
}

const PROBE_TIMEOUT_MS = 3000;
const OPERATION_TIMEOUT_MS = 15000;
const LOCK_TIMEOUT_MS = 5000;
// More than two calls of the keyring at their longest (a move is a write and a read back), as for the login key.
const LOCK_STALE_MS = 45_000;

/** What the tests can replace. `loadKeyring` is the only place that names `@napi-rs/keyring`. */
export interface SecretStoreInternals {
  readonly loadKeyring?: () => Promise<KeyringModule>;
  readonly service?: string;
  /** How long the keyring has to answer the first read. Default 3000. */
  readonly probeTimeoutMs?: number;
  /** How long each later call has to answer. Default 15000. */
  readonly operationTimeoutMs?: number;
  readonly restrict?: Restrict;
  /** How long to wait for another process that is changing the key. Default 5000. */
  readonly lockTimeoutMs?: number;
  /** A lock older than this is the lock of a process that is gone. Default 45000. */
  readonly staleLockMs?: number;
}

export interface KeyringModule {
  AsyncEntry: new (
    service: string,
    account: string,
    options?: { linux?: { store?: "secret-service" } } | null,
  ) => KeyringEntry;
}

/** Loaded here and nowhere else (`secrets.boundary.test.ts`). A platform with no native binary makes this import reject. */
export const loadNativeKeyring = (): Promise<KeyringModule> => import("@napi-rs/keyring");

/**
 * The key goes in the keyring of the system when there is one that answers, and in a file only the user can read when
 * there is not. The choice is made here, once, by reading the keyring (the read can hang on a system with no session
 * bus, or ask the user to unlock it: it has a timeout, and so has every later call). On Linux the entry is pinned to
 * the Secret Service, because the default falls back, with no word, to a keyring in the memory of the kernel that does
 * not survive a reboot. `backend` says where the key is, for the Settings page.
 *
 * The file is written only while the keyring cannot be used, so a key in it is newer than the one in the keyring: it
 * wins, and is moved into the keyring (written, read back, and only then removed).
 *
 * The web app and Claude Code are two processes, and both can start, move the key, set it or clear it at the same time.
 * Every change (the move, a set, a clear) is made under the lock file `<home>/secret.lock` (see `withFileLock`), so a move
 * never writes into the keyring a key that a set of another process has just replaced, and never removes a file that
 * another process has just written. Reads take no lock: the file is replaced in one rename.
 */
export async function createSecretStore(
  options: SecretStoreOptions,
  internals: SecretStoreInternals = {},
): Promise<{ store: SecretStore; backend: SecretBackend }> {
  const path = join(options.home, "secret");
  const file = createFileSecretStore(path, internals.restrict);
  const lock = {
    path: `${path}.lock`,
    timeoutMs: internals.lockTimeoutMs ?? LOCK_TIMEOUT_MS,
    staleMs: internals.staleLockMs ?? LOCK_STALE_MS,
  };
  const connection = await connect(internals);
  if (connection === null) {
    return { store: locked(file, lock), backend: "file" };
  }
  const entry = bounded(connection.entry, internals.operationTimeoutMs ?? OPERATION_TIMEOUT_MS);
  if (file.exists()) {
    await migrate(file, entry, connection.key, lock);
  }
  return {
    store: locked(fileFirst(createKeyringSecretStore(entry), file), lock),
    backend: "keyring",
  };
}

type SecretLock = FileLockOptions & { readonly path: string };

/** Runs `work` under the lock of the key. A lock that stays with another process, or cannot be made, is a fixed message. */
function underLock<T>(lock: SecretLock, work: () => Promise<T>): Promise<T> {
  return withFileLock(lock.path, lock, work).catch((error: unknown) => {
    if (error instanceof FlawDotError) {
      throw error;
    }
    throw secretError(
      error instanceof LockBusyError
        ? "The API key is being changed by another process"
        : "The lock of the API key could not be made",
    );
  });
}

/** The same store, with every change under the lock. A key that is refused is refused before the lock is asked. */
function locked(store: SecretStore, lock: SecretLock): SecretStore {
  return {
    getApiKey: () => store.getApiKey(),
    setApiKey: async (key) => {
      assertApiKey(key); // a rejected promise, as from any other store
      await underLock(lock, () => store.setApiKey(key));
    },
    clearApiKey: () => underLock(lock, () => store.clearApiKey()),
  };
}

/** The entry, and what it holds, if it can be made and answers a first read in time; otherwise `null`: use the file. */
async function connect(
  internals: SecretStoreInternals,
): Promise<{ entry: KeyringEntry; key: string | null } | null> {
  try {
    const { AsyncEntry } = await (internals.loadKeyring ?? loadNativeKeyring)();
    const entry = new AsyncEntry(internals.service ?? KEYRING_SERVICE, KEYRING_ACCOUNT, {
      linux: { store: "secret-service" }, // the constructor throws if there is none, so the file takes over
    });
    const key = await limited(
      (signal) => entry.getPassword(signal),
      internals.probeTimeoutMs ?? PROBE_TIMEOUT_MS,
    );
    return { entry, key };
  } catch {
    return null;
  }
}

/**
 * Best effort: anything that goes wrong leaves the file as it was, and `fileFirst` still finds the key in it. `current`
 * is what the keyring held at the first read: a keyring that gives back something other than what it was given is emptied,
 * so that what it holds cannot be taken for the key. Under the lock, the file is read again: a process that moved it or set
 * a new key meanwhile has removed it, and then there is nothing to move. A lock that stays with another process is that
 * process moving the same key: the file stays and wins until the next start.
 */
async function migrate(
  file: FileSecretStore,
  entry: KeyringEntry,
  current: string | null,
  lock: SecretLock,
): Promise<void> {
  try {
    await underLock(lock, async () => {
      const key = await file.getApiKey(); // null when a process moved it or set a key meanwhile
      if (key === null) {
        return;
      }
      if (key !== current) {
        await entry.setPassword(key);
        if ((await entry.getPassword()) !== key) {
          await entry.deletePassword().catch(() => undefined);
          return;
        }
      }
      await file.clearApiKey();
    });
  } catch {
    // not moved
  }
}

/**
 * The store of the keyring, and the file that a failed move may have left behind. A file that is there is the newest
 * key (see above), so it is read first, and a file that is not valid is ignored. A key that is set removes the file and
 * then goes to the keyring: if the file cannot be removed that is said, and nothing else changes. A key that is cleared
 * is cleared in both places, whatever happens to the first, so that it does not come back from the other.
 */
function fileFirst(keyring: SecretStore, file: FileSecretStore): SecretStore {
  return {
    getApiKey: async () => {
      const fromFile = file.exists() ? await file.getApiKey().catch(() => null) : null;
      return fromFile ?? keyring.getApiKey();
    },
    setApiKey: async (key) => {
      assertApiKey(key); // a key that is refused must not remove the file either
      // The file first: a file that stays would hide the new key, or, at the next start, replace it with the old one.
      // If it cannot be removed this stops here, and the keyring is not touched, so the two never disagree.
      await file.clearApiKey();
      await keyring.setApiKey(key);
    },
    clearApiKey: async () => {
      const results = await Promise.allSettled([keyring.clearApiKey(), file.clearApiKey()]);
      const failed = results.find((result) => result.status === "rejected");
      if (failed !== undefined) {
        throw failed.reason;
      }
    },
  };
}
