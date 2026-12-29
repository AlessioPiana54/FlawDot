import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { rejectionOf } from "@flawdot/test-support";
import { createSecretStore, type SecretStoreInternals } from "../src/secrets/create.js";
import { createFileSecretStore } from "../src/secrets/file.js";
import {
  CANARY,
  fakeKeyring,
  keyringModule,
  noRestrict,
  shown,
  useFolders,
  type FakeKeyring,
} from "./secrets.support.js";

// Real folders and files: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const newFolder = useFolders();

interface Setup {
  /** A key that an earlier run left in the file, because the keyring was not there then. */
  readonly fileKey?: string;
  readonly internals?: SecretStoreInternals;
}

/** `createSecretStore` over a fake keyring (`null`: a system with none), a folder of its own, and a file key if asked. */
async function choose(keyring: FakeKeyring | null, setup: Setup = {}) {
  const home = newFolder();
  const file = join(home, "secret");
  if (setup.fileKey !== undefined) {
    await createFileSecretStore(file, noRestrict).setApiKey(setup.fileKey);
  }
  const seen: { args?: unknown[] } = {};
  const result = await createSecretStore(
    { home },
    {
      loadKeyring:
        keyring === null
          ? () => Promise.reject(new Error("nothing"))
          : keyringModule(keyring, seen),
      restrict: noRestrict,
      probeTimeoutMs: 200,
      operationTimeoutMs: 200,
      ...setup.internals,
    },
  );
  return { ...result, home, seen, file };
}

describe("which backend is chosen", () => {
  it("is the keyring when it answers, for the service of FlawDot (or the one asked for), pinned to the Secret Service", async () => {
    const { backend, seen } = await choose(fakeKeyring());
    expect(backend).toBe("keyring");
    expect(seen.args).toEqual([
      "flawdot",
      "anthropic-api-key",
      { linux: { store: "secret-service" } },
    ]);

    const other = await choose(fakeKeyring(), { internals: { service: "flawdot-test-1" } });
    expect(other.seen.args?.[0]).toBe("flawdot-test-1");
  });

  it("is the file when the keyring cannot be loaded (no binary for this system)", async () => {
    expect((await choose(null)).backend).toBe("file");
  });

  it("is the file when the entry cannot be made (no Secret Service on Linux)", async () => {
    const throwing = () =>
      Promise.resolve({
        AsyncEntry: class {
          constructor() {
            throw new Error("no Secret Service");
          }
        } as never,
      });

    expect((await choose(fakeKeyring(), { internals: { loadKeyring: throwing } })).backend).toBe(
      "file",
    );
  });

  it("is the file when the first read fails", async () => {
    const keyring = fakeKeyring();
    keyring.failing.get = true;

    expect((await choose(keyring)).backend).toBe("file");
  });

  it("is the file when the first read never answers, and the read is told to stop", async () => {
    const keyring = fakeKeyring();
    keyring.hanging.get = true;
    const started = Date.now();

    const { backend } = await choose(keyring, { internals: { probeTimeoutMs: 30 } });

    expect(backend).toBe("file");
    expect(Date.now() - started).toBeLessThan(2000);
    expect(keyring.signals[0]?.aborted).toBe(true);
  });

  it("does not leave an unhandled rejection when the read fails after the timeout", async () => {
    const keyring = fakeKeyring();
    keyring.getPassword = () =>
      new Promise<string | null>((_resolve, reject) =>
        setTimeout(() => reject(new Error("late")), 60),
      );

    const { backend } = await choose(keyring, { internals: { probeTimeoutMs: 10 } });
    await new Promise((resolve) => setTimeout(resolve, 150)); // vitest fails the run on an unhandled rejection

    expect(backend).toBe("file");
  });

  it("is the keyring even when there is no key in it: an empty answer is an answer", async () => {
    expect((await choose(fakeKeyring(null))).backend).toBe("keyring");
  });
});

