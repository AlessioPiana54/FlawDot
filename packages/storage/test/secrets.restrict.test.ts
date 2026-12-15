import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createFileSecretStore } from "../src/secrets/file.js";
import { createRestrict } from "../src/secrets/restrict.js";
import { CANARY, shown, useFolders } from "./secrets.support.js";

// These tests start child processes (`node`, `git`, `icacls`), and starting one takes seconds when every core is busy
// with the browser tests of a full `check:task`. Measured in such a run: the real `icacls` case timed out at 5 s once in a loaded run (6.6 s), the default limit is 5 s.
// 30 s is more than twice the worst case seen, so a slow machine does not fail a test that only waits for a process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const newFolder = useFolders();
const SID = "S-1-5-21-111-222-333-1001";
const FOLDER = "C:\\data\\.writing";
const WHOAMI = `"DOMAIN\\someone","${SID}"\r\n`;
const ROOT = "C:\\Windows";

interface Call {
  file: string;
  args: readonly string[];
  options: object;
}

/** A stand-in for `execFileSync` that records what it is asked, and answers `whoami` with `answer`. */
function recorder(answer: string = WHOAMI, fail?: (call: Call) => boolean) {
  const calls: Call[] = [];
  const run = (file: string, args: readonly string[], options: object): string => {
    const call = { file, args, options };
    calls.push(call);
    if (fail?.(call) === true) {
      throw new Error(`the tool said ${CANARY} for C:\\the\\path\\of\\the\\file`);
    }
    return file.endsWith("whoami.exe") ? answer : "";
  };
  return { calls, exec: run as never };
}

describe("making a file private on Windows", () => {
  it("runs icacls of the system folder, with the SID and the path as separate arguments, and no shell", () => {
    const { calls, exec } = recorder();
    const restrict = createRestrict({ platform: "win32", env: { SystemRoot: ROOT }, exec });

    restrict.file('C:\\Users\\Some One\\.flawdot\\it\'s a "file" & more');

    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      file: join(ROOT, "System32", "whoami.exe"),
      args: ["/user", "/fo", "csv", "/nh"],
    });
    expect(calls[1]).toMatchObject({
      file: join(ROOT, "System32", "icacls.exe"),
      args: [
        'C:\\Users\\Some One\\.flawdot\\it\'s a "file" & more',
        "/inheritance:r",
        "/grant:r",
        `*${SID}:(F)`,
        "/remove:g",
        "*S-1-5-18",
        "*S-1-5-32-544",
      ],
    });
    for (const call of calls) {
      expect(call.options).toEqual({ windowsHide: true, encoding: "utf8", timeout: 30_000 }); // no `shell`
    }
  });

  it("gives a folder the right for what is made in it too, and removes the inheritance", () => {
    const { calls, exec } = recorder();
    const restrict = createRestrict({ platform: "win32", env: { SystemRoot: ROOT }, exec });

    restrict.folder(FOLDER);

    expect(calls[1]).toMatchObject({
      file: join(ROOT, "System32", "icacls.exe"),
      args: [
        FOLDER,
        "/inheritance:r",
        "/grant:r",
        `*${SID}:(OI)(CI)(F)`,
        "/remove:g",
        "*S-1-5-18",
        "*S-1-5-32-544",
      ],
    });
  });

  it("fails for a folder as it does for a file, and says nothing else", () => {
    const { exec } = recorder(WHOAMI, (call) => call.file.endsWith("icacls.exe"));
    const restrict = createRestrict({ platform: "win32", env: { SystemRoot: ROOT }, exec });

    expect(() => restrict.folder(FOLDER)).toThrow(
      expect.objectContaining({
        code: "INTERNAL",
        message: "The key file could not be made private",
      }),
    );
  });

  it("asks who the user is once, not for every file", () => {
    const { calls, exec } = recorder();
    const restrict = createRestrict({ platform: "win32", env: { SystemRoot: ROOT }, exec });

    restrict.file("C:\\one");
    restrict.file("C:\\two");

    expect(calls.filter((call) => call.file.endsWith("whoami.exe"))).toHaveLength(1);
    expect(calls.filter((call) => call.file.endsWith("icacls.exe"))).toHaveLength(2);
  });

  it.each([
    ["no SystemRoot", {}, WHOAMI],
    ["a SystemRoot that is not an absolute path", { SystemRoot: "Windows" }, WHOAMI],
    [
      "an answer of whoami that has no SID",
      { SystemRoot: ROOT },
      '"DOMAIN\\someone","nonsense"\r\n',
    ],
    ["an answer of whoami that is empty", { SystemRoot: ROOT }, ""],
    ["a SID with something after it", { SystemRoot: ROOT }, `"x","${SID}; calc"\r\n`],
  ])("fails, and says nothing else, for %s", (_label, env, answer) => {
    const { calls, exec } = recorder(answer);
    const restrict = createRestrict({ platform: "win32", env, exec });

    expect(() => restrict.file("C:\\file")).toThrow(
      expect.objectContaining({
        code: "INTERNAL",
        message: "The key file could not be made private",
      }),
    );
    expect(calls.some((call) => call.file.endsWith("icacls.exe"))).toBe(false); // nothing was granted
  });

  it("fails, and does not forward what the tool said, when icacls fails", () => {
    const { exec } = recorder(WHOAMI, (call) => call.file.endsWith("icacls.exe"));
    const restrict = createRestrict({ platform: "win32", env: { SystemRoot: ROOT }, exec });

    let caught: unknown;
    try {
      restrict.file("C:\\file");
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      code: "INTERNAL",
      message: "The key file could not be made private",
    });
    expect(shown(caught)).not.toContain(CANARY);
    expect(shown(caught)).not.toContain("the\\path");
    expect((caught as Error).cause).toBeUndefined();
  });
});

