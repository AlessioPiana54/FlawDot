import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { DEFAULT_VIEWPORTS } from "@flawdot/core-model";
import { createRenderedLinks } from "../src/index.js";
import { idleSignal } from "../test/support/fakes.js";
import { useBrowserHarness } from "../test/support/harness.js";

// B3 of docs/CONSTRAINTS.md section 4: a capture of a fixture page takes less than 5 s per viewport. The pages are on
// this machine, so the time is the capture's own: Chromium, the measuring and the pictures, with no network.
//
// The times are written to bench-results/B3.json, and scripts/bench-gate.mjs compares them with the limits of
// scripts/bench-limits.json: a warning above the limit, a failure above twice the limit. This file only measures.
const RUNS_PER_VIEWPORT = 5;
const PAGE = "/landing.html";

const harness = useBrowserHarness();

test("B3: a capture of the fixture page, for each viewport", async () => {
  // The first capture of a browser pays for starting it. That is not what is measured.
  await harness.take(PAGE);

  const samplesMs: Record<string, number[]> = {};
  for (const viewport of Object.values(DEFAULT_VIEWPORTS)) {
    const times: number[] = [];
    for (let run = 0; run < RUNS_PER_VIEWPORT; run += 1) {
      const started = performance.now();
      await harness.take(PAGE, { viewport });
      times.push(Math.round(performance.now() - started));
    }
    samplesMs[viewport.name] = times;
  }

  const folder = fileURLToPath(new URL("../../../bench-results/", import.meta.url));
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}B3.json`, `${JSON.stringify({ id: "B3", samplesMs }, null, 2)}\n`);
  expect(Object.keys(samplesMs)).toEqual(["desktop", "tablet", "mobile"]);
}, 180_000);

// The series `js-links` of B3: reading one page of a single-page app in the browser (what a search of a site that builds
// its links with JavaScript does for the entry and the first level). The adapter alone, because capture cannot import
// discovery; a search reads at most 21 of them one after the other. It is added to the results of the test above, with
// the same limit of B3: a sample is one page.
const LEVELS = ["/spa-js/", "/spa-js/products", "/spa-js/products/1"];

test("B3: js-links, one page of a single-page app drawn in the browser", async () => {
  const reader = createRenderedLinks({ browser: harness.provider });
  const read = (path: string): Promise<unknown> =>
    reader.get(`${harness.server.origin}${path}`, idleSignal);
  await read(LEVELS[0] ?? "/"); // the first read of a browser pays for starting it

  const times: number[] = [];
  for (const path of LEVELS) {
    for (let run = 0; run < RUNS_PER_VIEWPORT; run += 1) {
      const started = performance.now();
      await read(path);
      times.push(Math.round(performance.now() - started));
    }
  }

  const folder = fileURLToPath(new URL("../../../bench-results/", import.meta.url));
  const file = `${folder}B3.json`;
  mkdirSync(folder, { recursive: true });
  const known = existsSync(file)
    ? (JSON.parse(readFileSync(file, "utf8")) as { samplesMs?: Record<string, number[]> })
    : {};
  const samplesMs = { ...known.samplesMs, "js-links": times };
  writeFileSync(
    file,
    `${JSON.stringify({ id: "B3", samplesMs }, null, 2)}
`,
  );
  expect(times).toHaveLength(LEVELS.length * RUNS_PER_VIEWPORT);
}, 180_000);
