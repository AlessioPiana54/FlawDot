import type { SecretStore } from "@flawdot/core-model";
import { assertApiKey } from "./api-key.js";
import { guarded } from "./errors.js";

export const KEYRING_SERVICE = "flawdot";
export const KEYRING_ACCOUNT = "anthropic-api-key";

/** What is used of the `AsyncEntry` of `@napi-rs/keyring`, so that a test can give a fake one. */
export interface KeyringEntry {
  getPassword(signal?: AbortSignal): Promise<string | null>;
  setPassword(password: string, signal?: AbortSignal): Promise<void>;
  deletePassword(signal?: AbortSignal): Promise<boolean>;
}

/**
 * Runs `work` for at most `milliseconds`. A keyring can hang (no session bus on Linux, a locked keychain that waits for
 * a password), and a request must not hang with it. On expiry the call is told to stop and this rejects; the native call
 * may go on, but its answer is no longer waited for. `race` keeps listening to it, so a late failure is not an unhandled
 * rejection.
 */
export async function limited<T>(
  work: (signal: AbortSignal) => Promise<T>,
  milliseconds: number,
): Promise<T> {
  const abort = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      abort.abort();
      reject(new Error("the keyring did not answer in time"));
    }, milliseconds);
    timer.unref();
  });
  try {
    return await Promise.race([work(abort.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** The same entry, with each call limited in time. */
export function bounded(entry: KeyringEntry, milliseconds: number): KeyringEntry {
  return {
    getPassword: () => limited((signal) => entry.getPassword(signal), milliseconds),
    setPassword: (password) =>
      limited((signal) => entry.setPassword(password, signal), milliseconds),
    deletePassword: () => limited((signal) => entry.deletePassword(signal), milliseconds),
  };
}

/**
 * The key in the keyring of the system (Credential Manager, Keychain, Secret Service). A missing entry is `null`,
 * not an error. What the system says when it fails is not forwarded (it can hold the key or a path): it is one of the
 * fixed messages. There is no fallback to the file here: a failure after the start is reported, never turned into a key
 * written in the clear.
 */
export function createKeyringSecretStore(entry: KeyringEntry): SecretStore {
  return {
    getApiKey: () =>
      guarded("The API key could not be read from the system keyring", () => entry.getPassword()),
    setApiKey: async (key) => {
      assertApiKey(key);
      await guarded("The API key could not be saved in the system keyring", () =>
        entry.setPassword(key),
      );
    },
    clearApiKey: async () => {
      await guarded("The API key could not be removed from the system keyring", () =>
        entry.deletePassword(),
      );
    },
  };
}
