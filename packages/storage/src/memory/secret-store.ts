import type { SecretStore } from "@flawdot/core-model";
import { assertApiKey } from "../secrets/api-key.js";

/**
 * The key lives in a variable of the closure, not in a property: the object has nothing that a log, a dump or
 * `JSON.stringify` could print. The messages of the errors say what is wrong with the key, and never repeat it.
 */
export function createInMemorySecretStore(): SecretStore {
  let apiKey: string | null = null;
  return {
    getApiKey: async () => apiKey,
    setApiKey: async (key) => {
      assertApiKey(key);
      apiKey = key;
    },
    clearApiKey: async () => {
      apiKey = null;
    },
  };
}