describe("the key that an earlier run left in the file", () => {
  it("is moved into the keyring: written, read back, and only then removed", async () => {
    const keyring = fakeKeyring();

    const { store, backend, file } = await choose(keyring, { fileKey: CANARY });

    expect(backend).toBe("keyring");
    expect(keyring.value).toBe(CANARY);
    expect(existsSync(file)).toBe(false);
    expect(keyring.calls).toEqual(["get", "set", "get"]); // the probe, the write, the read back
    expect(await store.getApiKey()).toBe(CANARY);
  });

  it("wins over a key that the keyring has: it was written while the keyring could not be used, so it is the newer", async () => {
    const keyring = fakeKeyring(`${CANARY}-old`);

    const { store, file } = await choose(keyring, { fileKey: `${CANARY}-new` });

    expect(keyring.value).toBe(`${CANARY}-new`);
    expect(existsSync(file)).toBe(false);
    expect(await store.getApiKey()).toBe(`${CANARY}-new`);
  });

  it("is only removed, with no write, when the keyring already has the same key", async () => {
    const keyring = fakeKeyring(CANARY);

    const { file } = await choose(keyring, { fileKey: CANARY });

    expect(existsSync(file)).toBe(false);
    expect(keyring.calls).toEqual(["get"]); // the probe, nothing else
  });

  it("is still the key, read from the file, when the keyring refuses to store it", async () => {
    const keyring = fakeKeyring(`${CANARY}-old`);
    keyring.failing.set = true;

    const { store, file } = await choose(keyring, { fileKey: `${CANARY}-new` });

    expect(existsSync(file)).toBe(true);
    expect(await store.getApiKey()).toBe(`${CANARY}-new`); // not the old key that the keyring still holds
  });

  it("empties the keyring, and stays in the file, when the keyring does not give back what it was given", async () => {
    const keyring = fakeKeyring(`${CANARY}-old`);
    keyring.corruptsOnSet = true;

    const { store, file } = await choose(keyring, { fileKey: CANARY });

    expect(existsSync(file)).toBe(true);
    expect(keyring.value).toBeNull(); // what it holds can not be taken for the key
    expect(await store.getApiKey()).toBe(CANARY);
  });

  it("is left alone, with no error, when it is not valid: the keyring is used", async () => {
    const keyring = fakeKeyring(CANARY);
    const home = newFolder();
    writeFileSync(join(home, "secret"), "garbage");

    const { store, backend } = await createSecretStore(
      { home },
      { loadKeyring: keyringModule(keyring), restrict: noRestrict },
    );

    expect(backend).toBe("keyring");
    expect(existsSync(join(home, "secret"))).toBe(true);
    expect(keyring.calls).toEqual(["get"]);
    expect(await store.getApiKey()).toBe(CANARY);
  });
});

