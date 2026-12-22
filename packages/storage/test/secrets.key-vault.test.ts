import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rejectionOf } from "@flawdot/test-support";
import { createKeyVault } from "../src/secrets/key-vault.js";
import type { Restrict } from "../src/secrets/restrict.js";
import {
  CANARY,
  fakeKeyring,
  keyringModule,
  noRestrict,
  shown,
  useFolders,
} from "./secrets.support.js";

// The key that seals the saved logins: its own entry in the keyring (not the API key's), a file only the user can read
// when there is no keyring, one key even when two processes start at once, and a fixed message for every failure.
const newFolder = useFolders();

const bytes = (key: Uint8Array): string => Buffer.from(key).toString("base64");
const KEY_B64 = Buffer.alloc(32, 7).toString("base64");

function vaultOn(home: string, entry = fakeKeyring(), internals = {}) {
  const seen: { args?: unknown[] } = {};
  const vault = createKeyVault(
    { home },
    { loadKeyring: keyringModule(entry, seen), restrict: noRestrict, ...internals },
  );
  return { vault, entry, seen };
}

const noKeyring = {
  loadKeyring: () => Promise.reject(new Error("no binary for this system")),
  restrict: noRestrict,
};

describe("the key in the keyring", () => {
  it("is made at the first use, 32 bytes, in an entry of its own (not the one of the API key)", async () => {
    const { vault, entry, seen } = vaultOn(newFolder());

    const key = await vault.getOrCreate();

    expect(key).toHaveLength(32);
    expect(entry.value).toBe(bytes(key));
    expect(seen.args).toEqual(["flawdot", "session-key", { linux: { store: "secret-service" } }]);
  });

  it("is the same key the second time, and in a new vault over the same keyring", async () => {
    const home = newFolder();
    const entry = fakeKeyring();
    const first = await vaultOn(home, entry).vault.getOrCreate();

    expect(await vaultOn(home, entry).vault.getOrCreate()).toEqual(first);
    expect(await vaultOn(home, entry).vault.get()).toEqual(first);
  });

  it("is not made by `get`, which says there is none", async () => {
    const { vault, entry } = vaultOn(newFolder());
    expect(await vault.get()).toBeNull();
    expect(entry.value).toBeNull();
  });

  it("is not a file when the keyring works, and never touches the file of the API key", async () => {
    const home = newFolder();
    await vaultOn(home).vault.getOrCreate();
    expect(existsSync(join(home, "session-key"))).toBe(false);
    expect(existsSync(join(home, "secret"))).toBe(false);
  });

  it("is a value that is not a key when it is not 32 bytes: it counts as none, and is replaced", async () => {
    const entry = fakeKeyring(Buffer.alloc(31, 1).toString("base64"));
    const { vault } = vaultOn(newFolder(), entry);

    expect(await vault.get()).toBeNull();
    const key = await vault.getOrCreate();
    expect(key).toHaveLength(32);
    expect(entry.value).toBe(bytes(key));
  });

  it("is removed by `clear`, and the next `get` finds none", async () => {
    const { vault, entry } = vaultOn(newFolder());
    await vault.getOrCreate();
    await vault.clear();
    expect(entry.value).toBeNull();
    expect(await vault.get()).toBeNull();
  });
});

describe("the key when the keyring fails", () => {
  it("says a fixed message, and nothing of the system, when the keyring cannot be read after it answered", async () => {
    const home = newFolder();
    const entry = fakeKeyring();
    const { vault } = vaultOn(home, entry);
    await vault.getOrCreate();
    entry.failing.get = true;

    const error = await rejectionOf(() => vault.get());
    expect(error).toMatchObject({ code: "INTERNAL", message: "The login key could not be read" });
    expect(shown(error)).not.toContain(CANARY);
    expect(shown(error)).not.toContain(home);
  });

  it("does not write the key to a file when the keyring fails to keep it: it says so", async () => {
    const home = newFolder();
    const entry = fakeKeyring();
    entry.failing.set = true;
    const { vault } = vaultOn(home, entry);

    const error = await rejectionOf(() => vault.getOrCreate());
    expect(error).toMatchObject({ code: "INTERNAL", message: "The login key could not be saved" });
    expect(shown(error)).not.toContain(CANARY);
    expect(existsSync(join(home, "session-key"))).toBe(false);
  });

  it("does not give a key that the keyring changed on the way in", async () => {
    const entry = fakeKeyring();
    entry.corruptsOnSet = true;
    const { vault } = vaultOn(newFolder(), entry);

    await expect(vault.getOrCreate()).rejects.toMatchObject({
      code: "INTERNAL",
      message: "The login key could not be saved",
    });
  });

  it("does not give a key when the keyring kept another key that is valid: it is not the one that was made", async () => {
    const entry = fakeKeyring();
    const other = Buffer.alloc(32, 3).toString("base64");
    entry.setPassword = () => {
      entry.value = other;
      return Promise.resolve();
    };
    const { vault } = vaultOn(newFolder(), entry);

    await expect(vault.getOrCreate()).rejects.toMatchObject({
      code: "INTERNAL",
      message: "The login key could not be saved",
    });
  });

  it("does not wait for ever for a keyring that does not answer after it did", async () => {
    const entry = fakeKeyring();
    const { vault } = vaultOn(newFolder(), entry, { operationTimeoutMs: 30 });
    await vault.getOrCreate();
    entry.hanging.get = true;

    await expect(vault.get()).rejects.toMatchObject({
      code: "INTERNAL",
      message: "The login key could not be read",
    });
  });
});

