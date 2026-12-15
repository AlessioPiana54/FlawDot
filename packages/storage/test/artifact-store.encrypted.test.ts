import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlawDotError, type KeyVault, type SessionState } from "@flawdot/core-model";
import { projectId, rejectionOf } from "@flawdot/test-support";
import {
  createDirectoryArtifactStore,
  createMemoryKeyVault,
  type ArtifactStoreOptions,
} from "../src/index.js";
import { SESSION_FILE_MAX_BYTES } from "../src/session-crypto.js";
import { CANARY, noRestrict, shown, useFolders } from "./secrets.support.js";

// A saved login is sealed at rest: the file holds no value of it, and a file that cannot be opened says "log in again"
// (a wrong key, another project, a changed byte) or says that the key store did not answer (that is not the same thing).
const newFolder = useFolders();
const site = projectId("example.com");
const other = projectId("example.org");
const LOG_IN_AGAIN = "The saved login of this site cannot be read: log in again.";

const login = (value = CANARY): SessionState => ({
  cookies: [
    {
      name: "sid",
      value,
      domain: "example.com",
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    },
  ],
  origins: [{ origin: "https://example.com", localStorage: [{ name: "token", value }] }],
});

/** A vault that counts its calls and can be made to fail, over a real in-memory one. */
function watched(inner: KeyVault = createMemoryKeyVault()) {
  const calls = { get: 0, getOrCreate: 0 };
  const failing = { get: false, getOrCreate: false };
  const vault: KeyVault = {
    get: () => {
      calls.get += 1;
      return failing.get
        ? Promise.reject(new FlawDotError("INTERNAL", `the keyring said ${CANARY}`))
        : inner.get();
    },
    getOrCreate: () => {
      calls.getOrCreate += 1;
      return failing.getOrCreate
        ? Promise.reject(new FlawDotError("INTERNAL", `the keyring said ${CANARY}`))
        : inner.getOrCreate();
    },
    clear: () => inner.clear(),
  };
  return { vault, calls, failing, inner };
}

function setup(vault: KeyVault = createMemoryKeyVault(), more: Partial<ArtifactStoreOptions> = {}) {
  const root = join(newFolder(), "store");
  const store = createDirectoryArtifactStore(root, { restrict: noRestrict, keys: vault, ...more });
  return { root, store, path: (id = site) => store.sessionPath(id) };
}

describe("a login at rest", () => {
  it("is not readable in the file: no value, no name, no origin, and the file is a sealed text", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());

    const text = readFileSync(path(), "utf8");
    expect(text.startsWith("FDSESS1.")).toBe(true);
    for (const word of [CANARY, "sid", "token", "example.com", "cookies", "origins"]) {
      expect(text).not.toContain(word);
    }
  });

  it("comes back as it was saved", async () => {
    const { store } = setup();
    await store.saveSession(site, login("one"));
    expect(await store.loadSession(site)).toEqual(login("one"));
    await store.saveSession(site, login("two"));
    expect(await store.loadSession(site)).toEqual(login("two"));
  });

  it("makes a different file every time it is saved, even for the same login", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());
    const first = readFileSync(path(), "utf8");
    await store.saveSession(site, login());
    expect(readFileSync(path(), "utf8")).not.toBe(first);
  });

  it.runIf(process.platform !== "win32")("is private on POSIX: the file is 0600", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());
    expect(statSync(path()).mode & 0o777).toBe(0o600);
  });

  it("is opened with the key of the vault of the store, and one key serves every site", async () => {
    const { store } = setup();
    await store.saveSession(site, login("one"));
    await store.saveSession(other, login("two"));
    expect(await store.loadSession(site)).toEqual(login("one"));
    expect(await store.loadSession(other)).toEqual(login("two"));
  });
});

