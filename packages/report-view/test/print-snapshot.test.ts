import { describe, expect, it } from "vitest";
import { labelsFor } from "../src/labels/index.js";
import { renderPrintHtml } from "../src/print/index.js";
import { richReport } from "./support/print-report.js";

/**
 * The printed report of a fixed report, one tag to a line so that a change shows as a few lines of difference. The
 * stylesheet and the fonts are left out of the text: they are covered by their own tests, and they are 70 KB.
 * To accept a change that is meant, read the new file and run the tests again with `-u`.
 */
function written(language: "en" | "it"): string {
  const base = richReport();
  const report = richReport({ run: { ...base.run, language } });
  return renderPrintHtml(report, {
    labels: labelsFor(language),
    imageSrc: (path) => `img/${path}`,
    embedFonts: false,
  })
    .replace(/<style>[\s\S]*<\/style>/, "<style>…</style>")
    .replaceAll("><", ">\n<");
}

describe("the printed report of a fixed report", () => {
  it("is the same in English as the file that was read and accepted", async () => {
    await expect(written("en")).toMatchFileSnapshot("snapshots/print-en.html");
  });

  it("is the same in Italian as the file that was read and accepted", async () => {
    await expect(written("it")).toMatchFileSnapshot("snapshots/print-it.html");
  });

  it("has a different text in each language and the same structure", () => {
    const [en, it] = [written("en"), written("it")];
    const tags = (html: string): string[] => html.match(/<[a-z0-9]+/g) ?? [];
    expect(tags(it)).toEqual(tags(en));
    expect(it).not.toBe(en);
  });
});