describe("the key in a file, when there is no keyring", () => {
  it("is a file of the home folder, made private before the key is written, and kept between vaults", async () => {
    const home = newFolder();
    const seen: string[] = [];
    const restrict: Restrict = {
      file: (path) => void seen.push(`file:${path}`),
      folder: (path) => void seen.push(`folder:${path}`),
    };
    const make = () => createKeyVault({ home }, { ...noKeyring, restrict });

    const key = await make().getOrCreate();

    expect(key).toHaveLength(32);
    expect(existsSync(join(home, "session-key"))).toBe(true);
    expect(seen.some((line) => line.startsWith("file:"))).toBe(true);
    expect(await make().getOrCreate()).toEqual(key);
    expect(await make().get()).toEqual(key);
  });

  it("is used when the keyring does not answer the first read in time", async () => {
    const home = newFolder();
    const entry = fakeKeyring();
    entry.hanging.get = true;
    const { vault } = vaultOn(home, entry, { probeTimeoutMs: 30 });

    const key = await vault.getOrCreate();

    expect(existsSync(join(home, "session-key"))).toBe(true);
    expect(entry.value).toBeNull();
    expect(key).toHaveLength(32);
  });

  it("wins over the keyring when both have a key: the file was written while the keyring was away", async () => {
    const home = newFolder();
    const entry = fakeKeyring(KEY_B64);
    const fileKey = Buffer.alloc(32, 9);
    writeFileSync(
      join(home, "session-key"),
      JSON.stringify({ v: 1, key: fileKey.toString("base64") }),
    );

    expect(Buffer.from((await vaultOn(home, entry).vault.get()) ?? [])).toEqual(fileKey);
  });

  it("counts a file that is not a key as none, and is replaced", async () => {
    const home = newFolder();
    writeFileSync(join(home, "session-key"), `not json ${CANARY}`);
    const vault = createKeyVault({ home }, noKeyring);

    expect(await vault.get()).toBeNull();
    const key = await vault.getOrCreate();
    expect(key).toHaveLength(32);
    expect(await vault.get()).toEqual(key);
  });

  it("counts a file much larger than a key as none, without reading it, and replaces it", async () => {
    const home = newFolder();
    writeFileSync(join(home, "session-key"), "A".repeat(100_000));
    const vault = createKeyVault({ home }, noKeyring);

    expect(await vault.get()).toBeNull();
    const key = await vault.getOrCreate();
    expect(key).toHaveLength(32);
    expect(await vault.get()).toEqual(key);
  });

  it("is removed by `clear`", async () => {
    const home = newFolder();
    const vault = createKeyVault({ home }, noKeyring);
    await vault.getOrCreate();
    await vault.clear();
    expect(existsSync(join(home, "session-key"))).toBe(false);
    expect(await vault.get()).toBeNull();
  });

  it("makes the home folder when it is not there yet", async () => {
    const home = join(newFolder(), "not", "yet");
    const key = await createKeyVault({ home }, noKeyring).getOrCreate();
    expect(key).toHaveLength(32);
  });
});

