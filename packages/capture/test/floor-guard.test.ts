import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// These tests start child processes (`node`, `git`, `icacls`), and starting one takes seconds when every core is busy
// with the browser tests of a full `check:task`. Measured in such a run: the slowest case took 15 s, the default limit
// is 5 s. 30 s is twice the worst case seen, so a slow machine does not fail a test that only waits for a process.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// The rule of scripts/floor-guard.mjs for assertions that moved from one test file to another (a test file that was
// split so that Vitest runs the parts at the same time): a moved line is no lowered bar, a removed line still is.
const guard = resolve(dirname(fileURLToPath(import.meta.url)), "../../../scripts/floor-guard.mjs");

let repo: string;

const git = (...args: string[]): void => {
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd: repo,
    stdio: "ignore",
  });
};
const write = (file: string, text: string): void => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), text);
};
const runGuard = (): { code: number | null; out: string } => {
  const result = spawnSync(process.execPath, [guard, "--base", "HEAD"], {
    cwd: repo,
    encoding: "utf8",
  });
  return { code: result.status, out: result.stdout + result.stderr };
};

const original = `import { expect, it } from "vitest";
it("a", () => {
  expect(1).toBe(1);
  expect(2).toBe(2);
});
it("b", () => {
  expect(1).toBe(1);
});
`;

// One repository for the file (starting git is the slow part); every case begins from the committed state again.
beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "floor-guard-"));
  git("init", "-q");
  write("pkg/test/all.test.ts", original);
  git("add", "-A");
  git("commit", "-q", "-m", "start");
});

afterEach(() => {
  git("reset", "-q", "--hard", "HEAD");
  git("clean", "-fdq");
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

describe("floor-guard, assertions that moved to another test file", () => {
  it("lets a test split in two files pass, with its import line changed", () => {
    write(
      "pkg/test/all.test.ts",
      `import { it } from "vitest";\nit("a", () => {\n  expect(1).toBe(1);\n  expect(2).toBe(2);\n});\n`,
    );
    write(
      "pkg/test/more.test.ts",
      `import { expect, it } from "vitest";\nit("b", () => {\n  expect(1).toBe(1);\n});\n`,
    );
    expect(runGuard()).toMatchObject({ code: 0 });
  });

  it("lets an assertion move into a helper under test/support", () => {
    write("pkg/test/all.test.ts", original.replace("  expect(2).toBe(2);\n", "  same();\n"));
    write("pkg/test/support/same.ts", `export const same = () => {\n  expect(2).toBe(2);\n};\n`);
    expect(runGuard()).toMatchObject({ code: 0 });
  });

  it("still stops an assertion that was only removed", () => {
    write("pkg/test/all.test.ts", original.replace("  expect(2).toBe(2);\n", ""));
    const { code, out } = runGuard();
    expect(code).toBe(1);
    expect(out).toContain("assertion-removed");
    expect(out).toContain("expect(2).toBe(2);");
  });

  it("stops an assertion whose copy in the other file is missing, one copy for one removal", () => {
    write(
      "pkg/test/all.test.ts",
      `import { it } from "vitest";\nit("a", () => {\n  expect(2).toBe(2);\n});\n`,
    );
    write("pkg/test/more.test.ts", `it("b", () => {\n  expect(1).toBe(1);\n});\n`);
    const { code, out } = runGuard();
    expect(code).toBe(1);
    expect(out).toContain("expect(1).toBe(1);");
    expect(out).not.toContain("expect(2).toBe(2);");
  });

  it("does not count a line moved inside the same file as a move to another file", () => {
    write(
      "pkg/test/all.test.ts",
      original.replace("  expect(2).toBe(2);\n", "") +
        "it('c', () => {\n  expect(3).toBe(3);\n});\n",
    );
    expect(runGuard().code).toBe(1);
  });

  it("does not take an assertion in a file that is not a test for a new home", () => {
    write("pkg/test/all.test.ts", original.replace("  expect(2).toBe(2);\n", ""));
    write("pkg/src/other.ts", `export const x = () => {\n  expect(2).toBe(2);\n};\n`);
    expect(runGuard().code).toBe(1);
  });
});