describe("a login that cannot be opened", () => {
  it("says to log in again when a byte of the file was changed, and repeats nothing of it", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());
    const text = readFileSync(path(), "utf8");
    const at = text.length - 3;
    writeFileSync(
      path(),
      `${text.slice(0, at)}${text[at] === "A" ? "B" : "A"}${text.slice(at + 1)}`,
    );

    const error = await rejectionOf(() => store.loadSession(site));
    expect(error).toMatchObject({ code: "INVALID_INPUT", message: LOG_IN_AGAIN });
    expect(shown(error)).not.toContain(CANARY);
  });

  it("says to log in again when the key is not the one that sealed it", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());
    const another = createDirectoryArtifactStore(join(newFolder(), "other"), {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
    });
    mkdirSync(dirname(another.sessionPath(site)), { recursive: true });
    copyFileSync(path(), another.sessionPath(site));

    await expect(another.loadSession(site)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });
  });

  it("says to log in again when the file of one site was copied to the folder of another", async () => {
    const { store, path } = setup();
    await store.saveSession(site, login());
    copyFileSync(path(site), path(other));

    await expect(store.loadSession(other)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });
    expect(await store.loadSession(site)).toEqual(login());
  });

  it("says to log in again when there is a sealed file and no key (the key was removed)", async () => {
    const { store, inner } = (() => {
      const w = watched();
      return { ...setup(w.vault), inner: w.inner };
    })();
    await store.saveSession(site, login());
    await inner.clear();

    await expect(store.loadSession(site)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });
  });

  it("says to log in again when the file begins like a seal but is not one", async () => {
    const { store, path } = setup();
    writeFileSync(path(), "FDSESS1.not-a-seal");
    await expect(store.loadSession(site)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });
  });

  it("does not say to log in again when the key store does not answer: that is an error of its own", async () => {
    const watch = watched();
    const { store } = setup(watch.vault);
    await store.saveSession(site, login());
    watch.failing.get = true;

    const error = await rejectionOf(() => store.loadSession(site));
    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The saved login could not be read.",
    });
    expect(shown(error)).not.toContain(CANARY);
  });

  it("does not save, and leaves no file, when the key store cannot give a key", async () => {
    const watch = watched();
    watch.failing.getOrCreate = true;
    const { store, path } = setup(watch.vault);

    const error = await rejectionOf(() => store.saveSession(site, login()));
    expect(error).toMatchObject({ code: "INTERNAL", message: "The login could not be saved." });
    expect(shown(error)).not.toContain(CANARY);
    expect(existsSync(path())).toBe(false);
  });

  it("keeps the old login when a new one cannot be sealed", async () => {
    const watch = watched();
    const { store } = setup(watch.vault);
    await store.saveSession(site, login("old"));
    watch.failing.getOrCreate = true;

    await expect(store.saveSession(site, login("new"))).rejects.toMatchObject({ code: "INTERNAL" });
    watch.failing.getOrCreate = false;
    expect(await store.loadSession(site)).toEqual(login("old"));
  });
});

describe("a login that was saved before the seal existed", () => {
  const plain = (value: string): string => JSON.stringify(login(value));

  it("is read once and written again sealed", async () => {
    const { store, path } = setup();
    writeFileSync(path(), plain("legacy-value"));

    expect(await store.loadSession(site)).toEqual(login("legacy-value"));

    const after = readFileSync(path(), "utf8");
    expect(after.startsWith("FDSESS1.")).toBe(true);
    expect(after).not.toContain("legacy-value");
    expect(await store.loadSession(site)).toEqual(login("legacy-value"));
  });

  it("is still read when it cannot be written again, and stays as it was", async () => {
    const watch = watched();
    watch.failing.getOrCreate = true;
    const { store, path } = setup(watch.vault);
    writeFileSync(path(), plain("legacy-value"));

    expect(await store.loadSession(site)).toEqual(login("legacy-value"));
    expect(readFileSync(path(), "utf8")).toBe(plain("legacy-value"));
  });

  it("is not written over a login that was saved while it was being read", async () => {
    const inner = createMemoryKeyVault();
    const { path, store } = setup({
      get: () => inner.get(),
      clear: () => inner.clear(),
      getOrCreate: () => {
        // another process saves a new login between the reading and the rewriting
        writeFileSync(path(), plain("saved-in-between"));
        return inner.getOrCreate();
      },
    });
    writeFileSync(path(), plain("legacy-value"));

    expect(await store.loadSession(site)).toEqual(login("legacy-value"));
    expect(readFileSync(path(), "utf8")).toBe(plain("saved-in-between"));
  });

  it("is refused as before when it is not a login, without asking for the key", async () => {
    const watch = watched();
    const { store, path } = setup(watch.vault);
    writeFileSync(path(), `{"cookies": ${CANARY}`);

    const error = await rejectionOf(() => store.loadSession(site));
    expect(error).toMatchObject({ code: "INVALID_INPUT", message: LOG_IN_AGAIN });
    expect(watch.calls).toEqual({ get: 0, getOrCreate: 0 });
  });
});

