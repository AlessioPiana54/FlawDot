import { randomBytes } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { FlawDotError, type KeyVault } from "@flawdot/core-model";
import { loadNativeKeyring, type SecretStoreInternals } from "./create.js";
import { guarded, secretError } from "./errors.js";
import { LockBusyError, withFileLock } from "./file-lock.js";
import { KEYRING_SERVICE, bounded, limited, type KeyringEntry } from "./keyring.js";
import { readPrivateFile, writePrivateFileAtomic } from "./private-file.js";
import { platformRestrict } from "./restrict.js";
import { LOGIN_KEY_BYTES } from "../session-crypto.js";

const ACCOUNT = "session-key";
const FILE_NAME = "session-key";
const KEY_FILE_MAX_BYTES = 1024;
const PROBE_TIMEOUT_MS = 3000;
const OPERATION_TIMEOUT_MS = 15000;
const LOCK_TIMEOUT_MS = 5000;
// More than two calls of the keyring at their longest (making a key is a write and a read back), so that a keyring that is
// slow does not make a lock that is held look like the lock of a process that is gone.
const LOCK_STALE_MS = 45_000;

const READ_FAILED = "The login key could not be read";
const SAVE_FAILED = "The login key could not be saved";
const REMOVE_FAILED = "The login key could not be removed";

export interface KeyVaultOptions {
  /** The data folder (`~/.flawdot`): the fallback file is `<home>/session-key`, and the lock beside it. */
  readonly home: string;
}

/** What the tests can replace, as for the API key, and how long a process waits for the one that is making the key. */
export interface KeyVaultInternals extends SecretStoreInternals {
  /** How long to wait for another process that is making the key. Default 5000. */
  readonly lockTimeoutMs?: number;
  /** A lock older than this is the lock of a process that is gone. Default 45000. */
  readonly staleLockMs?: number;
}

/** The text of a key as it is kept, or `null` when it is not exactly 32 bytes in base64 (it is not a key then). */
function parseKey(text: string | null): Uint8Array | null {
  if (text === null) {
    return null;
  }
  const key = Buffer.from(text, "base64");
  return key.length === LOGIN_KEY_BYTES && key.toString("base64") === text
    ? new Uint8Array(key)
    : null;
}

/**
 * The key that seals the saved logins: 32 random bytes, made the first time a login is saved, kept in an entry of the
 * keyring of its own (beside the one of the API key) or, when there is no keyring, in `<home>/session-key`. The choice,
 * the timeouts and the rule that a failure of a keyring that answered is never turned into a key in a file are those of
 * `createSecretStore`; a key in the file was written while the keyring was away, so it wins.
 *
 * It is lazy: the keyring is not asked until the first call, so a start that never saves or reads a login never wakes a
 * locked keychain.
 *
 * Two processes (the web app and Claude Code) can save their first login together, and the keyring has no "set if
 * absent". So the key is made under a lock file in the home folder (see `withFileLock`): whoever gets the lock makes the
 * key and the other reads it, and the key is read back after it is written (a keyring that gives back another key is an
 * error, not a key).
 *
 * Every error is one of the fixed messages: what the keyring or the disk says can hold the key or a path.
 */
