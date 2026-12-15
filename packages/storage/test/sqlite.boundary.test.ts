import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// "No SQL outside packages/storage" is held by the lint rule and by this test, which does not depend on the
// rules of an override that someone forgets to copy into a new package.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const packages = join(root, "packages");

function files(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "fixtures") {
      continue;
    }
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      files(path, found);
    } else if (/\.(ts|tsx|mts|mjs|js)$/.test(name)) {
      found.push(path);
    }
  }
  return found;
}

const SQLITE = /node:sqlite|["']sqlite["']|DatabaseSync|better-sqlite3|\bsqlite3\b/;
const mine = (path: string): string => relative(root, path).split(sep).join("/");
const allowed = (path: string): boolean =>
  mine(path).startsWith("packages/storage/src/sqlite/") ||
  mine(path).startsWith("packages/storage/test/sqlite.");

describe("the database driver", () => {
  const sources = readdirSync(packages).flatMap((name) => files(join(packages, name)));

  it("is named only inside packages/storage (src/sqlite and its tests)", () => {
    const offenders = sources.filter(
      (path) => !allowed(path) && SQLITE.test(readFileSync(path, "utf8")),
    );
    expect(offenders.map(mine)).toEqual([]);
  });

  it("is loaded at run time by one file, db.ts: the others only import its types", () => {
    const loaders = sources
      .filter((path) => mine(path).startsWith("packages/storage/src/"))
      .filter((path) =>
        /getBuiltinModule\(\s*["']node:sqlite["']/.test(readFileSync(path, "utf8")),
      );
    expect(loaders.map(mine)).toEqual(["packages/storage/src/sqlite/db.ts"]);
    const imports = sources
      .filter((path) => mine(path).startsWith("packages/storage/src/"))
      .filter((path) =>
        /^import (?!type)[^;]*from "node:sqlite"/m.test(readFileSync(path, "utf8")),
      );
    expect(imports.map(mine)).toEqual([]);
  });

  it("does not leak into the public API of the package beyond its own types", () => {
    const index = readFileSync(join(packages, "storage/src/index.ts"), "utf8");
    expect(index).not.toMatch(/node:sqlite|DatabaseSync/);
  });
});
