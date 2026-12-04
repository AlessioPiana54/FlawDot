import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect } from "node:util";
import { afterEach } from "vitest";
import type { KeyringModule } from "../src/secrets/create.js";
import type { KeyringEntry } from "../src/secrets/keyring.js";
import type { Restrict } from "../src/secrets/restrict.js";

/** A value that is not shaped like an API key (the floor guard and gitleaks look for that shape). */
export const CANARY = "CANARY-CANARY-CANARY";

/** Does nothing: the tests of the stores run the same on every system, and the real `Restrict` has tests of its own. */
export const noRestrict: Restrict = { file: () => undefined, folder: () => undefined };

/** What the POSIX restrict does, without going through `createRestrict`. */
export const chmodRestrict: Restrict = {
  file: (path) => chmodSync(path, 0o600),
  folder: (path) => chmodSync(path, 0o700),
};

export function makeFolder(): string {
  return mkdtempSync(join(tmpdir(), "flawdot-secret-"));
}

export function removeFolder(folder: string): void {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

/** Folders that a test file makes, removed after each test. */
export function useFolders(): () => string {
  const folders: string[] = [];
  afterEach(() => {
    for (const folder of folders.splice(0)) {
      removeFolder(folder);
    }
  });
  return () => {
    const folder = makeFolder();
    folders.push(folder);
    return folder;
  };
}

/** Every way that an error can be shown: what must not leave must not be in any of them. */
export function shown(error: unknown): string {
  return [
    String(error),
    (error as Error).message,
    (error as Error).stack ?? "",
    JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
    inspect(error, { depth: 10, showHidden: true }),
  ].join("\n");
}

export interface FakeKeyring extends KeyringEntry {
  /** What is in the keyring now. */
  value: string | null;
  /** Each method, rejected with an error that holds the canary and a path, like a system error can. */
  failing: { get?: boolean; set?: boolean; delete?: boolean };
  /** Each method, never answering. */
  hanging: { get?: boolean; set?: boolean; delete?: boolean };
  /** `setPassword` stores something else (a keyring that corrupts what it is given). */
  corruptsOnSet: boolean;
  calls: string[];
  signals: (AbortSignal | undefined)[];
}

export function fakeKeyring(initial: string | null = null): FakeKeyring {
  const system = (): Error => new Error(`system said ${CANARY} at C:\\secret\\place`);
  const never = <T>(): Promise<T> => new Promise<T>(() => undefined);
  const entry: FakeKeyring = {
    value: initial,
    failing: {},
    hanging: {},
    corruptsOnSet: false,
    calls: [],
    signals: [],
    getPassword: (signal) => {
      entry.calls.push("get");
      entry.signals.push(signal);
      if (entry.hanging.get === true) {
        return never();
      }
      return entry.failing.get === true ? Promise.reject(system()) : Promise.resolve(entry.value);
    },
    setPassword: (password) => {
      entry.calls.push("set");
      if (entry.hanging.set === true) {
        return never();
      }
      if (entry.failing.set === true) {
        return Promise.reject(system());
      }
      entry.value = entry.corruptsOnSet ? `${password}-changed` : password;
      return Promise.resolve();
    },
    deletePassword: () => {
      entry.calls.push("delete");
      if (entry.hanging.delete === true) {
        return never();
      }
      if (entry.failing.delete === true) {
        return Promise.reject(system());
      }
      const had = entry.value !== null;
      entry.value = null;
      return Promise.resolve(had);
    },
  };
  return entry;
}

/** The module that `createSecretStore` loads, with `entry` as the only `AsyncEntry` it can make. */
export function keyringModule(
  entry: KeyringEntry,
  seen: { args?: unknown[] } = {},
): () => Promise<KeyringModule> {
  return () =>
    Promise.resolve({
      AsyncEntry: class {
        constructor(...args: unknown[]) {
          seen.args = args;
          return entry as unknown as object;
        }
      } as unknown as KeyringModule["AsyncEntry"],
    });
}
