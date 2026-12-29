import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FindingList } from "../src/FindingList.js";
import { labelsFor } from "../src/labels/index.js";
import { stripForPrint } from "../src/model/strip.js";
import { renderPrintHtml } from "../src/print/index.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";
import { ignored, richReport, suggestion, wholePage } from "./support/print-report.js";

// No docblock: this file runs in Node, with no document and no window, like the exporter does.
const en = labelsFor("en");
const imageSrc = (path: string): string => `img/${path}`;
const print = (report = richReport(), embedFonts = false): string =>
  renderPrintHtml(report, { labels: en, imageSrc, embedFonts });
const count = (text: string, part: string): number => text.split(part).length - 1;
/** The markup of the report without its stylesheet, which names classes that the markup may not use. */
const bodyOf = (html: string): string => html.slice(html.indexOf("<body"));
const HOME = '<h2 dir="auto">/ · Desktop</h2>';
const ABOUT = '<h2 dir="auto">/about · Mobile</h2>';
const CONTACT = '<h2 dir="auto">/contact · Desktop</h2>';

describe("renderPrintHtml: the document", () => {
  it("runs in Node with no browser", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });

  it("is a complete HTML document in the language of the report, with its title", () => {
    const html = print();
    expect(
      html.startsWith('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>'),
    ).toBe(true);
    expect(html).toContain("<title>FlawDot report · example.com</title>");
    expect(html.endsWith("</body></html>")).toBe(true);
  });

  it("has one style and nothing to fetch: no link, no script, no import, no web address", () => {
    const html = print(richReport(), true);
    expect(count(html, "<style")).toBe(1);
    for (const forbidden of [
      "<link",
      "<script",
      "@import",
      "http://",
      "https://fonts",
      "<button",
      "<iframe",
    ]) {
      expect(html, forbidden).not.toContain(forbidden);
    }
    expect(
      html.match(/url\([^)]*\)/g)?.every((url) => url.startsWith("url(data:font/woff2;base64,")),
    ).toBe(true);
  });

  it("embeds the fonts, and leaves them out when it is asked to", () => {
    expect(count(print(richReport(), true), "@font-face")).toBe(4);
    expect(print(richReport(), true)).toContain("font-weight:700");
    expect(count(print(), "@font-face")).toBe(0);
  });

  it("asks for the address of each screenshot once, with its path, and for no other file", () => {
    const spy = vi.fn(imageSrc);
    renderPrintHtml(richReport(), { labels: en, imageSrc: spy, embedFonts: false });
    expect(spy.mock.calls.map(([path]) => path)).toEqual([
      "runs/r/home-desktop.png",
      "runs/r/about-mobile.png",
    ]);
  });

  it("gives the same document every time", () => {
    expect(print()).toBe(print());
  });

  it("speaks the language of the report", () => {
    const html = renderPrintHtml(
      reportOf([page([item(suggestion)])], { run: { ...richReport().run, language: "it" } }),
      {
        labels: labelsFor("it"),
        imageSrc,
        embedFonts: false,
      },
    );
    expect(html).toContain('<html lang="it">');
    expect(html).toContain("Problemi principali");
    expect(html).toContain("Come si calcolano i punteggi");
    expect(html).toContain("Generato il 2026-12-29 10:16 UTC");
  });
});

describe("renderPrintHtml: what is left out", () => {
  const html = bodyOf(print());

  it("has no problem that was ignored", () => {
    expect(html).not.toContain(ignored.title);
  });

  it("has nothing of the comparison with the last run", () => {
    expect(html).not.toContain("Fixed since");
    expect(html).not.toContain("fd-card__badge");
    expect(html).not.toContain("still open");
  });

  it("shows the suggestions that the screen folds, and no button to open them", () => {
    expect(html).toContain(suggestion.title);
    expect(html).not.toContain("Show 1 more");
  });

  it("has no control: no button, no group of circles, no selected card", () => {
    expect(html).not.toContain("<button");
    expect(html).not.toContain('role="group"');
    expect(html).not.toContain("aria-current");
  });
});

describe("renderPrintHtml: the cover", () => {
  const html = print();
  const cover = html.slice(html.indexOf('class="fdp-cover"'), html.indexOf('class="fdp-section"'));

  it("says the site, the date in UTC, the score with its word, and how many captures were analyzed", () => {
    expect(cover).toContain("Report for example.com");
    expect(cover).toContain("Generated 2026-12-29 10:16 UTC");
    expect(cover).toContain("Needs work");
    expect(cover).toContain("2 of 4 captures analyzed");
  });

  it("lists the top problems with where they are, the most serious first", () => {
    const first = cover.indexOf("Low contrast");
    expect(first).toBeGreaterThan(-1);
    expect(cover.indexOf("Tap target too small")).toBeGreaterThan(-1);
    expect(cover.indexOf("Weak call to action")).toBeGreaterThan(first);
    expect(cover).toContain("/ · Desktop · circle 1");
    expect(cover).toContain("/about · Mobile · circle 1");
  });

  it("names the element that a problem is on, as text", () => {
    expect(cover).toContain('<q dir="auto">Buy now</q>');
  });

  it("says so when there is no problem", () => {
    const clean = print(reportOf([page([])]));
    expect(clean).toContain("No problems were found.");
  });
});

