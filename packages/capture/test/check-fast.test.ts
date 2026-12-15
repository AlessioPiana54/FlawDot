import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Starting `node` takes seconds when every core is busy with the browser tests of a full `check:task` (see
// check-task.test.ts, where 13 s was the worst case measured): 30 s so that a slow machine does not fail a case.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// The static checks of `pnpm check:fast` are started together (scripts/check-fast.mjs). These tests give the script
// commands of their own, a few lines of Node, instead of tsc, oxlint and prettier.
const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../scripts/check-fast.mjs");

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "flawdot-check-fast-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const node = (script: string) => ["node", "-e", script];

function fast(commands: unknown) {
  const file = join(folder, "commands.json");
  writeFileSync(file, typeof commands === "string" ? commands : JSON.stringify(commands));
  const run = spawnSync(process.execPath, [SCRIPT, "--commands", file], { encoding: "utf8" });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

describe("check-fast: the static checks started together", () => {
  it("passes when all pass, and prints the output of each, in the order of the list", () => {
    const run = fast([
      { name: "slow", command: node("setTimeout(() => console.log('from slow'), 300)") },
      { name: "quick", command: node("console.log('from quick')") },
    ]);
    expect(run.code).toBe(0);
    expect(run.out.indexOf("== slow")).toBeLessThan(run.out.indexOf("from slow"));
    expect(run.out.indexOf("from slow")).toBeLessThan(run.out.indexOf("== quick"));
    expect(run.out.indexOf("== quick")).toBeLessThan(run.out.indexOf("from quick"));
  });

  it("starts them together: each waits for the other to have started, which one after the other could never do", () => {
    const meet = (mine: string, theirs: string) =>
      node(
        `const fs = require("node:fs"); const dir = ${JSON.stringify(folder)};
         fs.writeFileSync(dir + "/${mine}", "");
         const end = Date.now() + 20000;
         const wait = () => fs.existsSync(dir + "/${theirs}") ? process.exit(0) : Date.now() > end ? process.exit(1) : setTimeout(wait, 20);
         wait();`,
      );
    const run = fast([
      { name: "a", command: meet("a.txt", "b.txt") },
      { name: "b", command: meet("b.txt", "a.txt") },
    ]);
    expect(run.code).toBe(0);
    expect(run.out).not.toContain("failed");
  });

  it("fails with the exit code of the first failing one in the list, naming it, and still prints the others", () => {
    const run = fast([
      { name: "fine", command: node("console.log('all well')") },
      { name: "second", command: node("console.error('broken types'); process.exit(3)") },
      { name: "third", command: node("process.exit(5)") },
    ]);
    expect(run.code).toBe(3);
    expect(run.out).toContain("== second (failed, exit 3)");
    expect(run.out).toContain("== third (failed, exit 5)");
    expect(run.out).toContain("broken types");
    expect(run.out).toContain("all well");
  });

  it("fails with 2 when a program cannot be started, and says which", () => {
    const run = fast([{ name: "gone", command: ["flawdot-no-such-program-xyz"] }]);
    expect(run.code).toBe(2);
    expect(run.out).toContain("== gone (failed, exit 2)");
    expect(run.out).toContain("could not start flawdot-no-such-program-xyz");
  });

  it("exits 2, and never 0, when the commands cannot be read or are not commands", () => {
    for (const bad of [
      "not json",
      "[]",
      [{ name: "x", command: "node" }],
      [{ command: ["node"] }],
    ]) {
      const run = fast(bad);
      expect(run.code).toBe(2);
      expect(run.err).toContain("check-fast:");
    }
  });
});
