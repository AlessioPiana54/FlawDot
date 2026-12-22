import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createFileSecretStore } from "../src/secrets/file.js";
import { CANARY, noRestrict, useFolders } from "../test/secrets.support.js";

// Slow (several real processes, each loads the source and waits for the others): not in `check:task`, but in CI with
// `pnpm --filter @flawdot/storage test:e2e`. The web app and Claude Code can start at the same moment, with a key that an
// earlier start left in the file, and one of them can set a new key while the others move the old one into the keyring.
const newFolder = useFolders();
const child = fileURLToPath(new URL("./secret-store.child.mjs", import.meta.url));

interface Said {
  readonly backend: string;
  readonly key: string | null;
}

/** Starts one process; `ready` resolves when it waits for the signal, `done` with what its store says at the end. */
function start(home: string, keyring: string, delayMs: number, keyToSet?: string) {
  const args = [
    child,
    home,
    keyring,
    String(delayMs),
    ...(keyToSet === undefined ? [] : [keyToSet]),
  ];
  const process_: ChildProcess = spawn(process.execPath, args, {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  let err = "";
  let markReady = (): void => undefined;
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  process_.stdout?.on("data", (chunk: Buffer) => {
    out += chunk.toString();
    if (out.includes("ready\n")) markReady();
  });
  process_.stderr?.on("data", (chunk: Buffer) => (err += chunk.toString()));
  const done = new Promise<Said>((resolve, reject) => {
    process_.on("close", (code) => {
      const last = out.trim().split("\n").at(-1) ?? "";
      if (code === 0) resolve(JSON.parse(last) as Said);
      else reject(new Error(`exit ${String(code)}: ${err}`));
    });
  });
  return { ready, done };
}

/** Starts the processes, waits until every one is ready, and lets them go together. */
async function race(home: string, starts: ReturnType<typeof start>[]): Promise<Said[]> {
  await Promise.all(starts.map((s) => s.ready));
  writeFileSync(join(home, "go"), "");
  return Promise.all(starts.map((s) => s.done));
}

const keyringValue = (file: string): unknown =>
  (JSON.parse(readFileSync(file, "utf8")) as { value: unknown }).value;

describe("three processes that start together with a key in the file", () => {
  it("move it into the keyring once: every process gives the key, and the file and the lock are gone", async () => {
    const home = newFolder();
    const keyring = join(newFolder(), "keyring.json");
    await createFileSecretStore(join(home, "secret"), noRestrict).setApiKey(`${CANARY}-file`);

    const said = await race(home, [
      start(home, keyring, 200),
      start(home, keyring, 200),
      start(home, keyring, 200),
    ]);

    expect(said).toEqual(Array(3).fill({ backend: "keyring", key: `${CANARY}-file` }));
    expect(keyringValue(keyring)).toBe(`${CANARY}-file`);
    expect(existsSync(join(home, "secret"))).toBe(false);
    expect(readdirSync(home).filter((name) => name.includes("lock"))).toEqual([]);
  });

  it("keep the key that one of them sets while the other two move the old one", async () => {
    const home = newFolder();
    const keyring = join(newFolder(), "keyring.json");
    writeFileSync(keyring, JSON.stringify({ value: `${CANARY}-oldest` }));
    await createFileSecretStore(join(home, "secret"), noRestrict).setApiKey(`${CANARY}-old`);

    // The two that move write slowly, the one that sets writes fast: without the lock, a move that began before the set
    // would end after it, and put the old key over the new one.
    const said = await race(home, [
      start(home, keyring, 400),
      start(home, keyring, 400),
      start(home, keyring, 10, `${CANARY}-new`),
    ]);

    expect(said[2]).toEqual({ backend: "keyring", key: `${CANARY}-new` });
    expect(keyringValue(keyring)).toBe(`${CANARY}-new`);
    expect(existsSync(join(home, "secret"))).toBe(false);
    const later = start(home, keyring, 0);
    expect((await race(home, [later]))[0]).toEqual({ backend: "keyring", key: `${CANARY}-new` });
  });
});
