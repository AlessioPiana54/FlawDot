import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  readPrivateFile,
  renameOver,
  systemRenaming,
  writePrivateFileAtomic,
  type Renaming,
} from "../src/secrets/private-file.js";
import { noRestrict } from "./secrets.support.js";
import { useFolders } from "./secrets.support.js";

// Reading what the user keeps private: nothing is read into memory that is larger than what the caller keeps there.
const newFolder = useFolders();

describe("readPrivateFile with a limit", () => {
  it("reads a file up to the limit, and refuses a longer one with a RangeError", () => {
    const folder = newFolder();
    const file = join(folder, "thing");
    writeFileSync(file, "0123456789");

    expect(readPrivateFile(file, 10)).toBe("0123456789");
    expect(() => readPrivateFile(file, 9)).toThrow(RangeError);
  });

  it("gives null for a file that is not there, whatever the limit", () => {
    expect(readPrivateFile(join(newFolder(), "none"), 10)).toBeNull();
  });

  it("has no limit unless one is given", () => {
    const file = join(newFolder(), "thing");
    writeFileSync(file, "x".repeat(100_000));
    expect(readPrivateFile(file)).toHaveLength(100_000);
  });

  it("does not take a folder for a file", () => {
    const folder = newFolder();
    mkdirSync(join(folder, "sub"));
    expect(() => readPrivateFile(join(folder, "sub"), 10)).toThrow();
  });
});

describe("writePrivateFileAtomic, exclusive", () => {
  it("makes the file when there is none, and leaves no temporary file", () => {
    const folder = newFolder();
    const file = join(folder, "thing");

    writePrivateFileAtomic(file, "first", noRestrict, { exclusive: true });

    expect(readPrivateFile(file)).toBe("first");
    expect(readdirSync(join(folder, ".writing"))).toEqual([]);
  });

  it("leaves the file that is there as it is, with EEXIST, and leaves no temporary file", () => {
    const folder = newFolder();
    const file = join(folder, "thing");
    writePrivateFileAtomic(file, "first", noRestrict, { exclusive: true });

    expect(() => writePrivateFileAtomic(file, "second", noRestrict, { exclusive: true })).toThrow(
      expect.objectContaining({ code: "EEXIST" }) as Error,
    );

    expect(readPrivateFile(file)).toBe("first");
    expect(readdirSync(join(folder, ".writing"))).toEqual([]);
    expect(existsSync(file)).toBe(true);
  });

  it("replaces the file when it is not exclusive, as before", () => {
    const file = join(newFolder(), "thing");
    writePrivateFileAtomic(file, "first", noRestrict);
    writePrivateFileAtomic(file, "second", noRestrict);
    expect(readPrivateFile(file)).toBe("second");
  });
});

// On Windows an antivirus or the indexer holds a file that was just written for a moment, and a rename over it fails with
// EPERM, EACCES or EBUSY: the same rename a moment later works.
describe("a rename that the system refuses for a moment", () => {
  const held = (code: string): Error => Object.assign(new Error(`${code}: held`), { code });

  /** A rename that fails `failures` times with `code`, then renames for real (or keeps failing when `failures` is Infinity). */
  function flaky(failures: number, code = "EPERM"): Renaming & { tries: number; pauses: number[] } {
    const state = {
      tries: 0,
      pauses: [] as number[],
      rename: (from: string, to: string) => {
        state.tries += 1;
        if (state.tries <= failures) {
          throw held(code);
        }
        renameSync(from, to);
      },
      pause: (ms: number) => {
        state.pauses.push(ms);
      },
    };
    return state;
  }

  it("is tried again, and the file is written when it fails twice and then works", () => {
    const folder = newFolder();
    const file = join(folder, "thing");
    writePrivateFileAtomic(file, "first", noRestrict);
    const renaming = flaky(2);

    writePrivateFileAtomic(file, "second", noRestrict, { renaming });

    expect(readPrivateFile(file)).toBe("second");
    expect(renaming.tries).toBe(3);
    expect(renaming.pauses).toEqual([25, 75]);
    expect(readdirSync(join(folder, ".writing"))).toEqual([]);
  });

  it.each(["EPERM", "EACCES", "EBUSY"])("is tried again on %s", (code) => {
    const file = join(newFolder(), "thing");
    const renaming = flaky(1, code);

    writePrivateFileAtomic(file, "value", noRestrict, { renaming });

    expect(readPrivateFile(file)).toBe("value");
    expect(renaming.tries).toBe(2);
  });

  it("gives up after three more tries: the error goes on, the old file stays, and no temporary file is left", () => {
    const folder = newFolder();
    const file = join(folder, "thing");
    writePrivateFileAtomic(file, "first", noRestrict);
    const renaming = flaky(Number.POSITIVE_INFINITY);

    expect(() => writePrivateFileAtomic(file, "second", noRestrict, { renaming })).toThrow(
      expect.objectContaining({ code: "EPERM" }) as Error,
    );

    expect(renaming.tries).toBe(4);
    expect(renaming.pauses).toEqual([25, 75, 200]);
    expect(readPrivateFile(file)).toBe("first");
    expect(readdirSync(join(folder, ".writing"))).toEqual([]);
  });

  it("is not tried again for an error that does not go away (a folder that is not there)", () => {
    const renaming = flaky(Number.POSITIVE_INFINITY, "ENOENT");

    expect(() => {
      renameOver("from", "to", renaming);
    }).toThrow(expect.objectContaining({ code: "ENOENT" }) as Error);

    expect(renaming.tries).toBe(1);
    expect(renaming.pauses).toEqual([]);
  });

  it("waits for real between the tries, without giving the event loop back", () => {
    const started = Date.now();

    systemRenaming.pause(30);

    expect(Date.now() - started).toBeGreaterThanOrEqual(25);
  });
});
