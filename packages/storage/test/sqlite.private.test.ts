import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { ManualClock, makeRun } from "@flawdot/test-support";
import { createSqliteStorage } from "../src/index.js";
import { openDatabase } from "../src/sqlite/db.js";
import type { Restrict } from "../src/secrets/restrict.js";
import { useSqliteHomes } from "./sqlite.support.js";

// These tests start child processes (`node`, `git`, `icacls`), and starting one takes seconds when every core is busy
// with the browser tests of a full `check:task`. Measured in such a run: the file took 3.9 s for 9 cases, the default limit is 5 s.
// 30 s is more than twice the worst case seen, so a slow machine does not fail a test that only waits for a process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// The database holds the pages that were checked and what was found on them. On Windows a file takes the access list of
// its folder, and SQLite makes `-wal` and `-shm` itself, so the three files are made, empty, and restricted before it opens.
const { newHome } = useSqliteHomes();
const FILES = ["flawdot.db", "flawdot.db-wal", "flawdot.db-shm"];

function recorder() {
  const seen: { name: string; exists: boolean; size: number }[] = [];
  const restrict: Restrict = {
    folder: () => undefined,
    file: (path) =>
      void seen.push({
        name: path.slice(path.lastIndexOf("flawdot.db")),
        exists: existsSync(path),
        size: existsSync(path) ? statSync(path).size : -1,
      }),
  };
  return { seen, restrict };
}

describe("making the database files private", () => {
  it("restricts the file and its two side files, empty and before SQLite opens them", () => {
    const folder = newHome();
    const { seen, restrict } = recorder();

    const db = openDatabase(join(folder, "flawdot.db"), { restrict });
    try {
      expect(seen).toEqual(FILES.map((name) => ({ name, exists: true, size: 0 })));
      // and the database works with files that were already there
      expect(db.prepare("PRAGMA journal_mode").get()).toMatchObject({ journal_mode: "wal" });
      db.exec("INSERT INTO projects(id, origin, created_at) VALUES ('p', 'http://p', 't')");
      expect(db.prepare("SELECT count(*) AS n FROM projects").get()).toMatchObject({ n: 1 });
    } finally {
      db.close();
    }
  });

  it("does it at every open: a clean close removes the two side files", () => {
    const folder = newHome();
    const { seen, restrict } = recorder();
    const file = join(folder, "flawdot.db");

    openDatabase(file, { restrict }).close();
    openDatabase(file, { restrict }).close();

    expect(seen.map((event) => event.name)).toEqual([...FILES, ...FILES]);
  });

  it("does not open the database when it cannot, and says nothing of the path", () => {
    const folder = newHome();
    const file = join(folder, "flawdot.db");
    const failing: Restrict = {
      folder: () => undefined,
      file: () => {
        throw new Error(`icacls said no to ${file}`);
      },
    };

    let caught: unknown;
    try {
      openDatabase(file, { restrict: failing });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(FlawDotError);
    expect(caught).toMatchObject({
      code: "INTERNAL",
      message: "The database file could not be made private",
    });
    expect(String(caught)).not.toContain(folder);
    expect(existsSync(`${file}-wal`) && statSync(`${file}-wal`).size > 0).toBe(false); // nothing was written
  });

  it("is not done when no restrict is given: the mode at creation is all that POSIX needs", () => {
    const folder = newHome();
    const file = join(folder, "flawdot.db");

    openDatabase(file).close();

    expect(existsSync(file)).toBe(true);
  });
});

describe("making the data folder private", () => {
  const clock = new ManualClock();

  it("restricts a folder it makes, before the database is made in it", () => {
    const home = join(newHome(), "made-here");
    const seen: string[] = [];
    const restrict: Restrict = {
      folder: (path) =>
        void seen.push(`folder ${existsSync(join(path, "flawdot.db")) ? "late" : "first"}`),
      file: (path) => void seen.push(`file ${path.slice(path.lastIndexOf("flawdot.db"))}`),
    };

    createSqliteStorage({ home, clock, restrict }).close();

    expect(seen).toEqual(["folder first", ...FILES.map((name) => `file ${name}`)]);
  });

  it("does not touch a folder that was there", () => {
    const home = newHome();
    const seen: string[] = [];
    const restrict: Restrict = {
      folder: (path) => void seen.push(path),
      file: () => undefined,
    };

    createSqliteStorage({ home, clock, restrict }).close();
    createSqliteStorage({ home, clock, restrict }).close();

    expect(seen).toEqual([]);
  });

  it("does not make the database when the folder cannot be made private, and says nothing of the path", () => {
    const home = join(newHome(), "made-here");
    const failing: Restrict = {
      folder: () => {
        throw new Error(`icacls said no to ${home}`);
      },
      file: () => undefined,
    };

    let caught: unknown;
    try {
      createSqliteStorage({ home, clock, restrict: failing });
    } catch (error) {
      caught = error;
    }

    expect(caught).toMatchObject({
      code: "INTERNAL",
      message: "The data folder could not be made private",
    });
    expect(String(caught)).not.toContain(home);
    expect(existsSync(join(home, "flawdot.db"))).toBe(false);
  });
});

describe("on this system, for real", () => {
  const windows = it.runIf(process.platform === "win32");

  windows("leaves a data folder that it makes to the user alone, and what is made in it", () => {
    const home = join(newHome(), "made-here");
    const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
    const entries = (target: string): string[] =>
      execFileSync(join(system32, "icacls.exe"), [target], { encoding: "utf8" })
        .split(/\r?\n/)
        .filter((line) => /\([A-Z,]+\)/.test(line));

    createSqliteStorage({ home, clock: new ManualClock() }).close();

    expect(entries(home), JSON.stringify(entries(home))).toHaveLength(1);
  });

  windows(
    "leaves the user as the only one with access to the database and to its side files, at every open",
    async () => {
      const folder = newHome();
      const system32 = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
      const entries = (name: string): string[] =>
        execFileSync(join(system32, "icacls.exe"), [join(folder, name)], { encoding: "utf8" })
          .split(/\r?\n/)
          .filter((line) => /\([A-Z,]+\)/.test(line));

      for (let round = 0; round < 2; round += 1) {
        // the real restrict, as the program uses it, and a storage that is used
        const storage = createSqliteStorage({ home: folder, clock: new ManualClock() });
        try {
          await storage.projects.getOrCreate("https://example.com");
          await storage.runs.save(makeRun());
          for (const name of FILES) {
            expect(existsSync(join(folder, name)), `${name} in round ${String(round)}`).toBe(true);
            expect(
              entries(name),
              `${name} in round ${String(round)}: ${JSON.stringify(entries(name))}`,
            ).toHaveLength(1);
          }
        } finally {
          storage.close(); // the side files go: the second round makes them again
        }
      }
    },
    60000,
  );
});
