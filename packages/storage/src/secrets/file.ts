import { existsSync, rmSync } from "node:fs";
import type { SecretStore } from "@flawdot/core-model";
import { assertApiKey } from "./api-key.js";
import { guarded, secretError } from "./errors.js";
import { readPrivateFile, writePrivateFileAtomic } from "./private-file.js";
import { platformRestrict, type Restrict } from "./restrict.js";

export interface FileSecretStore extends SecretStore {
  /** Whether the file is there, without reading it. */
  exists(): boolean;
}

/**
 * The key in a file that only the user can read (the fallback when the system has no keyring). The content is JSON so
 * that the key comes back exactly as it was given: a null character, a line break or a space at the end do not survive a
 * format of lines. A file that is not what this wrote is `INTERNAL`, never repeated; setting a key writes it again.
 */
export function createFileSecretStore(
  path: string,
  restrict: Restrict = platformRestrict,
): FileSecretStore {
  return {
    exists: () => existsSync(path),
    getApiKey: () =>
      guarded("The key file could not be read", () => {
        const raw = readPrivateFile(path);
        return raw === null ? null : decode(raw);
      }),
    setApiKey: async (key) => {
      assertApiKey(key);
      await guarded("The key file could not be written", () =>
        writePrivateFileAtomic(path, JSON.stringify({ v: 1, key }), restrict),
      );
    },
    clearApiKey: () =>
      guarded("The key file could not be removed", () => rmSync(path, { force: true })),
  };
}

function decode(raw: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw secretError("The key file is not valid");
  }
  const { v, key } = (parsed ?? {}) as { v?: unknown; key?: unknown };
  if (v !== 1 || typeof key !== "string" || key === "") {
    throw secretError("The key file is not valid");
  }
  return key;
}
