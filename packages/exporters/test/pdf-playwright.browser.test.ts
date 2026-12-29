import { createServer } from "node:http";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReportData } from "@flawdot/core-model";
import { chromium, type Browser } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createPdfExporter, type PdfJob } from "../src/pdf.js";
import { createPlaywrightPdfRenderer } from "../src/pdf-playwright.js";
import { createHarness, type Harness } from "./support/harness.js";
import { richReport } from "./support/print-report.js";

// The print of a report cannot be seen without a browser: this is the file that prints it in Chromium.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** A picture of one pixel: what is in it does not matter, that it is a picture does. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const pagesOf = (pdf: Uint8Array): number =>
  (
    Buffer.from(pdf)
      .toString("latin1")
      .match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []
  ).length;

let browser: Browser;
let harness: Harness;
let seen: { finished: string[]; failed: string[] };

beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
});
afterAll(async () => {
  await browser.close();
});
beforeEach(async () => {
  harness = await createHarness();
  seen = { finished: [], failed: [] };
});
afterEach(async () => {
  await harness.cleanup();
});

/** The browser of the tests, which writes down what every request of a print became. */
const watched = {
  get: () =>
    Promise.resolve(
      new Proxy(browser, {
        get(target, name) {
          if (name !== "newContext") return Reflect.get(target, name) as unknown;
          return async (options?: Parameters<Browser["newContext"]>[0]) => {
            const context = await target.newContext(options);
            context.on("requestfinished", (request) => seen.finished.push(request.url()));
            context.on("requestfailed", (request) => seen.failed.push(request.url()));
            return context;
          };
        },
      }),
    ),
};

const job = (html: string, images: [string, string][] = []): PdfJob => ({
  html,
  images: new Map(images),
  footerHtml: '<div><span class="pageNumber"></span></div>',
  marginMm: { top: 14, right: 14, bottom: 18, left: 14 },
});

/** The report with a real file behind every screenshot. */
async function withScreenshots(report: ReportData): Promise<ReportData> {
  const pages = await Promise.all(
    report.pages.map(async (page, index) => {
      if (page.screenshot === null) return page;
      const path = join(harness.root, `shot-${String(index)}.png`);
      await writeFile(path, PIXEL);
      return { ...page, screenshot: { ...page.screenshot, path } };
    }),
  );
  return { ...report, pages };
}

describe("the pdf of a report, printed by Chromium", () => {
  it("prints a PDF", async () => {
    const bytes = await createPlaywrightPdfRenderer({ browser: watched }).render(
      job("<h1>Hello</h1>"),
    );
    expect(Buffer.from(bytes).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pagesOf(bytes)).toBe(1);
  });

  it("answers the pictures of the job from their files, and refuses every other request", async () => {
    const file = join(harness.root, "one.png");
    await writeFile(file, PIXEL);
    const mine = "https://flawdot-print.invalid/i/0.png";
    const theirs = "https://example.com/tracker.png";
    await createPlaywrightPdfRenderer({ browser: watched }).render(
      job(`<img src="${mine}"><img src="${theirs}">`, [[mine, file]]),
    );
    expect(seen.finished).toContain(mine);
    expect(seen.failed).toContain(theirs);
    expect(seen.finished).not.toContain(theirs);
  });

  it("does not let a request out, even to a server that answers", async () => {
    let hits = 0;
    const server = createServer((_request, response) => {
      hits += 1;
      response.end("x");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as { port: number };
      await createPlaywrightPdfRenderer({ browser: watched }).render(
        job(`<img src="http://127.0.0.1:${String(port)}/tracker.png">`),
      );
      expect(hits).toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("does not run the script of a page", async () => {
    const beacon = "https://example.com/beacon";
    await createPlaywrightPdfRenderer({ browser: watched }).render(
      job(`<script>fetch("${beacon}")</script><p>x</p>`),
    );
    expect([...seen.finished, ...seen.failed]).not.toContain(beacon);
  });

  it("prints a picture that is not there as a broken picture and goes on", async () => {
    const mine = "https://flawdot-print.invalid/i/0.png";
    const bytes = await createPlaywrightPdfRenderer({ browser: watched }).render(
      job(`<img src="${mine}">`, [[mine, join(harness.root, "gone.png")]]),
    );
    expect(pagesOf(bytes)).toBe(1);
  });

  it("prints a whole report to several pages, with the pictures that it asks for", async () => {
    const report = await withScreenshots(richReport());
    const exporter = createPdfExporter({
      artifacts: harness.artifacts,
      renderer: createPlaywrightPdfRenderer({ browser: watched }),
    });
    const result = await exporter.export(report);
    const bytes = await harness.read(result.files[0]!.path);
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pagesOf(bytes)).toBeGreaterThan(2);
    expect(
      seen.finished.filter((url) => url.includes("flawdot-print.invalid")).length,
    ).toBeGreaterThan(0);
    expect(seen.failed).toEqual([]);
  });

  it("leaves the browser open for its owner", async () => {
    await createPlaywrightPdfRenderer({ browser: watched }).render(job("<p>x</p>"));
    expect(browser.isConnected()).toBe(true);
    expect(browser.contexts()).toHaveLength(0);
  });
});