describe("setting and clearing the key", () => {
  it("supersedes the file: the old key is not left on the disk", async () => {
    const keyring = fakeKeyring();
    keyring.failing.set = true; // so that the move fails and the file stays
    const { store, file } = await choose(keyring, { fileKey: `${CANARY}-old` });
    keyring.failing.set = false;

    await store.setApiKey(`${CANARY}-new`);

    expect(existsSync(file)).toBe(false);
    expect(await store.getApiKey()).toBe(`${CANARY}-new`);
  });

  it("stops, and leaves the keyring as it was, when the old file cannot be removed", async () => {
    const keyring = fakeKeyring(`${CANARY}-in-the-keyring`);
    const { store, file } = await choose(keyring);
    mkdirSync(file); // a folder with something in it where the file should be: it cannot be removed
    writeFileSync(join(file, "inside"), "x");
    keyring.calls.length = 0;

    const error = await rejectionOf(() => store.setApiKey(`${CANARY}-new`));

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file could not be removed" });
    expect(keyring.calls).toEqual([]); // not written: a key that the old file would replace at the next start
    expect(keyring.value).toBe(`${CANARY}-in-the-keyring`);
  });

  it("does not remove the file for a key that is refused", async () => {
    const keyring = fakeKeyring();
    keyring.failing.set = true;
    const { store, file } = await choose(keyring, { fileKey: CANARY });
    keyring.failing.set = false;

    await rejectionOf(() => store.setApiKey("   "));

    expect(existsSync(file)).toBe(true);
  });

  it("clears the keyring and the file, so that the key does not come back from the other", async () => {
    const keyring = fakeKeyring(`${CANARY}-keyring`);
    keyring.failing.set = true;
    const { store, file } = await choose(keyring, { fileKey: `${CANARY}-file` });
    keyring.failing.set = false;

    await store.clearApiKey();

    expect(keyring.value).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(await store.getApiKey()).toBeNull();
  });

  it("clears the file even when the keyring fails, and then says so", async () => {
    const keyring = fakeKeyring(CANARY);
    keyring.failing.set = true;
    const { store, file } = await choose(keyring, { fileKey: `${CANARY}-file` });
    keyring.failing.delete = true;

    const error = await rejectionOf(() => store.clearApiKey());

    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The API key could not be removed from the system keyring",
    });
    expect(existsSync(file)).toBe(false);
  });

  it("clears the keyring even when the file cannot be removed, and then says so", async () => {
    const keyring = fakeKeyring(CANARY);
    const { store, file } = await choose(keyring);
    mkdirSync(file); // a folder with something in it where the file should be
    writeFileSync(join(file, "inside"), "x");

    const error = await rejectionOf(() => store.clearApiKey());

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file could not be removed" });
    expect(keyring.value).toBeNull();
  });
});

describe("the keyring after the start", () => {
  it("reports a failure with a fixed message, and does not write the key in a file", async () => {
    const keyring = fakeKeyring();
    const { store, file } = await choose(keyring);
    keyring.failing.set = true;

    const error = await rejectionOf(() => store.setApiKey(CANARY));

    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The API key could not be saved in the system keyring",
    });
    expect(shown(error)).not.toContain(CANARY);
    expect(shown(error)).not.toContain("secret\\place");
    expect((error as Error).cause).toBeUndefined();
    expect(existsSync(file)).toBe(false);
  });

  it("reports a failed read with a fixed message", async () => {
    const keyring = fakeKeyring(CANARY);
    const { store } = await choose(keyring);
    keyring.failing.get = true;

    const error = await rejectionOf(() => store.getApiKey());

    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The API key could not be read from the system keyring",
    });
  });

  it.each([
    ["read", "get", "The API key could not be read from the system keyring"],
    ["save", "set", "The API key could not be saved in the system keyring"],
    ["remove", "delete", "The API key could not be removed from the system keyring"],
  ] as const)(
    "does not wait for ever for a keyring that does not answer to %s",
    async (_what, method, message) => {
      const keyring = fakeKeyring(CANARY);
      const { store } = await choose(keyring, { internals: { operationTimeoutMs: 30 } });
      keyring.hanging[method] = true;
      const started = Date.now();

      const error = await rejectionOf(() =>
        method === "get"
          ? store.getApiKey()
          : method === "set"
            ? store.setApiKey(CANARY)
            : store.clearApiKey(),
      );

      expect(error).toMatchObject({ code: "INTERNAL", message });
      expect(Date.now() - started).toBeLessThan(2000);
    },
  );

  it("does not touch the keyring for a key that is refused", async () => {
    const keyring = fakeKeyring(CANARY);
    const { store } = await choose(keyring);
    keyring.calls.length = 0;

    await rejectionOf(() => store.setApiKey("  "));
    await rejectionOf(() => store.setApiKey("k".repeat(1025)));

    expect(keyring.calls).toEqual([]);
    expect(keyring.value).toBe(CANARY);
  });
});