describe("one key, even when two start at once", () => {
  it("gives the same key to two vaults that ask together over one keyring", async () => {
    const home = newFolder();
    const entry = fakeKeyring();
    const results = await Promise.all([
      vaultOn(home, entry).vault.getOrCreate(),
      vaultOn(home, entry).vault.getOrCreate(),
      vaultOn(home, entry).vault.getOrCreate(),
    ]);
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
    expect(entry.value).toBe(bytes(results[0] ?? new Uint8Array()));
  });

  it("gives the same key to two vaults that ask together over one file", async () => {
    const home = newFolder();
    const results = await Promise.all([
      createKeyVault({ home }, noKeyring).getOrCreate(),
      createKeyVault({ home }, noKeyring).getOrCreate(),
      createKeyVault({ home }, noKeyring).getOrCreate(),
    ]);
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it("leaves no lock behind, after a key is made or when making it fails", async () => {
    const home = newFolder();
    await createKeyVault({ home }, noKeyring).getOrCreate();
    expect(existsSync(join(home, "session-key.lock"))).toBe(false);

    const failing = newFolder();
    const entry = fakeKeyring();
    entry.failing.set = true;
    await rejectionOf(() => vaultOn(failing, entry).vault.getOrCreate());
    expect(existsSync(join(failing, "session-key.lock"))).toBe(false);
  });

  it("says another process is making it, and does not make a second key, when the lock stays", async () => {
    const home = newFolder();
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, "session-key.lock"), "");
    const vault = createKeyVault({ home }, { ...noKeyring, lockTimeoutMs: 120 });

    await expect(vault.getOrCreate()).rejects.toMatchObject({
      code: "INTERNAL",
      message: "The login key is being made by another process",
    });
    expect(existsSync(join(home, "session-key"))).toBe(false);
    expect(readFileSync(join(home, "session-key.lock"), "utf8")).toBe("");
  });

  it("takes over a lock that is old: the process that made it is gone", async () => {
    const home = newFolder();
    mkdirSync(home, { recursive: true });
    const lock = join(home, "session-key.lock");
    writeFileSync(lock, "");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);

    const key = await createKeyVault({ home }, { ...noKeyring, lockTimeoutMs: 500 }).getOrCreate();

    expect(key).toHaveLength(32);
    expect(existsSync(lock)).toBe(false);
  });

  it("does not take the lock when the key is already there", async () => {
    const home = newFolder();
    const vault = createKeyVault({ home }, noKeyring);
    await vault.getOrCreate();
    writeFileSync(join(home, "session-key.lock"), "");

    expect(await vault.getOrCreate()).toHaveLength(32); // returned at once, though a lock is held
  });
});

describe("a key that was made in the file while the keyring was away", () => {
  const fileKey = Buffer.alloc(32, 9);
  const withFile = (home: string): void =>
    writeFileSync(
      join(home, "session-key"),
      JSON.stringify({ v: 1, key: fileKey.toString("base64") }),
    );

  it("is moved into the keyring when the keyring answers: written, read back, and only then the file is removed", async () => {
    const home = newFolder();
    withFile(home);
    const { vault, entry } = vaultOn(home);

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);

    expect(entry.value).toBe(fileKey.toString("base64"));
    expect(existsSync(join(home, "session-key"))).toBe(false);
    expect(Buffer.from((await vaultOn(home, entry).vault.get()) ?? [])).toEqual(fileKey);
  });

  it("replaces another key that the keyring holds: the file was written later, so it is the newest", async () => {
    const home = newFolder();
    withFile(home);
    const { vault, entry } = vaultOn(home, fakeKeyring(KEY_B64));

    expect(Buffer.from((await vault.getOrCreate()) ?? [])).toEqual(fileKey);

    expect(entry.value).toBe(fileKey.toString("base64"));
    expect(existsSync(join(home, "session-key"))).toBe(false);
  });

  it("only removes the file when the keyring already holds that key", async () => {
    const home = newFolder();
    withFile(home);
    const entry = fakeKeyring(fileKey.toString("base64"));
    const { vault } = vaultOn(home, entry);

    await vault.get();

    expect(entry.calls).not.toContain("set");
    expect(existsSync(join(home, "session-key"))).toBe(false);
  });

  it("stays in the file, and is still the key, when the keyring cannot keep it", async () => {
    const home = newFolder();
    withFile(home);
    const entry = fakeKeyring();
    entry.failing.set = true;
    const { vault } = vaultOn(home, entry);

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);
    expect(existsSync(join(home, "session-key"))).toBe(true);
  });

  it("stays in the file, and the keyring is emptied, when the keyring gives back something else", async () => {
    const home = newFolder();
    withFile(home);
    const entry = fakeKeyring();
    entry.corruptsOnSet = true;
    const { vault } = vaultOn(home, entry);

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);
    expect(existsSync(join(home, "session-key"))).toBe(true);
    expect(entry.value).toBeNull();
  });

  it("stays in the file when the keyring kept another key that is valid, and the keyring is emptied", async () => {
    const home = newFolder();
    withFile(home);
    const entry = fakeKeyring();
    entry.setPassword = () => {
      entry.value = KEY_B64;
      return Promise.resolve();
    };
    const { vault } = vaultOn(home, entry);

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);
    expect(existsSync(join(home, "session-key"))).toBe(true);
    expect(entry.value).toBeNull();
  });

  it("is left alone when the keyring is not there: the file is the key", async () => {
    const home = newFolder();
    withFile(home);
    const vault = createKeyVault({ home }, noKeyring);

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);
    expect(existsSync(join(home, "session-key"))).toBe(true);
  });

  it("is not moved, and does not wait for ever, when another process holds the lock", async () => {
    const home = newFolder();
    withFile(home);
    writeFileSync(join(home, "session-key.lock"), "theirs");
    const { vault, entry } = vaultOn(home, fakeKeyring(), { lockTimeoutMs: 80 });

    expect(Buffer.from((await vault.get()) ?? [])).toEqual(fileKey);
    expect(existsSync(join(home, "session-key"))).toBe(true);
    expect(entry.value).toBeNull();
  });
});
