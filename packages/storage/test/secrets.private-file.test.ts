import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPrivateFile, writePrivateFileAtomic } from "../src/secrets/private-file.js";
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
