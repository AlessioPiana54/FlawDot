import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { FlawDotError } from "@flawdot/core-model";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pngName } from "../src/file-names.js";
import { createPngExporter } from "../src/png.js";
import { bytesOf, createHarness, type Harness } from "./support/harness.js";
import { item, finding, page, reportOf } from "./support/fixtures.js";

let harness: Harness;
beforeEach(async () => {
  harness = await createHarness();
});
afterEach(async () => {
  await harness.cleanup();
});

const failed = (url: string) =>
  page([], {
    url,
    status: "failed",
    screenshot: null,
    annotatedPath: null,
    score: null,
    band: null,
    categories: { ui: null, ux: null, accessibility: null, conversion: null },
    error: { code: "TIMEOUT", message: "too slow", retryable: true },
  });

const reportWithTwoPages = () =>
  reportOf([
    page([item(finding(1, "low"))], { url: "https://example.com/" }),
    page([], { url: "https://example.com/about", viewport: "mobile" }),
  ]);

describe("the png exporter", () => {
  it("copies the annotated picture of each page that has one, in the order of the report", async () => {
    const report = await harness.withPictures(reportWithTwoPages());
    const result = await createPngExporter({ artifacts: harness.artifacts }).export(report);
    expect(result.files.map((file) => file.mediaType)).toEqual(["image/png", "image/png"]);
    expect(result.files.map((file) => file.path.split(/[\\/]/).pop())).toEqual(
      report.pages.map((entry) => pngName(entry)),
    );
    for (const [index, file] of result.files.entries()) {
      expect(await harness.read(file.path)).toEqual(bytesOf(report.pages[index]!));
    }
    expect(result.skipped).toBeUndefined();
  });

  it("writes into the exports folder of the run, and leaves the source where it is", async () => {
    const report = await harness.withPictures(reportWithTwoPages());
    const [first] = (await createPngExporter({ artifacts: harness.artifacts }).export(report))
      .files;
    expect(first?.path).toContain(join("runs", report.run.id, "exports"));
    expect(await harness.read(report.pages[0]!.annotatedPath!)).toEqual(bytesOf(report.pages[0]!));
  });

  it("writes the same files when it runs again", async () => {
    const report = await harness.withPictures(reportWithTwoPages());
    const exporter = createPngExporter({ artifacts: harness.artifacts });
    const once = await exporter.export(report);
    const twice = await exporter.export(report);
    expect(twice).toEqual(once);
  });

  it("gives only the page that it is asked for", async () => {
    const report = await harness.withPictures(reportWithTwoPages());
    const result = await createPngExporter({ artifacts: harness.artifacts }).export(report, {
      page: { url: "https://example.com/about", viewport: "mobile" },
    });
    expect(result.files).toHaveLength(1);
    expect(result.files[0]?.path).toContain(pngName(report.pages[1]!));
  });

  it("refuses a page that is not in the report", async () => {
    const report = await harness.withPictures(reportWithTwoPages());
    const asked = createPngExporter({ artifacts: harness.artifacts }).export(report, {
      page: { url: "https://example.com/nowhere", viewport: "desktop" },
    });
    await expect(asked).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("says why a page has no picture instead of leaving it out in silence", async () => {
    const base = await harness.withPictures(reportWithTwoPages());
    const report = {
      ...base,
      pages: [
        ...base.pages,
        failed("https://example.com/f"),
        page([], {
          url: "https://example.com/n",
          status: "not_run",
          screenshot: null,
          annotatedPath: null,
          score: null,
          band: null,
          categories: { ui: null, ux: null, accessibility: null, conversion: null },
        }),
        page([], { url: "https://example.com/d", annotatedPath: null }),
        page([], {
          url: "https://example.com/gone",
          annotatedPath: join(harness.root, "gone.png"),
        }),
      ],
    };
    const result = await createPngExporter({ artifacts: harness.artifacts }).export(report);
    expect(result.files).toHaveLength(2);
    expect(result.skipped).toEqual([
      { url: "https://example.com/f", viewport: "desktop", reason: "failed" },
      { url: "https://example.com/n", viewport: "desktop", reason: "not_run" },
      { url: "https://example.com/d", viewport: "desktop", reason: "no_picture" },
      { url: "https://example.com/gone", viewport: "desktop", reason: "no_picture" },
    ]);
  });

  it("gives no file and the reason for the page that was asked for but has no picture", async () => {
    const report = reportOf([failed("https://example.com/f")]);
    const result = await createPngExporter({ artifacts: harness.artifacts }).export(report, {
      page: { url: "https://example.com/f", viewport: "desktop" },
    });
    expect(result.files).toEqual([]);
    expect(result.skipped).toEqual([
      { url: "https://example.com/f", viewport: "desktop", reason: "failed" },
    ]);
  });

  it("gives an empty result for a report with nothing to copy", async () => {
    const result = await createPngExporter({ artifacts: harness.artifacts }).export(reportOf([]));
    expect(result).toEqual({ files: [] });
  });

  it("says that it could not copy, without saying where the file is", async () => {
    const directory = join(harness.root, "a-folder.png");
    await mkdir(directory, { recursive: true });
    const report = reportOf([page([], { url: "https://example.com/", annotatedPath: directory })]);
    const error = await createPngExporter({ artifacts: harness.artifacts })
      .export(report)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(FlawDotError);
    expect(error).toMatchObject({ code: "INTERNAL" });
    expect((error as Error).message).not.toContain(harness.root);
  });
});
