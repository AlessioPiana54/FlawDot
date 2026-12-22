import { statSync, writeFileSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { openDatabase, requireRow } from "../src/sqlite/db.js";
import { wrapSqliteError } from "../src/sqlite/errors.js";
import {
  MIGRATIONS,
  assertMigrationList,
  migrate,
  readVersion,
  type Migration,
} from "../src/sqlite/migrations.js";
import { tx } from "../src/sqlite/tx.js";
import { useSqliteHomes } from "./sqlite.support.js";

const { newHome } = useSqliteHomes();
const home = (): string => join(newHome(), "flawdot.db");

const rejection = (work: () => unknown): FlawDotError => {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(FlawDotError);
    return error as FlawDotError;
  }
  throw new Error("expected a FlawDotError");
};

describe("openDatabase", () => {
  it("opens in WAL mode with foreign keys on and the busy timeout asked for", () => {
    const db = openDatabase(home(), { busyTimeoutMs: 321 });
    expect(db.prepare("PRAGMA journal_mode").get()).toMatchObject({ journal_mode: "wal" });
    expect(db.prepare("PRAGMA foreign_keys").get()).toMatchObject({ foreign_keys: 1 });
    expect(db.prepare("PRAGMA busy_timeout").get()).toMatchObject({ timeout: 321 });
    db.close();
  });

  it("migrates a new file to the latest version, as STRICT tables", () => {
    const db = openDatabase(home());
    expect(readVersion(db)).toBe(MIGRATIONS.length);
    const tables = db.prepare("PRAGMA table_list").all() as { name: string; strict: number }[];
    const all = tables.filter((t) => !t.name.startsWith("sqlite_"));
    // The table of the requests to stop a run (version 3) is checked on its own, below.
    const mine = all.filter((t) => t.name !== "cancel_requests");
    expect(all.map((t) => t.name)).toContain("cancel_requests");
    expect(mine.map((t) => t.name).sort()).toEqual([
      "finding_states",
      "findings",
      "projects",
      "runs",
      "settings",
    ]);
    expect(mine.every((t) => t.strict === 1)).toBe(true);
    expect(all.every((t) => t.strict === 1)).toBe(true);
    db.close();
  });

  it("does not migrate again when the file is opened again", () => {
    const file = home();
    openDatabase(file).close();
    let ran = 0;
    const spy: Migration = { version: 1, name: "spy", up: () => void (ran += 1) };
    // As many as the real list, so that the file is not newer than the list.
    const spies = MIGRATIONS.map((migration) => ({ ...spy, version: migration.version }));
    openDatabase(file, { migrations: spies }).close();
    expect(ran).toBe(0);
  });

  it("rejects a file that is not a database without telling its path", () => {
    const file = home();
    writeFileSync(file, "this is not a database, it is only text ".repeat(50));
    const error = rejection(() => openDatabase(file));
    expect(error.code).toBe("INTERNAL");
    expect(error.message).not.toContain(file);
  });

  it("refuses a database made by a newer FlawDot and leaves the file as it was", () => {
    const file = home();
    const first = openDatabase(file);
    first.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
    first.close();
    const error = rejection(() => openDatabase(file));
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toContain("newer");
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    const plain = new DatabaseSync(file);
    expect(plain.prepare("PRAGMA user_version").get()).toMatchObject({
      user_version: MIGRATIONS.length + 1,
    });
    plain.close();
  });
});

describe("migrate", () => {
  const v1: Migration = {
    version: 1,
    name: "one",
    up: (db) => db.exec("CREATE TABLE a (x TEXT) STRICT"),
  };

  it("applies a later migration on top of an older database and keeps its rows", () => {
    const file = home();
    const first = openDatabase(file, { migrations: [v1] });
    first.exec("INSERT INTO a(x) VALUES ('kept')");
    first.close();
    const v2: Migration = {
      version: 2,
      name: "two",
      up: (db) => db.exec("ALTER TABLE a ADD COLUMN y TEXT"),
    };
    const second = openDatabase(file, { migrations: [v1, v2] });
    expect(readVersion(second)).toBe(2);
    expect(second.prepare("SELECT x, y FROM a").all()).toEqual([{ x: "kept", y: null }]);
    second.close();
  });

  it("rolls a failing migration back whole: no half-made table, the version stays", () => {
    const file = home();
    openDatabase(file, { migrations: [v1] }).close();
    const broken: Migration = {
      version: 2,
      name: "broken",
      up: (db) => {
        db.exec("CREATE TABLE half (x TEXT) STRICT");
        throw new Error("boom with /secret/path");
      },
    };
    const error = rejection(() => openDatabase(file, { migrations: [v1, broken] }));
    expect(error.code).toBe("INTERNAL");
    expect(error.message).toBe("Migration 2 failed");
    expect(error.message).not.toContain("secret");
    const after = openDatabase(file, { migrations: [v1] });
    expect(readVersion(after)).toBe(1);
    expect(after.prepare("SELECT name FROM sqlite_master WHERE name = 'half'").all()).toEqual([]);
    after.close();
  });

  it("is safe to run twice on one connection", () => {
    const db = openDatabase(home(), { migrations: [v1] });
    migrate(db, [v1]);
    expect(readVersion(db)).toBe(1);
    db.close();
  });
});