describe("one key through several runs of the program", () => {
  /** One start of the program: the same folder, the same keyring (or none), and what it gives. */
  async function start(home: string, keyring: FakeKeyring | null) {
    return createSecretStore(
      { home },
      {
        loadKeyring:
          keyring === null ? () => Promise.reject(new Error("nothing")) : keyringModule(keyring),
        restrict: noRestrict,
        probeTimeoutMs: 200,
        operationTimeoutMs: 200,
      },
    );
  }

  it("keeps the newest key: the keyring is off, then on, then a new key is set, then another start", async () => {
    const home = newFolder();
    const keyring = fakeKeyring();

    const first = await start(home, null); // 1: no keyring, the key goes in the file
    expect(first.backend).toBe("file");
    await first.store.setApiKey(`${CANARY}-1`);

    const second = await start(home, keyring); // 2: the keyring is on, and the key moves into it
    expect(second.backend).toBe("keyring");
    expect(await second.store.getApiKey()).toBe(`${CANARY}-1`);
    expect(existsSync(join(home, "secret"))).toBe(false);

    await second.store.setApiKey(`${CANARY}-2`); // 3: a new key
    const fourth = await start(home, keyring); // 4: another start

    expect(await fourth.store.getApiKey()).toBe(`${CANARY}-2`); // the old key did not come back
    expect(keyring.value).toBe(`${CANARY}-2`);
    expect(existsSync(join(home, "secret"))).toBe(false);
  });

  it("keeps the newest key when the keyring and the file started with the same one", async () => {
    const home = newFolder();
    const keyring = fakeKeyring(`${CANARY}-1`); // the move of an earlier start wrote it, and the file stayed
    await createFileSecretStore(join(home, "secret"), noRestrict).setApiKey(`${CANARY}-1`);

    const second = await start(home, keyring); // the same key twice: the file is removed
    await second.store.setApiKey(`${CANARY}-2`);
    const third = await start(home, keyring);

    expect(await third.store.getApiKey()).toBe(`${CANARY}-2`);
    expect(existsSync(join(home, "secret"))).toBe(false);
  });

  it("does not let a file that cannot be removed replace a key that was set after it", async () => {
    const home = newFolder();
    const keyring = fakeKeyring(`${CANARY}-1`);
    const file = join(home, "secret");
    mkdirSync(file); // the old file cannot be removed
    writeFileSync(join(file, "inside"), "x");
    const second = await start(home, keyring);

    await rejectionOf(() => second.store.setApiKey(`${CANARY}-2`)); // refused, and nothing changed
    const third = await start(home, keyring);

    expect(await third.store.getApiKey()).toBe(`${CANARY}-1`); // the key that was there, not a mix of the two
    expect(keyring.value).toBe(`${CANARY}-1`);
  });
});

