import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The native keyring is for one file of one package. The lint rule bans it in the packages that have an override for it,
// and this test does not depend on that: a package that forgets the rule, or a second file here, fails it.
const root = fileURLToPath(new URL("../../../", import.meta.url));
const packages = join(root, "packages");

const IGNORED = /(?:^|[\\/])(?:node_modules|dist|fixtures)(?:[\\/]|$)/;
const files = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.(ts|tsx|mts|mjs|js|json)$/.test(name) && !IGNORED.test(name))
    .map((name) => join(dir, name));

const rel = (path: string): string => relative(root, path).split(sep).join("/");
// A comment may say its name; what counts is a file that loads it (an import, a dynamic import, a require).
const LOADS = /(?:from|import\(|require\()\s*["']@napi-rs\/keyring["']/;
const NAMED = /@napi-rs\/keyring/;

describe("the native keyring", () => {
  const all = readdirSync(packages).flatMap((name) => files(join(packages, name)));

  it("is named only by the storage package: its source loads it in one file, its tests fake or use it", () => {
    const offenders = all
      .filter((path) => LOADS.test(readFileSync(path, "utf8")))
      .map(rel)
      .filter(
        (path) =>
          !path.startsWith("packages/storage/test/secrets.") &&
          path !== "packages/storage/src/secrets/create.ts" &&
          path !== "packages/storage/package.json",
      );
    expect(offenders).toEqual([]);
  });

  it("is imported by one source file, create.ts, and by no other file of the source", () => {
    const sources = all
      .filter((path) => rel(path).startsWith("packages/storage/src/"))
      .filter((path) => LOADS.test(readFileSync(path, "utf8")));
    expect(sources.map(rel)).toEqual(["packages/storage/src/secrets/create.ts"]);
  });

  // The cli declares it too, as a dependency of the published package: the bundle cannot hold a native module, so `npx flawdot`
  // installs it beside the bundle.
  it("is a dependency of the storage package and of the cli, which is published", () => {
    const owners = all
      .filter((path) => path.endsWith(`${sep}package.json`) && !path.includes("node_modules"))
      .filter((path) => NAMED.test(readFileSync(path, "utf8")))
      .map(rel);
    expect(owners).toEqual(["packages/cli/package.json", "packages/storage/package.json"]);
  });
});
