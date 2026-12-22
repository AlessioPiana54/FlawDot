import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { SecretStore } from "@flawdot/core-model";
import { afterAll, describe, expect, it } from "vitest";
import { runSecretStoreContract } from "@flawdot/test-support";
import { createSecretStore } from "../src/secrets/create.js";
import { createKeyVault } from "../src/secrets/key-vault.js";
import { CANARY, makeFolder, noRestrict, removeFolder } from "./secrets.support.js";

// The real keyring of the system, with a service name that no one else uses, always cleaned. It runs where the keyring
// answers: Windows always (Credential Manager is part of the system, so a failure there is a failure of the code), macOS
// when its keychain is open (a locked one can ask for a password, and the probe has a timeout), and not on a Linux
// runner, which has no Secret Service (the file is chosen there, and the other tests prove that).

const service = randomUUID();
const stores: SecretStore[] = [];
const folders: string[] = [];

async function makeStore() {
  const home = makeFolder();
  folders.push(home);
  const made = await createSecretStore(
    { home },
    { service: `flawdot-test-${randomUUID()}`, probeTimeoutMs: 8000, restrict: noRestrict },
  );
  if (made.backend === "keyring") {
    stores.push(made.store);
  }
  return made;
}

/** A whole round trip (the first read can work where a write asks for a password), under a time limit. */
async function keyringWorks(): Promise<boolean> {
  try {
    const { store, backend } = await makeStore();
    if (backend !== "keyring") {
      return false;
    }
    const work = (async () => {
      await store.setApiKey(CANARY);
      const back = await store.getApiKey();
      await store.clearApiKey();
      return back === CANARY;
    })();
    const limit = new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), 10000).unref(),
    );
    return await Promise.race([work, limit]);
  } catch {
    return false;
  }
}

const works = await keyringWorks();

afterAll(async () => {
  // a service of this file that still holds a key (a test that failed halfway) is cleared through the same code
  for (const store of stores) {
    await store.clearApiKey().catch(() => undefined);
  }
  for (const folder of folders) {
    removeFolder(folder);
  }
});

describe("the keyring of the system", () => {
  it.runIf(process.platform === "win32")(
    "is Credential Manager, and it answers, on Windows",
    () => {
      expect(works).toBe(true);
    },
  );
});

if (!works) {
  console.warn("secrets.real: no system keyring answered here; the real round trips are skipped");
}

// The whole contract (a null character, a line break, emoji, 1024 characters) was checked against Credential Manager. The
// keychain of another system may refuse or cut some of those, which is the keychain and not the code: there, a plain round trip.
describe.runIf(works && process.platform === "win32")(
  "Credential Manager, the whole contract",
  () => {
    runSecretStoreContract(async () => {
      const { store, backend } = await makeStore();
      if (backend !== "keyring") {
        throw new Error("the keyring answered a moment ago and does not now");
      }
      return { subject: store, dispose: () => store.clearApiKey() };
    });

    it("keeps a key of 1024 characters that take three bytes each (the Windows limit is in bytes)", async () => {
      const { store } = await makeStore();
      const key = "\u6f22".repeat(1024);

      await store.setApiKey(key);

      expect(await store.getApiKey()).toBe(key);
      await store.clearApiKey();
    });
  },
);

describe.skipIf(!works)("the keyring of the system, where one answers", () => {
  it("keeps a key and gives it back, and forgets it when it is cleared", async () => {
    const { store, backend } = await makeStore();
    expect(backend).toBe("keyring");

    await store.setApiKey(CANARY);
    expect(await store.getApiKey()).toBe(CANARY);
    await store.clearApiKey();

    expect(await store.getApiKey()).toBeNull();
  });
});

// The key that seals the saved logins, in the same real keyring, under a service name of its own.
describe.skipIf(!works)("the key of the saved logins, in the keyring of the system", () => {
  it("is made once, found again by a new vault, and forgotten when it is cleared", async () => {
    const home = makeFolder();
    folders.push(home);
    const make = () =>
      createKeyVault(
        { home },
        { service: `flawdot-test-${service}`, probeTimeoutMs: 8000, restrict: noRestrict },
      );
    const vault = make();
    try {
      expect(await vault.get()).toBeNull();
      const key = await vault.getOrCreate();
      expect(key).toHaveLength(32);
      expect(await make().get()).toEqual(key);
      expect(existsSync(join(home, "session-key"))).toBe(false); // it is in the keyring, not in a file

      await vault.clear();
      expect(await make().get()).toBeNull();
    } finally {
      await vault.clear().catch(() => undefined);
    }
  });
});