export function createKeyVault(
  options: KeyVaultOptions,
  internals: KeyVaultInternals = {},
): KeyVault {
  const filePath = join(options.home, FILE_NAME);
  const lockPath = `${filePath}.lock`;
  const restrict = internals.restrict ?? platformRestrict;
  const operationTimeoutMs = internals.operationTimeoutMs ?? OPERATION_TIMEOUT_MS;
  const lockTimeoutMs = internals.lockTimeoutMs ?? LOCK_TIMEOUT_MS;
  const staleLockMs = internals.staleLockMs ?? LOCK_STALE_MS;
  let opening: Promise<KeyringEntry | null> | undefined;

  /** The entry, bounded in time, if the keyring exists and answers a first read; otherwise `null`: use the file. */
  const connect = async (): Promise<KeyringEntry | null> => {
    try {
      const { AsyncEntry } = await (internals.loadKeyring ?? loadNativeKeyring)();
      const entry = new AsyncEntry(internals.service ?? KEYRING_SERVICE, ACCOUNT, {
        linux: { store: "secret-service" }, // the constructor throws if there is none, so the file takes over
      });
      await limited(
        (signal) => entry.getPassword(signal),
        internals.probeTimeoutMs ?? PROBE_TIMEOUT_MS,
      );
      const answering = bounded(entry, operationTimeoutMs);
      await moveToKeyring(answering);
      return answering;
    } catch {
      return null;
    }
  };
  const keyring = (): Promise<KeyringEntry | null> => (opening ??= connect());

  // A file that is not a key (damaged, cut, of another program) counts as none, and a new key replaces it: the key it held is
  // lost either way, and the logins that were sealed with it are then asked for again. A file much larger than a key is that too.
  const readFile = (): Promise<Uint8Array | null> =>
    guarded(READ_FAILED, () => {
      let raw: string | null;
      try {
        raw = readPrivateFile(filePath, KEY_FILE_MAX_BYTES);
      } catch (error) {
        if (error instanceof RangeError) {
          return null;
        }
        throw error;
      }
      if (raw === null) {
        return null;
      }
      try {
        const { v, key } = JSON.parse(raw) as { v?: unknown; key?: unknown };
        return v === 1 && typeof key === "string" ? parseKey(key) : null;
      } catch {
        return null;
      }
    });

  const get = async (): Promise<Uint8Array | null> => {
    const entry = await keyring();
    const fromFile = await readFile();
    if (fromFile !== null || entry === null) {
      return fromFile;
    }
    return parseKey(await guarded(READ_FAILED, () => entry.getPassword()));
  };

  const put = async (key: Uint8Array): Promise<void> => {
    const text = Buffer.from(key).toString("base64");
    const entry = await keyring();
    if (entry !== null) {
      await guarded(SAVE_FAILED, () => entry.setPassword(text));
      return;
    }
    // We hold the lock and `get` found no key, so a file that is there is not a key (damaged, cut, too large): it goes, and
    // the key that replaces it is published exclusively. If another process made a good file first, its key stands and is
    // the one that `create` finds and gives.
    await guarded(SAVE_FAILED, async () => {
      if (existsSync(filePath) && (await readFile()) === null) {
        rmSync(filePath, { force: true });
      }
      try {
        writePrivateFileAtomic(filePath, JSON.stringify({ v: 1, key: text }), restrict, {
          exclusive: true,
        });
      } catch (error) {
        if ((error as { code?: unknown }).code !== "EEXIST") {
          throw error;
        }
      }
    });
  };

  const create = async (): Promise<Uint8Array> => {
    const key = new Uint8Array(randomBytes(LOGIN_KEY_BYTES));
    await put(key);
    const stored = await get();
    // In the file, a key that is not ours is the one of the process that made the file first: that one is the key. In the
    // keyring, a key that comes back different (it changes what it keeps) is not one to seal logins with.
    if (
      stored === null ||
      ((await keyring()) !== null && !Buffer.from(stored).equals(Buffer.from(key)))
    ) {
      throw secretError(SAVE_FAILED);
    }
    return stored;
  };

  /** Makes the key under the lock, so that two processes that start together get one key. */
  const underLock = <T>(work: () => Promise<T>): Promise<T> =>
    withFileLock(lockPath, { timeoutMs: lockTimeoutMs, staleMs: staleLockMs }, work).catch(
      (error: unknown) => {
        if (error instanceof FlawDotError) {
          throw error;
        }
        throw secretError(
          error instanceof LockBusyError
            ? "The login key is being made by another process"
            : SAVE_FAILED,
        );
      },
    );

  /**
   * A key that was made in the file while the keyring did not answer is the newest, and is moved into the keyring now that
   * it does: written, read back, and only then is the file removed. Once per vault, at the first use, under the lock (so not
   * from inside it). Best effort: whatever goes wrong leaves the file as it was, and it still wins.
   */
  async function moveToKeyring(entry: KeyringEntry): Promise<void> {
    try {
      if (!existsSync(filePath)) {
        return;
      }
      await underLock(async () => {
        const key = await readFile();
        if (key === null) {
          return;
        }
        const text = Buffer.from(key).toString("base64");
        const held = parseKey(await entry.getPassword());
        if (held === null || !Buffer.from(held).equals(Buffer.from(key))) {
          await entry.setPassword(text);
          const back = parseKey(await entry.getPassword());
          if (back === null || !Buffer.from(back).equals(Buffer.from(key))) {
            // a keyring that gives back something else is emptied, so that what it holds cannot be taken for the key
            await entry.deletePassword().catch(() => undefined);
            return;
          }
        }
        rmSync(filePath, { force: true });
      });
    } catch {
      // not moved: the file stays, and is the key
    }
  }

  return {
    get,
    getOrCreate: async () => {
      const existing = await get();
      if (existing !== null) {
        return existing;
      }
      return underLock(async () => (await get()) ?? (await create()));
    },
    clear: async () => {
      const entry = await keyring();
      const results = await Promise.allSettled([
        guarded(REMOVE_FAILED, () => rmSync(filePath, { force: true })),
        entry === null ? Promise.resolve() : guarded(REMOVE_FAILED, () => entry.deletePassword()),
      ]);
      const failed = results.find((result) => result.status === "rejected");
      if (failed !== undefined) {
        throw failed.reason;
      }
    },
  };
}