describe("renderPrintHtml: the pages", () => {
  const html = print();

  it("has a section for each page and viewport, in the order of the plan, with the address", () => {
    const headings = [...html.matchAll(/<h2 dir="auto">([^<]*)<\/h2>/g)].map((m) => m[1]);
    expect(headings).toEqual([
      "/ · Desktop",
      "/about · Mobile",
      "/contact · Desktop",
      "/pricing · Desktop",
    ]);
    expect(html).toContain('<p class="fdp-url" dir="auto">https://example.com/about</p>');
  });

  it("says why a page has no picture: the capture failed, or it was never reached", () => {
    expect(html).toContain("This page could not be captured: The page took too long to answer");
    expect(html).toContain("This page was not analyzed: the run ended before it got there.");
  });

  it("has the same cards as the screen, the same texts and the same numbers", () => {
    const data = stripForPrint(richReport());
    const home = data.pages[0]!;
    const screen = renderToStaticMarkup(
      <FindingList page={home} labels={en} selectedId={null} expandAll />,
    );
    expect(html).toContain(screen);
  });

  it("shows a problem of the whole page as a card with no circle", () => {
    expect(html).toContain(wholePage.title);
    expect(html).toContain("Whole page");
  });

  it("says that a page has no problem", () => {
    const clean = print(reportOf([page([])]));
    expect(clean).toContain("No problems were found on this page.");
  });

  it("shows the key of the circles with the discs as big as the circles are printed", () => {
    const home = html.slice(html.indexOf(HOME), html.indexOf(ABOUT));
    expect(home).toContain('class="fd-legend"');
    // 34 px at the width of the page: 686 / 1440 of 34 px.
    expect(home).toContain("width:16.2px");
  });
});

describe("renderPrintHtml: a screenshot that is taller than a page", () => {
  const html = print();
  const home = html.slice(html.indexOf(HOME), html.indexOf(ABOUT));

  it("is cut in slices, each with its caption, and every slice is as wide as the page", () => {
    expect(count(home, '<figure class="fdp-slice">')).toBe(3);
    expect(home).toContain("/ · Desktop (1/3)");
    expect(home).toContain("/ · Desktop (3/3)");
    expect(count(home, "width:686px")).toBeGreaterThanOrEqual(3);
  });

  it("looks at the next part of the picture in each slice, and draws the marks over the same part", () => {
    expect(home).toContain('viewBox="0 0 1440 1595"');
    expect(home).toContain('viewBox="0 1595 1440 1595"');
    expect(home).toContain('viewBox="0 3190 1440 810"');
  });

  it("uses the picture without marks, since it draws the marks itself", () => {
    expect(count(home, 'src="img/runs/r/home-desktop.png"')).toBe(3);
    expect(html).not.toContain("annotated");
  });

  it("draws a mark on the slice that it is on, and no caption for a picture that is not cut", () => {
    const [first, , third] = home.split('<figure class="fdp-slice">').slice(1);
    expect(first).toContain("<circle");
    expect(third).not.toContain("<circle");
    const about = html.slice(html.indexOf(ABOUT), html.indexOf(CONTACT));
    expect(count(about, '<figure class="fdp-slice">')).toBe(2);
  });
});

describe("renderPrintHtml: the method", () => {
  const html = print();
  const appendix = html.slice(html.indexOf('class="fdp-appendix"'));

  it("gives the weights and the formula that the scores were made with", () => {
    expect(appendix).toContain("How the scores are worked out");
    expect(appendix).toContain("UI: 25%");
    expect(appendix).toContain("Accessibility: 25%");
    expect(appendix).toContain("100 × e^(−penalty / 40)");
    expect(appendix).toContain("critical 10, medium 4, low 1");
    expect(appendix).toContain("adds 10% for each more element, up to ×2");
  });

  it("says that no AI was used when none was", () => {
    expect(appendix).toContain("No AI was used: only verified rules.");
  });

  it("names the model and the prompts when an AI wrote suggestions", () => {
    const base = richReport();
    const report = richReport({
      run: { ...base.run, ai: { kind: "subscription" }, entry: "mcp" },
      appendix: { ...base.appendix, promptVersions: { conversion: "1" }, needsReview: 3 },
    });
    const text = print(report);
    expect(text).toContain("AI model: Claude Code (subscription)");
    expect(text).toContain("Prompt versions: conversion 1");
    expect(text).toContain("3 places could not be decided by the rules");
  });

  it("explains the dash and n/a", () => {
    expect(appendix).toContain("— : the category was not analyzed.");
    expect(appendix).toContain("n/a : the category does not apply to the page.");
    expect(appendix).toContain("Not analyzed: UI, UX, Conversion");
  });
});

describe("renderPrintHtml: text that comes from the page", () => {
  const hostile = '<script>alert(1)</script> <img src=x onerror="alert(2)"> </style>';

  it("is text everywhere: in the titles, the cards, the address and the error message", () => {
    const bad = finding(1, "critical", {
      seed: 9,
      title: hostile,
      explanation: hostile,
      evidence: hostile,
    });
    const report = reportOf([
      page([item(bad, { name: hostile })]),
      page([], {
        url: 'https://example.com/x?a=<b>&c="d"',
        status: "failed",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: { ui: null, ux: null, accessibility: null, conversion: null },
        error: { code: "INTERNAL", message: hostile, retryable: false },
      }),
    ]);
    const html = print(report);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(count(html, "<style")).toBe(1);
    expect(count(html, "</style>")).toBe(1);
  });

  it("cannot reach the title of the document", () => {
    const report = reportOf([page([], { url: "http://localhost:3000/" })]);
    expect(print(report)).toContain("<title>FlawDot report · localhost:3000</title>");
  });
});
