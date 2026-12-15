import { randomBytes } from "node:crypto";
import type { KeyVault } from "@flawdot/core-model";
import { LOGIN_KEY_BYTES } from "../session-crypto.js";

/** A key that lives as long as the object does: for tests, and for a store that is never reopened. */
export function createMemoryKeyVault(): KeyVault {
  let key: Uint8Array | null = null;
  return {
    get: () => Promise.resolve(key === null ? null : Uint8Array.from(key)),
    getOrCreate: () => {
      key ??= randomBytes(LOGIN_KEY_BYTES);
      return Promise.resolve(Uint8Array.from(key));
    },
    clear: () => {
      key = null;
      return Promise.resolve();
    },
  };
}