describe("making a file private where there are modes", () => {
  const posix = it.skipIf(process.platform === "win32");

  posix("sets the mode 0600", () => {
    const path = join(newFolder(), "file");
    writeFileSync(path, "x");
    chmodSync(path, 0o644);

    createRestrict({ platform: "linux" }).file(path);

    expect(statSync(path).mode & 0o777).toBe(0o600);
  });

  posix("sets the mode 0700 on a folder", () => {
    const folder = join(newFolder(), "sub");
    mkdirSync(folder);

    createRestrict({ platform: "linux" }).folder(folder);

    expect(statSync(folder).mode & 0o777).toBe(0o700);
  });

  it("fails with the fixed message when the file is not there", () => {
    const missing = join(newFolder(), "missing");

    expect(() => createRestrict({ platform: "linux" }).file(missing)).toThrow(
      expect.objectContaining({ message: "The key file could not be made private" }),
    );
  });
});

describe("on this system, for real", () => {
  const windows = it.runIf(process.platform === "win32");

  windows(
    "leaves the user as the only one who can read the file, with nothing inherited, and the key still readable",
    async () => {
      const folder = newFolder();
      const path = join(folder, "secret");
      const store = createFileSecretStore(path); // the real restrict, as the factory uses it

      await store.setApiKey(CANARY);
      await store.setApiKey(`${CANARY}-again`); // the rename over an existing file keeps it private

      const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
      const listed = execFileSync(join(system32, "icacls.exe"), [path], { encoding: "utf8" });
      const entries = listed.split(/\r?\n/).filter((line) => /\([A-Z,]+\)/.test(line));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toContain("(F)");
      expect(listed).not.toContain("(I)"); // nothing inherited
      expect(await store.getApiKey()).toBe(`${CANARY}-again`);
    },
  );

  windows(
    "makes a file that is made in the folder of the temporary files private from its first moment",
    async () => {
      const folder = newFolder();
      const path = join(folder, "secret");
      await createFileSecretStore(path).setApiKey(CANARY); // makes the folder, restricted

      const born = join(folder, ".writing", "born-here.tmp");
      writeFileSync(born, "x"); // an ordinary file: it takes the access list of its folder, with no icacls of its own

      const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
      const listed = (target: string) =>
        execFileSync(join(system32, "icacls.exe"), [target], { encoding: "utf8" })
          .split(/\r?\n/)
          .filter((line) => /\([A-Z,]+\)/.test(line));
      expect(
        listed(join(folder, ".writing")),
        JSON.stringify(listed(join(folder, ".writing"))),
      ).toHaveLength(1); // the user, and no one else
      expect(listed(born), JSON.stringify(listed(born))).toHaveLength(1); // so there was never a moment when another user could open it
    },
  );
});
