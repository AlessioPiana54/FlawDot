import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { labelsFor } from "../src/labels/index.js";
import { CONTENT_WIDTH_PX } from "../src/model/slices.js";
import { renderPrintHtml } from "../src/print/index.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";
import { richReport } from "./support/print-report.js";

// The layout of a sheet cannot be seen without a browser: this is the one test that prints the report in Chromium.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** The height of the printable area of an A4 sheet: 297 mm less the margins of the report (14 + 18 mm), in CSS px. */
const SHEET_HEIGHT_PX = Math.floor(((297 - 14 - 18) * 96) / 25.4);

/** A small picture that is stretched over the whole screenshot: it has to look like something, not to be anything. */
const PICTURE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 100" preserveAspectRatio="none">' +
      '<rect width="10" height="100" fill="#cfd8d2"/><rect width="10" height="3" y="50" fill="#1f4d3a"/></svg>',
  );

const html = (report = richReport()): string =>
  renderPrintHtml(report, { labels: labelsFor("en"), imageSrc: () => PICTURE });

const words = (count: number, seed = "word"): string =>
  Array.from({ length: count }, (_, i) => `${seed}${String(i % 97)}`).join(" ");

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ headless: true });
});
afterAll(async () => {
  await browser.close();
});

/** The document in a window as wide as the printable area, as a print would lay it out. */
async function open(markup: string): Promise<Page> {
  const tab = await browser.newPage({ viewport: { width: CONTENT_WIDTH_PX + 2, height: 1000 } });
  await tab.emulateMedia({ media: "print" });
  await tab.setContent(markup, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  return tab;
}

/** How many pages a PDF has, from the page objects that it writes. */
const pagesOf = (pdf: Uint8Array): number =>
  (
    Buffer.from(pdf)
      .toString("latin1")
      .match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []
  ).length;

const print = (tab: Page): Promise<Uint8Array> =>
  tab.pdf({ preferCSSPageSize: true, printBackground: true });

describe("the printed report in Chromium", () => {
  it("loads the fonts that it carries, and prints a PDF", async () => {
    const tab = await open(html());
    try {
      const loaded = await tab.evaluate(() => [
        document.fonts.check('400 13px "Atkinson Hyperlegible"'),
        document.fonts.check('700 13px "Atkinson Hyperlegible"'),
      ]);
      expect(loaded).toEqual([true, true]);
      const pdf = await print(tab);
      expect(Buffer.from(pdf).subarray(0, 5).toString("latin1")).toBe("%PDF-");
    } finally {
      await tab.close();
    }
  });

  it("puts the heading, the scores, the key and the first slice of a page on one sheet", async () => {
    const tab = await open(html());
    try {
      const heights = await tab.evaluate(() =>
        [...document.querySelectorAll(".fdp-section")].flatMap((section) => {
          const slice = section.querySelector(".fdp-slice");
          if (slice === null) return [];
          return [slice.getBoundingClientRect().bottom - section.getBoundingClientRect().top];
        }),
      );
      expect(heights).toHaveLength(2);
      for (const height of heights) expect(height).toBeLessThanOrEqual(SHEET_HEIGHT_PX);
    } finally {
      await tab.close();
    }
  });

  it("is not wider than the sheet, even with text that has no place to break", async () => {
    const long = finding(1, "critical", {
      seed: 1,
      title: "W".repeat(200),
      explanation: "e".repeat(2000),
      fix: "日本語".repeat(300),
      evidence: "ا".repeat(400),
      selector: "#a".repeat(900),
    });
    const report = reportOf([
      page([item(long, { name: "N".repeat(120) })], {
        url: `https://example.com/${"p".repeat(600)}?q=${"x".repeat(600)}`,
      }),
      page([], {
        url: "https://example.com/err",
        status: "failed",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: { ui: null, ux: null, accessibility: null, conversion: null },
        error: { code: "INTERNAL", message: "M".repeat(500), retryable: false },
      }),
    ]);
    const tab = await open(html(report));
    try {
      const wider = await tab.evaluate((limit) => {
        const out: string[] = [];
        for (const element of document.body.querySelectorAll("*")) {
          const box = element.getBoundingClientRect();
          if (box.right > limit + 0.5)
            out.push(`${element.tagName}.${element.className} ${String(box.right)}`);
        }
        return { out, scroll: document.documentElement.scrollWidth };
      }, CONTENT_WIDTH_PX + 2);
      expect(wider.out).toEqual([]);
      expect(wider.scroll).toBeLessThanOrEqual(CONTENT_WIDTH_PX + 2);
    } finally {
      await tab.close();
    }
  });

  it("puts the cover, each slice after the first, each page without a picture and the method on a sheet of their own", async () => {
    // No problems, so no card runs on to another sheet: the number of sheets is the number of slices and pages.
    const base = richReport();
    const bare = reportOf(base.pages.map((entry) => ({ ...entry, findings: [] })));
    const tab = await open(html(bare));
    try {
      const counts = await tab.evaluate(() => {
        const sections = [...document.querySelectorAll(".fdp-section")];
        return {
          slices: document.querySelectorAll(".fdp-slice").length,
          withoutSlices: sections.filter((section) => section.querySelector(".fdp-slice") === null)
            .length,
        };
      });
      // The cover, then a sheet for each slice (the first one has the heading with it), the pages with no picture, and the method.
      expect(pagesOf(await print(tab))).toBe(1 + counts.slices + counts.withoutSlices + 1);
    } finally {
      await tab.close();
    }
  });

  it("keeps a card whole: it moves to the next sheet instead of being cut in two", async () => {
    const tall = (n: number) =>
      item(
        finding(n, "medium", {
          seed: n,
          title: `Card ${String(n)}`,
          explanation: words(115),
          fix: words(90),
        }),
      );
    const report = reportOf([page([tall(1), tall(2), tall(3), tall(4)], { screenshot: null })]);
    const tab = await open(html(report));
    try {
      const heights = await tab.evaluate(() =>
        [...document.querySelectorAll(".fd-card")].map(
          (card) => card.getBoundingClientRect().height,
        ),
      );
      // The test means something only when one card fills most of a sheet and two do not fit together.
      for (const height of heights) {
        expect(height).toBeGreaterThan(SHEET_HEIGHT_PX * 0.5);
        expect(height).toBeLessThan(SHEET_HEIGHT_PX * 0.65);
      }
      // The cover, one sheet for each card (the first one has the heading with it), and the method.
      expect(pagesOf(await print(tab))).toBe(1 + 4 + 1);

      // Without the rule the cards run on from sheet to sheet and take fewer sheets: so the rule is what is tested.
      await tab.addStyleTag({ content: ".fd-card { break-inside: auto !important }" });
      expect(pagesOf(await print(tab))).toBeLessThan(1 + 4 + 1);
    } finally {
      await tab.close();
    }
  });
});
