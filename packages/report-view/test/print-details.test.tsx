import { describe, expect, it } from "vitest";
import { labelsFor } from "../src/labels/index.js";
import { renderPrintHtml } from "../src/print/index.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";
import { richReport, wholePage } from "./support/print-report.js";

const en = labelsFor("en");
const imageSrc = (path: string): string => `img/${path}`;
const count = (text: string, part: string): number => text.split(part).length - 1;

describe("renderPrintHtml: the title of the document", () => {
  it("is written as text, whatever the words of the report are made of", () => {
    const labels = { ...en, print: { ...en.print, documentTitle: "<b>\"{site}\" & 'x'</b>" } };
    const html = renderPrintHtml(reportOf([page([])]), { labels, imageSrc, embedFonts: false });
    expect(html).toContain(
      "<title>&lt;b&gt;&quot;example.com&quot; &amp; &#39;x&#39;&lt;/b&gt;</title>",
    );
  });
});

describe("renderPrintHtml: the fonts by default", () => {
  it("embeds them when it is not told otherwise", () => {
    const html = renderPrintHtml(richReport(), { labels: en, imageSrc });
    expect(count(html, "@font-face")).toBe(4);
    expect(html).toContain("data:font/woff2;base64,");
  });
});

describe("renderPrintHtml: a screenshot that fits a page", () => {
  const short = page([item(finding(1, "low"))], {
    screenshot: { path: "runs/r/short.png", width: 1440, height: 900 },
  });
  const html = renderPrintHtml(reportOf([short]), { labels: en, imageSrc, embedFonts: false });
  const body = html.slice(html.indexOf("<body"));

  it("is one slice with no caption, since the heading already says the page", () => {
    expect(count(body, '<figure class="fdp-slice">')).toBe(1);
    expect(body).not.toContain("fdp-slice__caption");
    expect(body).not.toContain("(1/1)");
  });
});

describe("renderPrintHtml: a problem of the whole page on the cover", () => {
  it("says where it is without a circle", () => {
    const html = renderPrintHtml(richReport(), { labels: en, imageSrc, embedFonts: false });
    const cover = html.slice(
      html.indexOf('class="fdp-cover"'),
      html.indexOf('class="fdp-section"'),
    );
    expect(cover).toContain(wholePage.title);
    expect(cover).toContain("/ · Desktop · whole page");
  });
});
