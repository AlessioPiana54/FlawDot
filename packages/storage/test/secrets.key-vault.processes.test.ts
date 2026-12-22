import { spawn } from "node:child_process";
import { existsSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { useFolders } from "./secrets.support.js";

// These tests start child processes, and starting one takes seconds when every core is busy with the browser tests of a
// full `check:task` (see check-task.test.ts, where 13 s was the worst case measured): 60 s for the processes below.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 30_000 });

// The web app and Claude Code can save their first login at the same time. Here are real processes, not tasks of one: the
// key is made once, and every process says the same key.
const newFolder = useFolders();
const child = fileURLToPath(new URL("./key-vault.child.mjs", import.meta.url));

function ask(home: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const process_ = spawn(process.execPath, [child, home], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    process_.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    process_.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    process_.on("close", (code) =>
      code === 0 ? resolve(out.trim()) : reject(new Error(`exit ${String(code)}: ${err}`)),
    );
  });
}

describe("the key of the saved logins, asked by several processes at once", () => {
  it("is made once: every process says the same key, and the file holds it", async () => {
    const home = newFolder();

    const keys = await Promise.all([ask(home), ask(home), ask(home), ask(home)]);

    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    const file = JSON.parse(readFileSync(join(home, "session-key"), "utf8")) as { key: string };
    expect(file.key).toBe(keys[0]);
    expect(existsSync(join(home, "session-key.lock"))).toBe(false);
  });

  it("is found again by a process that starts later", async () => {
    const home = newFolder();
    const first = await ask(home);
    expect(await ask(home)).toBe(first);
  });

  it("is made once even when the lock of a process that is gone is in the way", async () => {
    const home = newFolder();
    const lock = join(home, "session-key.lock");
    writeFileSync(lock, "gone");
    utimesSync(lock, new Date(0), new Date(0));

    const keys = await Promise.all([ask(home), ask(home), ask(home)]);

    expect(new Set(keys).size).toBe(1);
    expect(existsSync(lock)).toBe(false);
  });
});
