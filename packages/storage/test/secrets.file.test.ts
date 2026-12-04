import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { rejectionOf } from "@flawdot/test-support";
import { createFileSecretStore } from "../src/secrets/file.js";
import { readPrivateFile, writePrivateFileAtomic } from "../src/secrets/private-file.js";
import { CANARY, chmodRestrict, noRestrict, shown, useFolders } from "./secrets.support.js";

const newFolder = useFolders();
const posix = it.skipIf(process.platform === "win32");

describe("the file of the key", () => {
  it("holds JSON, so that the key is exactly what was given", async () => {
    const path = join(newFolder(), "secret");
    const store = createFileSecretStore(path, noRestrict);
    const key = `${CANARY}\0\r\n 🔑 `;

    await store.setApiKey(key);

    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ v: 1, key });
    expect(await store.getApiKey()).toBe(key);
  });

  it("is made where the folder does not exist yet, and `exists` says so without reading", async () => {
    const path = join(newFolder(), "a", "b", "secret");
    const store = createFileSecretStore(path, noRestrict);

    expect(store.exists()).toBe(false);
    await store.setApiKey(CANARY);

    expect(store.exists()).toBe(true);
  });

  it.each([
    ["nothing", ""],
    ["text", "this is not JSON"],
    ["JSON that is null", "null"],
    ["JSON that is a list", "[]"],
    ["an object with nothing in it", "{}"],
    ["another version", JSON.stringify({ v: 2, key: CANARY })],
    ["a key that is not text", JSON.stringify({ v: 1, key: 7 })],
    ["an empty key", JSON.stringify({ v: 1, key: "" })],
    ["a truncated file", '{"v":1,"key":"CANARY-CAN'],
  ])("says the file is not valid, and nothing of it, for %s", async (_label, content) => {
    const path = join(newFolder(), "secret");
    writeFileSync(path, content);
    const store = createFileSecretStore(path, noRestrict);

    const error = await rejectionOf(() => store.getApiKey());

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file is not valid" });
    expect(shown(error)).not.toContain(CANARY);
    expect(shown(error)).not.toContain(path);
  });

  it("is written again, whole, when a key is set over a file that is not valid", async () => {
    const path = join(newFolder(), "secret");
    writeFileSync(path, "garbage");
    const store = createFileSecretStore(path, noRestrict);

    await store.setApiKey(CANARY);

    expect(await store.getApiKey()).toBe(CANARY);
  });

  it("is not touched, and not made private, for a key that is refused", async () => {
    const path = join(newFolder(), "secret");
    let restricted = 0;
    const count = () => void (restricted += 1);
    const store = createFileSecretStore(path, { file: count, folder: count });

    await rejectionOf(() => store.setApiKey("   "));
    await rejectionOf(() => store.setApiKey("k".repeat(1025)));

    expect(existsSync(path)).toBe(false);
    expect(restricted).toBe(0);
  });

  it("tells nothing of the system when the folder cannot be made (a file is in the way)", async () => {
    const base = newFolder();
    const blocker = join(base, "file");
    writeFileSync(blocker, "x");
    const store = createFileSecretStore(join(blocker, "inside", "secret"), noRestrict);

    const error = await rejectionOf(() => store.setApiKey(CANARY));

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file could not be written" });
    expect(shown(error)).not.toContain(CANARY);
    expect(shown(error)).not.toContain(base);
    expect((error as Error).cause).toBeUndefined();
  });

  it("says it could not be read, and where nothing is shown, when the path is a folder", async () => {
    const path = join(newFolder(), "secret");
    mkdirSync(path);
    const store = createFileSecretStore(path, noRestrict);

    const error = await rejectionOf(() => store.getApiKey());

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file could not be read" });
    expect(shown(error)).not.toContain(path);
  });

  it("says it could not be removed when the path is a folder with something in it", async () => {
    const path = join(newFolder(), "secret");
    mkdirSync(path);
    writeFileSync(join(path, "inside"), "x");
    const store = createFileSecretStore(path, noRestrict);

    const error = await rejectionOf(() => store.clearApiKey());

    expect(error).toMatchObject({ code: "INTERNAL", message: "The key file could not be removed" });
  });
});

// The temporary files are made in a folder of their own next to the target.
const WRITING = ".writing";