describe("the key store is asked only when there is a login", () => {
  it("is not asked when there is no file", async () => {
    const watch = watched();
    const { store } = setup(watch.vault);

    expect(await store.loadSession(site)).toBeNull();
    await store.clearSession(site);
    expect(watch.calls).toEqual({ get: 0, getOrCreate: 0 });
  });

  it("is not asked to remove the key when a login is cleared: the key serves every site", async () => {
    const watch = watched();
    const { store } = setup(watch.vault);
    await store.saveSession(site, login("one"));
    await store.saveSession(other, login("two"));

    await store.clearSession(site);

    expect(await store.loadSession(site)).toBeNull();
    expect(await store.loadSession(other)).toEqual(login("two"));
  });
});

describe("a login that is written by two at once, or by one while another reads it in the clear", () => {
  const filesIn = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name);

  it("is written whole by two saves that start together, and leaves only the login in its folder", async () => {
    const { store, path } = setup();

    await Promise.all([
      store.saveSession(site, login("one")),
      store.saveSession(site, login("two")),
      store.saveSession(site, login("three")),
    ]);

    expect(["one", "two", "three"].map(login)).toContainEqual(await store.loadSession(site));
    expect(filesIn(dirname(path()))).toEqual(["storage-state.json"]);
  });

  it("is not saved, and the old login stays, when another process holds the lock of the folder", async () => {
    const { store, path } = setup(createMemoryKeyVault(), {
      lock: { timeoutMs: 100, staleMs: 45_000 },
    });
    await store.saveSession(site, login("old"));
    writeFileSync(join(dirname(path()), ".lock"), "theirs");

    const error = await rejectionOf(() => store.saveSession(site, login("new")));

    expect(error).toMatchObject({ code: "INTERNAL", message: "The login could not be saved." });
    expect(readFileSync(join(dirname(path()), ".lock"), "utf8")).toBe("theirs");
    expect(await store.loadSession(site)).toEqual(login("old"));
  });

  it("is saved when the lock in its folder is the one of a process that is gone", async () => {
    const { store, path } = setup(createMemoryKeyVault(), {
      lock: { timeoutMs: 500, staleMs: 1000 },
    });
    const lock = join(dirname(path()), ".lock");
    writeFileSync(lock, "gone");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);

    await store.saveSession(site, login("new"));

    expect(await store.loadSession(site)).toEqual(login("new"));
    expect(existsSync(lock)).toBe(false);
  });

  it("is read in the clear, and left in the clear, when the lock of its folder is held: it is sealed the next time", async () => {
    const { store, path, root } = setup(createMemoryKeyVault(), {
      lock: { timeoutMs: 100, staleMs: 45_000 },
    });
    writeFileSync(path(), JSON.stringify(login("legacy-value")));
    writeFileSync(join(dirname(path()), ".lock"), "theirs");

    expect(await store.loadSession(site)).toEqual(login("legacy-value"));
    expect(readFileSync(path(), "utf8")).toBe(JSON.stringify(login("legacy-value")));

    // the other process is gone now: its lock is old
    utimesSync(join(dirname(path()), ".lock"), new Date(0), new Date(0));
    const again = createDirectoryArtifactStore(root, {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
      lock: { timeoutMs: 500, staleMs: 1000 },
    });
    expect(await again.loadSession(site)).toEqual(login("legacy-value"));
    expect(readFileSync(path(), "utf8").startsWith("FDSESS1.")).toBe(true);
  });
});

describe("a login file that is longer than any login", () => {
  it("is not read: it says to log in again, whether it is sealed or in the clear", async () => {
    const { store, path } = setup();
    writeFileSync(path(), "FDSESS1.".padEnd(SESSION_FILE_MAX_BYTES + 1, "A"));
    await expect(store.loadSession(site)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });

    writeFileSync(path(), `{"cookies":[${" ".repeat(SESSION_FILE_MAX_BYTES + 1)}]}`);
    await expect(store.loadSession(site)).rejects.toMatchObject({
      code: "INVALID_INPUT",
      message: LOG_IN_AGAIN,
    });
  });

  it("can be replaced by a new login", async () => {
    const { store, path } = setup();
    writeFileSync(path(), "A".repeat(SESSION_FILE_MAX_BYTES + 1));

    await store.saveSession(site, login("new"));

    expect(await store.loadSession(site)).toEqual(login("new"));
  });
});
