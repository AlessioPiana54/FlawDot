import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { main } from "../src/main.js";
import { fakeIo } from "../test/support/io.js";

// B6 of docs/CONSTRAINTS.md section 4: the web app is open in less than 5 s (the first install of Chromium is not counted).
// It is the time from the start of the command to the address in the terminal, with the real database and the real
// composition, in this process: the first run pays for loading the modules ("cold"), the next ones do not ("warm").
//
// The times are written to bench-results/B6.json, and scripts/bench-gate.mjs compares them with the limits of
// scripts/bench-limits.json. This file only measures.
const WARM_RUNS = 4;

async function timeOnce(uiDir: string, port: number): Promise<number> {
  const fake = fakeIo();
  const started = performance.now();
  const running = main(["--no-open", "--port", String(port)], fake.io, "0.0.0", {
    uiDir,
    chromiumInstalled: () => Promise.resolve(true),
  });
  while (!/\?t=[\w-]+/.test(fake.written())) await new Promise((resolve) => setTimeout(resolve, 5));
  const elapsed = Math.round(performance.now() - started);
  fake.signal();
  expect(await running).toBe(0);
  fake.cleanup();
  return elapsed;
}

test("B6: the web app is open", async () => {
  const root = mkdtempSync(join(tmpdir(), "flawdot-bench-"));
  try {
    const uiDir = join(root, "ui");
    mkdirSync(uiDir);
    writeFileSync(join(uiDir, "index.html"), "<!doctype html><title>FlawDot</title>");
    const cold = await timeOnce(uiDir, 46500);
    const warm: number[] = [];
    for (let run = 0; run < WARM_RUNS; run += 1) warm.push(await timeOnce(uiDir, 46510 + run * 10));

    const folder = fileURLToPath(new URL("../../../bench-results/", import.meta.url));
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      `${folder}B6.json`,
      `${JSON.stringify({ id: "B6", samplesMs: { cold: [cold], warm } }, null, 2)}\n`,
    );
    expect(warm).toHaveLength(WARM_RUNS);
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}, 120_000);
