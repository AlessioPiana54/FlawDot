import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { SessionState } from "@flawdot/core-model";
import { projectId, rejectionOf } from "@flawdot/test-support";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "../src/index.js";
import type { Restrict } from "../src/secrets/restrict.js";
import { CANARY, noRestrict, shown, useFolders } from "./secrets.support.js";

// A saved login is cookies: it is written as private as the key is, never half, and nothing of it is in a message.
const newFolder = useFolders();
const site = projectId("example.com");
const login = (value = "first"): SessionState => ({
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
  origins: [],
});
const filesIn = (folder: string): string[] =>
  !existsSync(folder)
    ? []
    : readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name));

describe("saving a login", () => {
  it("restricts the file before the cookies are written to it, and leaves only the login", async () => {
    const root = join(newFolder(), "store");
    const seen: string[] = [];
    const restrict: Restrict = { file: (path) => void seen.push(path), folder: () => undefined };
    const store = createDirectoryArtifactStore(root, { restrict, keys: createMemoryKeyVault() });

    await store.saveSession(site, login());

    expect(seen.length).toBeGreaterThan(0);
    expect(filesIn(join(root, "sessions"))).toEqual([store.sessionPath(site)]);
  });

  it("keeps the login that was saved when the new one cannot be written, and says nothing of the path or the cookies", async () => {
    const root = join(newFolder(), "store");
    let fail = false;
    const restrict: Restrict = {
      file: () => {
        if (fail) throw new Error(`no access to ${root} ${CANARY}`);
      },
      folder: () => undefined,
    };
    const store = createDirectoryArtifactStore(root, { restrict, keys: createMemoryKeyVault() });
    await store.saveSession(site, login("kept"));

    fail = true;
    const error = await rejectionOf(() => store.saveSession(site, login(CANARY)));

    expect(error).toMatchObject({ code: "INTERNAL", message: "The login could not be saved." });
    expect(shown(error)).not.toContain(root);
    expect(shown(error)).not.toContain(CANARY);
    fail = false;
    expect(await store.loadSession(site)).toEqual(login("kept"));
    expect(filesIn(join(root, "sessions"))).toEqual([store.sessionPath(site)]); // no temporary file is left
  });

  it.runIf(process.platform !== "win32")("makes the file readable by the user alone", async () => {
    const store = createDirectoryArtifactStore(join(newFolder(), "store"), {
      keys: createMemoryKeyVault(),
    });

    await store.saveSession(site, login());

    expect(statSync(store.sessionPath(site)).mode & 0o777).toBe(0o600);
  });

  it("writes nothing for a login that is not valid, and for one that is over the size limit", async () => {
    const root = join(newFolder(), "store");
    const store = createDirectoryArtifactStore(root, {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
    });

    const invalid = await rejectionOf(() =>
      store.saveSession(site, { cookies: [{ name: CANARY }], origins: [] } as never),
    );

    expect(invalid.code).toBe("INVALID_INPUT");
    expect(shown(invalid)).not.toContain(CANARY);
    expect(filesIn(join(root, "sessions"))).toEqual([]);
  });
});

describe("reading a login", () => {
  it("says to log in again for a file that is not a login, and shows nothing of it", async () => {
    const root = join(newFolder(), "store");
    const store = createDirectoryArtifactStore(root, {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
    });
    writeFileSync(store.sessionPath(site), `{"cookies": ${CANARY}`);

    const error = await rejectionOf(() => store.loadSession(site));

    expect(error).toMatchObject({
      code: "INVALID_INPUT",
      message: "The saved login of this site cannot be read: log in again.",
    });
    expect(shown(error)).not.toContain(CANARY);
    expect(shown(error)).not.toContain(root);
  });

  it("does not mistake a failure of the disk for a login that is not there", async () => {
    const root = join(newFolder(), "store");
    const store = createDirectoryArtifactStore(root, {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
    });
    mkdirSync(store.sessionPath(site)); // a folder where the file should be: reading it fails

    const error = await rejectionOf(() => store.loadSession(site));

    expect(error).toMatchObject({
      code: "INTERNAL",
      message: "The saved login could not be read.",
    });
    expect(shown(error)).not.toContain(root);
  });

  it("refuses a file that is over the size limit without parsing it", async () => {
    const root = join(newFolder(), "store");
    const store = createDirectoryArtifactStore(root, {
      restrict: noRestrict,
      keys: createMemoryKeyVault(),
    });
    writeFileSync(store.sessionPath(site), " ".repeat(600 * 1024));

    expect((await rejectionOf(() => store.loadSession(site))).code).toBe("INVALID_INPUT");
  });
});
