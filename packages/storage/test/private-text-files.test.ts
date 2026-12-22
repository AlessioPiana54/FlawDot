import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { createPrivateTextFiles } from "../src/index.js";
import type { Restrict } from "../src/secrets/restrict.js";
import { useFolders } from "./secrets.support.js";

// A tool that starts `icacls` on Windows takes seconds when the machine is busy: see artifact-store.private.test.ts.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const newFolder = useFolders();

function recorder() {
  const restricted: string[] = [];
  const restrict: Restrict = {
    file: (path) => void restricted.push(`file:${path}`),
    folder: (path) => void restricted.push(`folder:${path}`),
  };
  return { restricted, restrict };
}

describe("a folder of private text files", () => {
  it("gives back what was saved, and nothing for a name that was never saved", () => {
    const files = createPrivateTextFiles({ root: join(newFolder(), "kept") });
    files.save("project-example.com.json", '{"a":1}');
    expect(files.load("project-example.com.json", 1000)).toBe('{"a":1}');
    expect(files.load("project-other.example.json", 1000)).toBeNull();
  });

  it("makes the folder, and replaces a file that was there", () => {
    const root = join(newFolder(), "deep", "kept");
    const files = createPrivateTextFiles({ root });
    files.save("a.json", "first");
    files.save("a.json", "second");
    expect(readFileSync(join(root, "a.json"), "utf8")).toBe("second");
  });

  it("leaves no temporary file behind", () => {
    const root = join(newFolder(), "kept");
    const files = createPrivateTextFiles({ root });
    files.save("a.json", "x");
    files.save("a.json", "y");
    const left = readdirSync(join(root, ".writing"));
    expect(left.filter((name) => name.endsWith(".tmp"))).toEqual([]);
  });

  it("restricts the folder for the temporary files before the file is written, and then the file", () => {
    const { restricted, restrict } = recorder();
    const root = join(newFolder(), "kept");
    createPrivateTextFiles({ root, restrict }).save("a.json", "x");
    const folder = restricted.findIndex((entry) => entry.startsWith("folder:"));
    const file = restricted.findIndex((entry) => entry.startsWith("file:"));
    expect(folder).toBeGreaterThanOrEqual(0);
    expect(file).toBeGreaterThan(folder);
  });

  it.runIf(process.platform !== "win32")("makes the file readable by its owner only", () => {
    const root = join(newFolder(), "kept");
    createPrivateTextFiles({ root }).save("a.json", "x");
    expect(statSync(join(root, "a.json")).mode & 0o077).toBe(0);
  });

  it("refuses to read a file larger than the limit, without reading it", () => {
    const root = join(newFolder(), "kept");
    const files = createPrivateTextFiles({ root });
    files.save("a.json", "x".repeat(100));
    expect(() => files.load("a.json", 99)).toThrow(FlawDotError);
    expect(files.load("a.json", 100)).toBe("x".repeat(100));
  });

  it.each([
    ["an empty name", ""],
    ["a path out of the folder", "../outside.json"],
    ["a name with a folder in it", "sub/a.json"],
    ["a name with a backslash", "sub\\a.json"],
    ["a hidden name", ".hidden"],
    ["a name that ends with a dot", "a."],
    ["a name with a colon", "a:b.json"],
    ["a name that is too long", `${"a".repeat(130)}.json`],
    ["a name of a device of Windows", "con.json"],
    ["a name of a device of Windows, in capitals and with no extension", "NUL"],
    ["a name of a serial port of Windows", "com1.txt"],
    ["a name of a printer port of Windows", "lpt9"],
  ])("refuses %s, to save and to load, with a message that does not say it", (_why, name) => {
    const root = join(newFolder(), "kept");
    const files = createPrivateTextFiles({ root });
    for (const run of [() => files.save(name, "x"), () => files.load(name, 10)]) {
      try {
        run();
        throw new Error("it was accepted");
      } catch (error) {
        expect(error).toBeInstanceOf(FlawDotError);
        expect((error as FlawDotError).code).toBe("INTERNAL");
        expect((error as FlawDotError).message).not.toContain(name || "<none>");
      }
    }
    expect(existsSync(join(root, "outside.json"))).toBe(false);
  });

  it("does not say what the system said when it cannot write or read", () => {
    const root = join(newFolder(), "kept");
    writeFileSync(root, "this is a file, not a folder");
    const files = createPrivateTextFiles({ root });
    try {
      files.save("a.json", "x");
      throw new Error("it was accepted");
    } catch (error) {
      expect(error).toBeInstanceOf(FlawDotError);
      expect((error as FlawDotError).message).not.toContain(root);
    }
  });
});
