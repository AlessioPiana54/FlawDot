import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LockBusyError, withFileLock } from "../src/secrets/file-lock.js";
import { useFolders } from "./secrets.support.js";

// The lock that keeps two processes from making the same thing at once (the first key, the save of a login). It is a file
// made with `wx`; the token inside tells the lock of this call from the lock of another process that took it over.
const newFolder = useFolders();
const options = { timeoutMs: 400, staleMs: 45_000 };
const nap = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("withFileLock", () => {
  it("holds the lock while the work runs, gives what the work gives, and removes the lock", async () => {
    const lock = join(newFolder(), "thing.lock");
    const seen: boolean[] = [];

    const result = await withFileLock(lock, options, () => {
      seen.push(existsSync(lock));
      return Promise.resolve("done");
    });

    expect(result).toBe("done");
    expect(seen).toEqual([true]);
    expect(existsSync(lock)).toBe(false);
  });

  it("makes the folder of the lock when it is not there", async () => {
    const lock = join(newFolder(), "not", "yet", "thing.lock");
    await withFileLock(lock, options, () => Promise.resolve());
    expect(existsSync(lock)).toBe(false);
  });

  it("removes the lock, and passes the error on, when the work fails", async () => {
    const lock = join(newFolder(), "thing.lock");
    await expect(
      withFileLock(lock, options, () => Promise.reject(new Error("the work failed"))),
    ).rejects.toThrow("the work failed");
    expect(existsSync(lock)).toBe(false);
  });

  it("lets one run at a time: the second waits for the first", async () => {
    const lock = join(newFolder(), "thing.lock");
    let inside = 0;
    let most = 0;
    const work = async (): Promise<void> => {
      inside += 1;
      most = Math.max(most, inside);
      await nap(60);
      inside -= 1;
    };

    await Promise.all([
      withFileLock(lock, { ...options, timeoutMs: 5000 }, work),
      withFileLock(lock, { ...options, timeoutMs: 5000 }, work),
      withFileLock(lock, { ...options, timeoutMs: 5000 }, work),
    ]);

    expect(most).toBe(1);
  });

  it("says it is busy, and leaves the lock of the other alone, when the wait is over", async () => {
    const lock = join(newFolder(), "thing.lock");
    writeFileSync(lock, "theirs");

    await expect(
      withFileLock(lock, { ...options, timeoutMs: 100 }, () => Promise.resolve()),
    ).rejects.toBeInstanceOf(LockBusyError);
    expect(readFileSync(lock, "utf8")).toBe("theirs");
  });

  it("takes over a lock that is old, and removes its own at the end", async () => {
    const lock = join(newFolder(), "thing.lock");
    writeFileSync(lock, "gone");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);

    await withFileLock(lock, options, () => Promise.resolve());

    expect(existsSync(lock)).toBe(false);
  });

  it("lets only one of two that find an old lock take it: they never run together", async () => {
    const folder = newFolder();
    const lock = join(folder, "thing.lock");
    writeFileSync(lock, "gone");
    const old = new Date(Date.now() - 60_000);
    utimesSync(lock, old, old);
    let inside = 0;
    let most = 0;
    const work = async (): Promise<void> => {
      inside += 1;
      most = Math.max(most, inside);
      await nap(40);
      inside -= 1;
    };

    await Promise.all([
      withFileLock(lock, { ...options, timeoutMs: 5000 }, work),
      withFileLock(lock, { ...options, timeoutMs: 5000 }, work),
    ]);

    expect(most).toBe(1);
    expect(existsSync(lock)).toBe(false);
  });

  it("does not remove a lock that another process made after taking ours over", async () => {
    const lock = join(newFolder(), "thing.lock");

    await withFileLock(lock, options, () => {
      writeFileSync(lock, "the-lock-of-another-process");
      return Promise.resolve();
    });

    expect(readFileSync(lock, "utf8")).toBe("the-lock-of-another-process");
  });

  it("passes on what the system says when the lock cannot be made at all, and that is not 'busy'", async () => {
    const folder = newFolder();
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "afile"), "x");
    const lock = join(folder, "afile", "thing.lock"); // a folder cannot be made inside a file

    const error = await withFileLock(lock, options, () => Promise.resolve()).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(LockBusyError);
  });
});
