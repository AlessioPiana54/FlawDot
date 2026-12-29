import { mkdirSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "@flawdot/storage";
import { chromium } from "playwright-core";
import { expect, test } from "vitest";
import { createPdfExporter } from "../src/pdf.js";
import { createPlaywrightPdfRenderer } from "../src/pdf-playwright.js";
import { richReport } from "../test/support/print-report.js";

// B5 of docs/CONSTRAINTS.md section 4: the PDF of the report of the fixture, offline, takes less than 10 s. The whole
// export is timed (the document, the pictures, the print and the file), not only the call of the browser.
//
// The times are written to bench-results/B5.json, and scripts/bench-gate.mjs compares them with the limits of
// scripts/bench-limits.json. This file only measures.
const RUNS = 5;

/** A picture of one pixel: the layout does not depend on what is in it. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("B5: the pdf of the report of the fixture", async () => {
  const root = await mkdtemp(join(tmpdir(), "flawdot-bench-"));
  const browser = await chromium.launch({ headless: true });
  try {
    const artifacts = createDirectoryArtifactStore(join(root, "artifacts"), {
      keys: createMemoryKeyVault(),
    });
    const base = richReport();
    await mkdir(join(root, "shots"), { recursive: true });
    const pages = await Promise.all(
      base.pages.map(async (page, index) => {
        if (page.screenshot === null) return page;
        const path = join(root, "shots", `${String(index)}.png`);
        await writeFile(path, PIXEL);
        return { ...page, screenshot: { ...page.screenshot, path } };
      }),
    );
    const report = { ...base, pages };
    const exporter = createPdfExporter({
      artifacts,
      renderer: createPlaywrightPdfRenderer({ browser: { get: () => Promise.resolve(browser) } }),
    });

    // The first print pays for the first page of the browser and for loading the fonts. That is not what is measured.
    await exporter.export(report);

    const times: number[] = [];
    for (let run = 0; run < RUNS; run += 1) {
      const started = performance.now();
      await exporter.export(report);
      times.push(Math.round(performance.now() - started));
    }

    const folder = fileURLToPath(new URL("../../../bench-results/", import.meta.url));
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      `${folder}B5.json`,
      `${JSON.stringify({ id: "B5", samplesMs: { "fixture-report": times } }, null, 2)}\n`,
    );
    expect(times).toHaveLength(RUNS);
  } finally {
    await browser.close();
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);