describe("assertMigrationList", () => {
  const m = (n: number): Migration => ({ version: n, name: `m${n}`, up: () => undefined });
  it("accepts versions 1..n in order", () => {
    expect(() => assertMigrationList([m(1), m(2), m(3)])).not.toThrow();
    expect(() => assertMigrationList([])).not.toThrow();
  });
  it.each([
    ["a gap", [m(1), m(3)]],
    ["a repeat", [m(1), m(1)]],
    ["a wrong order", [m(2), m(1)]],
    ["a list that does not start at 1", [m(2)]],
  ])("rejects %s", (_label, list) => {
    expect(() => assertMigrationList(list)).toThrow(/migration/i);
  });
});

describe("tx", () => {
  it("commits the work and returns its result", () => {
    const db = openDatabase(home());
    expect(tx(db, () => 7)).toBe(7);
    expect(db.isTransaction).toBe(false);
    db.close();
  });

  it("rolls back and rethrows a FlawDotError unchanged", () => {
    const db = openDatabase(home());
    const original = new FlawDotError("INVALID_INPUT", "nope");
    let caught: unknown;
    try {
      tx(db, () => {
        db.exec("INSERT INTO settings(id, data_json) VALUES (1, '{}')");
        throw original;
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBe(original);
    expect(db.prepare("SELECT count(*) AS n FROM settings").get()).toMatchObject({ n: 0 });
    expect(db.isTransaction).toBe(false);
    db.close();
  });

  it("turns a driver error into INTERNAL without the SQL or the text of the driver", () => {
    const db = openDatabase(home());
    const error = rejection(() => tx(db, () => db.exec("INSERT INTO nowhere VALUES (1)")));
    expect(error.code).toBe("INTERNAL");
    expect(error.message).not.toContain("nowhere");
    db.close();
  });
});

describe("wrapSqliteError", () => {
  const driver = (errcode: number): Error =>
    Object.assign(new Error("raw /path/x.db text"), { errcode });
  it.each([
    [5, true, "busy"],
    [6, true, "busy"],
    [11, false, "damaged"],
    [26, false, "damaged"],
    [14, false, "cannot be read or written"],
    [10, false, "cannot be read or written"],
    [13, false, "cannot be read or written"],
    [8, false, "cannot be read or written"],
    [19, false, "rule"],
    [1, false, "Database error"],
  ])("maps the SQLite code %i (retryable %s)", (code, retryable, text) => {
    const error = wrapSqliteError(driver(code));
    expect(error.code).toBe("INTERNAL");
    expect(error.retryable).toBe(retryable);
    expect(error.message).toContain(text);
    expect(error.message).not.toContain("/path");
  });

  it("uses the low byte of an extended code (3091 is a constraint)", () => {
    expect(wrapSqliteError(driver(3091)).message).toContain("rule");
  });

  it("says the database is closed when the driver says it is not open", () => {
    const closed = Object.assign(new Error("database is not open"), { code: "ERR_INVALID_STATE" });
    expect(wrapSqliteError(closed).message).toBe("The database is closed");
  });

  it("passes a FlawDotError through and wraps anything else as INTERNAL", () => {
    const own = new FlawDotError("INVALID_INPUT", "x");
    expect(wrapSqliteError(own)).toBe(own);
    expect(wrapSqliteError("text").message).toBe("Database error");
  });
});

describe("tx when the rollback itself fails", () => {
  it("rethrows the error that made it roll back, not the one of the rollback", () => {
    const stub = {
      isTransaction: true,
      exec: (sql: string) => {
        if (sql === "ROLLBACK") {
          throw new Error("the rollback failed");
        }
      },
    } as unknown as DatabaseSync;
    const original = new FlawDotError("INVALID_INPUT", "the real reason");
    expect(() =>
      tx(stub, () => {
        throw original;
      }),
    ).toThrow(original);
  });

  it("does not roll back a transaction that SQLite already ended", () => {
    const calls: string[] = [];
    const stub = {
      isTransaction: false,
      exec: (sql: string) => void calls.push(sql),
    } as unknown as DatabaseSync;
    expect(() =>
      tx(stub, () => {
        throw new Error("fails");
      }),
    ).toThrow();
    expect(calls).toEqual(["BEGIN IMMEDIATE"]);
  });
});

describe("requireRow", () => {
  it("says what is not found, with the message it is given, and passes when the row is there", () => {
    const db = openDatabase(home());
    db.exec("INSERT INTO projects(id, origin, created_at) VALUES ('p', 'http://p', 't')");
    expect(() => requireRow(db, "projects", "p", "Project not found")).not.toThrow();
    const error = rejection(() => requireRow(db, "runs", "nope", "Run not found"));
    expect(error).toMatchObject({ code: "INVALID_INPUT", message: "Run not found" });
    db.close();
  });
});

describe("the file of the database", () => {
  it.skipIf(process.platform === "win32")("is for the user only, and so are the WAL files", () => {
    const file = home();
    const db = openDatabase(file);
    db.exec("INSERT INTO projects(id, origin, created_at) VALUES ('p', 'http://p', 't')");
    for (const name of [file, `${file}-wal`, `${file}-shm`]) {
      expect(statSync(name).mode & 0o077).toBe(0);
    }
    db.close();
  });
});