describe("writing a private file", () => {
  it("restricts the folder of the temporary files first, then the file while it is still empty, then writes the secret", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    const seen: { kind: string; entries: number; size: number; where: string }[] = [];
    const restrict = {
      folder: (target: string) =>
        void seen.push({
          kind: "folder",
          entries: readdirSync(target).length,
          size: 0,
          where: target,
        }),
      file: (target: string) =>
        void seen.push({
          kind: "file",
          entries: 0,
          size: statSync(target).size,
          where: join(target, ".."),
        }),
    };

    writePrivateFileAtomic(path, CANARY, restrict);

    expect(seen.map((event) => event.kind)).toEqual(["folder", "file"]); // the folder, before any file is made in it
    expect(seen[0]).toMatchObject({ entries: 0, where: join(folder, WRITING) }); // nothing in it yet
    expect(seen[1]?.size).toBe(0); // nothing of the secret was there when the file was made private
    expect(seen[1]?.where).toBe(join(folder, WRITING)); // and it was made inside that folder, not in the target's
    expect(readFileSync(path, "utf8")).toBe(CANARY);
    expect(readdirSync(join(folder, WRITING))).toEqual([]);
  });

  it("writes nothing when it cannot make the folder private", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    const failing = {
      ...noRestrict,
      folder: () => {
        throw new FlawDotError("INTERNAL", "The key file could not be made private");
      },
    };

    expect(() => writePrivateFileAtomic(path, CANARY, failing)).toThrow(
      "The key file could not be made private",
    );

    expect(existsSync(path)).toBe(false);
    expect(readdirSync(join(folder, WRITING))).toEqual([]); // no temporary file was even made
  });

  it("leaves nothing behind when it cannot make the file private: no secret, no temporary file", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    const failing = {
      ...noRestrict,
      file: () => {
        throw new FlawDotError("INTERNAL", "The key file could not be made private");
      },
    };

    expect(() => writePrivateFileAtomic(path, CANARY, failing)).toThrow(
      "The key file could not be made private",
    );

    expect(existsSync(path)).toBe(false);
    expect(readdirSync(join(folder, WRITING))).toEqual([]);
  });

  it("keeps the old content, and removes the temporary file, when the rename fails", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    mkdirSync(path); // a folder cannot be replaced by a file

    expect(() => writePrivateFileAtomic(path, CANARY, noRestrict)).toThrow();

    expect(readdirSync(folder).sort()).toEqual([WRITING, "secret"].sort());
    expect(readdirSync(join(folder, WRITING))).toEqual([]);
  });

  it("replaces a file that is there, whole", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    writePrivateFileAtomic(path, "first", noRestrict);

    writePrivateFileAtomic(path, "second, and longer than the first", noRestrict);

    expect(readFileSync(path, "utf8")).toBe("second, and longer than the first");
    expect(readdirSync(folder).sort()).toEqual([WRITING, "secret"].sort());
    expect(readdirSync(join(folder, WRITING))).toEqual([]);
  });

  it("removes the temporary files that an earlier crash left (a minute old), and only those", () => {
    const folder = newFolder();
    const path = join(folder, "secret");
    const writing = join(folder, WRITING);
    mkdirSync(writing);
    const names = {
      old: "1234.abcdef123456.tmp",
      young: "5678.abcdef654321.tmp",
      other: "notes.txt",
    };
    for (const name of Object.values(names)) {
      writeFileSync(join(writing, name), CANARY);
    }
    const longAgo = new Date(Date.now() - 10 * 60_000);
    utimesSync(join(writing, names.old), longAgo, longAgo);
    utimesSync(join(writing, names.other), longAgo, longAgo); // old, but not a temporary file

    writePrivateFileAtomic(path, CANARY, noRestrict);

    expect(readdirSync(writing).sort()).toEqual([names.other, names.young].sort());
  });

  it("gives null for a file that is not there", () => {
    expect(readPrivateFile(join(newFolder(), "nothing"))).toBeNull();
  });
});

describe("the modes (POSIX)", () => {
  posix("makes the file 0600 and a folder that it creates 0700", async () => {
    const base = newFolder();
    const folder = join(base, "made-here");
    const store = createFileSecretStore(join(folder, "secret"), chmodRestrict);

    await store.setApiKey(CANARY);

    expect(statSync(join(folder, "secret")).mode & 0o777).toBe(0o600);
    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  posix("does not change the mode of a folder that is already there", async () => {
    const folder = newFolder();
    chmodSync(folder, 0o755);
    const store = createFileSecretStore(join(folder, "secret"), chmodRestrict);

    await store.setApiKey(CANARY);

    expect(statSync(folder).mode & 0o777).toBe(0o755);
  });

  posix("makes a file that others can read private again when it is read", async () => {
    const path = join(newFolder(), "secret");
    writeFileSync(path, JSON.stringify({ v: 1, key: CANARY }));
    chmodSync(path, 0o644);
    const store = createFileSecretStore(path, noRestrict);

    expect(await store.getApiKey()).toBe(CANARY);

    expect(statSync(path).mode & 0o077).toBe(0);
  });

  posix("replaces a file that others could read by a private one", async () => {
    const path = join(newFolder(), "secret");
    writeFileSync(path, "old");
    chmodSync(path, 0o644);
    const store = createFileSecretStore(path, chmodRestrict);

    await store.setApiKey(CANARY);

    expect(statSync(path).mode & 0o077).toBe(0);
  });
});
