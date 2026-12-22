import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { projectId } from "@flawdot/test-support";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "../src/index.js";
import type { Restrict } from "../src/secrets/restrict.js";
import { CANARY, shown, useFolders } from "./secrets.support.js";

// These tests start child processes (`node`, `git`, `icacls`), and starting one takes seconds when every core is busy
// with the browser tests of a full `check:task`. Measured in such a run: the slowest case took 16 s in a loaded run (the real `icacls` of Windows), the default limit
// is 5 s. 30 s is twice the worst case seen, so a slow machine does not fail a test that only waits for a process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// The session of a login holds cookies: the folder that it is written in is private to the user. On Windows a file takes the
// access list of its folder, so the folder is restricted before the file exists, and the file is private from its first byte.
const newFolder = useFolders();

function recorder() {
  const seen: { folder: string; existed: boolean }[] = [];
  const restrict: Restrict = {
    file: () => undefined,
    folder: (path) => void seen.push({ folder: path, existed: existsSync(path) }),
  };
  return { seen, restrict };
}

describe("the folder of a login session", () => {
  it("is restricted when its path is handed out, once for each project, and made before it is restricted", () => {
    const root = join(newFolder(), "store");
    const { seen, restrict } = recorder();
    const store = createDirectoryArtifactStore(root, { restrict, keys: createMemoryKeyVault() });

    store.sessionPath(projectId("example.com"));
    store.sessionPath(projectId("example.com")); // the same project again: nothing more to do
    store.sessionPath(projectId("other.example"));

    expect(seen).toEqual([
      { folder: join(root, "sessions", "project-example.com"), existed: true },
      { folder: join(root, "sessions", "project-other.example"), existed: true },
    ]);
  });

  it("is not handed out when it cannot be made private, and says nothing of the path", () => {
    const root = join(newFolder(), "store");
    let fail = true;
    const store = createDirectoryArtifactStore(root, {
      keys: createMemoryKeyVault(),
      restrict: {
        file: () => undefined,
        folder: () => {
          if (fail) {
            throw new Error(`icacls said no to ${root} ${CANARY}`);
          }
        },
      },
    });

    let caught: unknown;
    try {
      store.sessionPath(projectId("example.com"));
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({
      code: "INTERNAL",
      message: "The session folder could not be made private",
    });
    expect(shown(caught)).not.toContain(root);
    expect(shown(caught)).not.toContain(CANARY);

    fail = false; // a failure is not remembered: the next call tries again
    expect(store.sessionPath(projectId("example.com"))).toBe(
      join(root, "sessions", "project-example.com", "storage-state.json"),
    );
  });

  it("is not restricted for the files of a run, which hold pictures and not cookies", () => {
    const root = join(newFolder(), "store");
    const { seen, restrict } = recorder();
    const store = createDirectoryArtifactStore(root, { restrict, keys: createMemoryKeyVault() });

    store.pathFor("01ARZ3NDEKTSV4RRFFQ69G5FAV" as never, "screenshot", "home__desktop");

    expect(seen).toEqual([]);
  });
});

describe("on this system, for real", () => {
  const windows = it.runIf(process.platform === "win32");

  windows("gives the file of the cookies, written later, the user alone", () => {
    const root = join(newFolder(), "store");
    const store = createDirectoryArtifactStore(root, { keys: createMemoryKeyVault() }); // the real restrict, as the program uses it

    const path = store.sessionPath(projectId("example.com"));
    writeFileSync(path, '{"cookies":[]}'); // an ordinary write, as Playwright does

    const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
    const entries = (target: string): string[] =>
      execFileSync(join(system32, "icacls.exe"), [target], { encoding: "utf8" })
        .split(/\r?\n/)
        .filter((line) => /\([A-Z,]+\)/.test(line));
    expect(entries(join(path, "..")), JSON.stringify(entries(join(path, "..")))).toHaveLength(1); // the user, and no one else
    expect(entries(path), JSON.stringify(entries(path))).toHaveLength(1); // so there was never a moment when another user could open it
  });
});
