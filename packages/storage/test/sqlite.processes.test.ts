import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { defaultSettings } from "@flawdot/core-model";
import { openDatabase } from "../src/sqlite/db.js";
import { MIGRATIONS, readVersion } from "../src/sqlite/migrations.js";
import { holdLock, useSqliteHomes } from "./sqlite.support.js";

// These tests start child processes (`node`, `git`, `icacls`), and starting one takes seconds when every core is busy
// with the browser tests of a full `check:task`. Measured in such a run: the slowest case took 1.4 s alone, and 16 s in an earlier loaded run, the default limit
// is 5 s. 30 s is twice the worst case seen, so a slow machine does not fail a test that only waits for a process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// Two processes, as the web app and the MCP server are. The driver is synchronous, so a lock that another
// connection of this process held could never make a call wait: here the lock is held by a process of its own.
const { newHome, open } = useSqliteHomes();

describe("another process holds the file", () => {
  it("a write waits for its lock, and then reads what that process wrote (BEGIN IMMEDIATE)", async () => {
    const home = newHome();
    const storage = open(home);
    const file = join(home, "flawdot.db");
    const theirs = JSON.stringify({ ...defaultSettings(), aiTier: "economy" });
    const lock = await holdLock(
      file,
      "BEGIN IMMEDIATE",
      500,
      `INSERT INTO settings(id, data_json) VALUES (1, '${theirs}')
       ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json`,
    );
    const started = Date.now();
    // If the transaction began without taking the lock, it would read the old settings, wait, and then fail at once
    // for a snapshot that another process has changed.
    const settings = await storage.settings.update({ defaultLanguage: "it" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(300);
    expect(settings).toMatchObject({ defaultLanguage: "it", aiTier: "economy" });
    await lock.released;
    expect(await storage.settings.get()).toEqual(settings);
  });

  it("gives up on a lock that is held longer than the timeout: INTERNAL and retryable", async () => {
    const home = newHome();
    const storage = open(home, 100);
    const lock = await holdLock(join(home, "flawdot.db"), "BEGIN IMMEDIATE", 700);
    const error = await storage.settings.update({ defaultLanguage: "it" }).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "INTERNAL",
      retryable: true,
      message: "The database is busy: try again",
    });
    await lock.released;
    expect((await storage.settings.update({ defaultLanguage: "it" })).defaultLanguage).toBe("it");
  });
});

describe("opening while another process holds the file", () => {
  it("is tried again when the first answer is busy, and succeeds once the lock is gone", async () => {
    const home = newHome();
    open(home).close(); // the file exists and is migrated
    const file = join(home, "flawdot.db");
    const lock = await holdLock(file, "BEGIN IMMEDIATE", 400);
    const started = Date.now();
    // A timeout of 50 ms: one attempt cannot outwait the lock, so only the retries can open it.
    const db = openDatabase(file, { busyTimeoutMs: 50 });
    try {
      expect(Date.now() - started).toBeGreaterThanOrEqual(250);
      expect(readVersion(db)).toBe(MIGRATIONS.length);
    } finally {
      db.close();
    }
    await lock.released;
  });

  it("gives up with INTERNAL and retryable when the lock outlasts every attempt", async () => {
    const home = newHome();
    open(home).close();
    const file = join(home, "flawdot.db");
    // The lock is held until the test lets go of it: the attempts to open take as long as the machine makes them take,
    // and a lock with a time of its own could be gone before the last one.
    const lock = await holdLock(file, "BEGIN IMMEDIATE", 60_000);
    try {
      expect(() => openDatabase(file, { busyTimeoutMs: 1 })).toThrow(
        expect.objectContaining({ code: "INTERNAL", retryable: true }),
      );
    } finally {
      lock.release();
      await lock.released;
    }
  }, 10000);
});