// The web app and Claude Code are two processes: one can move the key while the other sets a new one. Here the two are two
// stores of one process over the same folder and the same keyring, and the order is forced; `secrets.race.e2e.ts` starts
// real processes.
describe("two programs that change the key at the same time", () => {
  const lockedStart = (home: string, keyring: FakeKeyring, lockTimeoutMs = 5000) =>
    createSecretStore(
      { home },
      {
        loadKeyring: keyringModule(keyring),
        restrict: noRestrict,
        probeTimeoutMs: 200,
        operationTimeoutMs: 5000,
        lockTimeoutMs,
      },
    );

  /** The first write into the keyring waits until `release` is called; `reached` says that it has begun. */
  function holdFirstWrite(keyring: FakeKeyring) {
    const set = keyring.setPassword.bind(keyring);
    let release = (): void => undefined;
    let reached = (): void => undefined;
    const begun = new Promise<void>((resolve) => (reached = resolve));
    const gate = new Promise<void>((resolve) => (release = resolve));
    let first = true;
    keyring.setPassword = async (password) => {
      if (first) {
        first = false;
        reached();
        await gate;
      }
      return set(password);
    };
    return { begun, release };
  }

  it("does not let a move write over a key that the other program set after it", async () => {
    const home = newFolder();
    const keyring = fakeKeyring();
    await createFileSecretStore(join(home, "secret"), noRestrict).setApiKey(`${CANARY}-old`);
    const { begun, release } = holdFirstWrite(keyring);

    const mover = lockedStart(home, keyring); // moves the old key, and stops inside the write
    await begun;
    const setter = (async () => {
      const { store } = await lockedStart(home, keyring);
      await store.setApiKey(`${CANARY}-new`);
    })();
    setTimeout(release, 100);
    await Promise.all([mover, setter]);

    expect(keyring.value).toBe(`${CANARY}-new`);
    expect(existsSync(join(home, "secret"))).toBe(false);
    expect(await (await lockedStart(home, keyring)).store.getApiKey()).toBe(`${CANARY}-new`);
    expect(existsSync(join(home, "secret.lock"))).toBe(false);
  });

  it("waits for the other program to finish, then sets the key", async () => {
    const home = newFolder();
    const keyring = fakeKeyring();
    const { store } = await lockedStart(home, keyring);
    writeFileSync(join(home, "secret.lock"), "another process");
    setTimeout(() => rmSync(join(home, "secret.lock")), 150);
    const started = Date.now();

    await store.setApiKey(CANARY);

    expect(Date.now() - started).toBeGreaterThanOrEqual(100);
    expect(keyring.value).toBe(CANARY);
  });

  it("says that another program is changing the key when the lock stays with it, and changes nothing", async () => {
    const home = newFolder();
    const keyring = fakeKeyring(`${CANARY}-old`);
    const { store } = await lockedStart(home, keyring, 100);
    writeFileSync(join(home, "secret.lock"), "another process");

    const set = await rejectionOf(() => store.setApiKey(`${CANARY}-new`));
    const clear = await rejectionOf(() => store.clearApiKey());

    for (const error of [set, clear]) {
      expect(error).toMatchObject({
        code: "INTERNAL",
        message: "The API key is being changed by another process",
      });
    }
    expect(keyring.value).toBe(`${CANARY}-old`);
  });

  it("leaves the file, which still wins, when another program holds the lock at the start", async () => {
    const home = newFolder();
    const keyring = fakeKeyring(`${CANARY}-old`);
    await createFileSecretStore(join(home, "secret"), noRestrict).setApiKey(`${CANARY}-new`);
    writeFileSync(join(home, "secret.lock"), "another process");

    const { store, backend } = await lockedStart(home, keyring, 100);

    expect(backend).toBe("keyring");
    expect(keyring.value).toBe(`${CANARY}-old`); // not moved now
    expect(await store.getApiKey()).toBe(`${CANARY}-new`); // and still the key
  });

  it("locks the file of a system with no keyring too", async () => {
    const home = newFolder();
    const { store, backend } = await createSecretStore(
      { home },
      {
        loadKeyring: () => Promise.reject(new Error("nothing")),
        restrict: noRestrict,
        lockTimeoutMs: 100,
      },
    );
    writeFileSync(join(home, "secret.lock"), "another process");

    const error = await rejectionOf(() => store.setApiKey(CANARY));

    expect(backend).toBe("file");
    expect(error.message).toBe("The API key is being changed by another process");
    expect(existsSync(join(home, "secret"))).toBe(false);
  });

  it("says that the lock could not be made when the data folder is not a folder, and never says the path", async () => {
    const parent = newFolder();
    const home = join(parent, "home");
    const { store } = await createSecretStore(
      { home },
      { loadKeyring: () => Promise.reject(new Error("nothing")), restrict: noRestrict },
    );
    writeFileSync(home, "a file where the folder should be");

    const error = await rejectionOf(() => store.setApiKey(CANARY));

    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The lock of the API key could not be made",
    });
    expect(shown(error)).not.toContain(parent);
  });

  it("refuses a key that is not valid before it asks for the lock", async () => {
    const home = newFolder();
    const { store } = await lockedStart(home, fakeKeyring(), 100);
    writeFileSync(join(home, "secret.lock"), "another process");

    expect((await rejectionOf(() => store.setApiKey(" "))).code).toBe("INVALID_INPUT");
  });
});
