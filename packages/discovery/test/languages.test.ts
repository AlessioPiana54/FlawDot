import { describe, expect, it, vi } from "vitest";
import { MAX_LANGUAGES, declaredLanguages } from "../src/languages.js";
import { expectNoBlowUp } from "./support/budget.js";

// Tests that read inputs of megabytes are given more than the default 5 s: a runner that is busy with other work (the
// browser tests) can take several times longer, and slow is not what they check.
vi.setConfig({ testTimeout: 30_000 });

const read = (markup: string): string[] => {
  const into = new Set<string>();
  declaredLanguages(markup, into);
  return [...into].sort();
};

describe("declaredLanguages", () => {
  it("reads the lang of the page", () => {
    expect(read('<html lang="en"><head></head><body></body></html>')).toEqual(["en"]);
  });

  it("reads the hreflang of the alternate links in the head", () => {
    const head =
      '<link rel="alternate" hreflang="it" href="/it/"><link rel="alternate" hreflang="de" href="/de/">';
    expect(read(`<html><head>${head}</head><body></body></html>`)).toEqual(["de", "it"]);
  });

  it("reads the xhtml:link of a sitemap", () => {
    const sitemap =
      '<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>https://a.test/en/</loc>' +
      '<xhtml:link rel="alternate" hreflang="en" href="https://a.test/en/"/>' +
      '<xhtml:link rel="alternate" hreflang="fr" href="https://a.test/fr/"/></url></urlset>';
    expect(read(sitemap)).toEqual(["en", "fr"]);
  });

  it("takes a link only when its rel says alternate, in any case and among other words", () => {
    expect(
      read('<link rel="stylesheet" hreflang="it"><link rel="ALTERNATE" hreflang="fr">'),
    ).toEqual(["fr"]);
    expect(read('<link rel="alternate stylesheet" hreflang="es">')).toEqual(["es"]);
    expect(read('<link hreflang="it">')).toEqual([]);
  });

  it("writes a code in lower case with a hyphen", () => {
    expect(read('<html lang="pt_BR">')).toEqual(["pt-br"]);
    expect(read('<link rel="alternate" hreflang=" EN-us ">')).toEqual(["en-us"]);
  });

  it("leaves out x-default, empty values and what is not a language code", () => {
    expect(read('<link rel="alternate" hreflang="x-default">')).toEqual([]);
    expect(read('<html lang="">')).toEqual([]);
    expect(read('<link rel="alternate" hreflang="not a language">')).toEqual([]);
    expect(read('<link rel="alternate" hreflang="e">')).toEqual([]);
    expect(read(`<link rel="alternate" hreflang="${"a".repeat(40)}">`)).toEqual([]);
  });

  it("takes the lang of the first html tag only, and nothing from the body", () => {
    expect(read('<html lang="en"><body><html lang="fr"><div lang="de"></div>')).toEqual(["en"]);
    expect(
      read('<html><head></head><body><link rel="alternate" hreflang="it"></body></html>'),
    ).toEqual([]);
  });

  it("takes the lang of the first html tag, also when the second one comes before any body", () => {
    expect(read('<html lang="en"><html lang="fr">')).toEqual(["en"]);
  });

  it("leaves out a code that has the form of one but is longer than any language tag", () => {
    expect(read('<html lang="en-abcdefgh-abcdefgh-abcdefgh-abcdefgh-abcdefgh">')).toEqual([]);
    expect(read('<html lang="en-abcdefgh-abcdefgh-abcdefgh">')).toEqual([
      "en-abcdefgh-abcdefgh-abcdefgh",
    ]);
  });

  it("stops at the number of languages that a page may say", () => {
    const codes = Array.from(
      { length: MAX_LANGUAGES + 50 },
      (_, index) =>
        `<link rel="alternate" hreflang="en-${String.fromCharCode(97 + (index % 26))}${String.fromCharCode(97 + Math.floor(index / 26))}">`,
    ).join("");
    expect(read(codes)).toHaveLength(MAX_LANGUAGES);
  });

  it("is not slowed down by input made to be slow", () => {
    const normal = '<link rel="alternate" hreflang="it" href="/it/">'.repeat(2000);
    expectNoBlowUp(
      () => read("<link ".repeat(400_000)),
      () => read(normal.repeat(8)),
    );
    expectNoBlowUp(
      () => read('<link rel="alternate" hreflang="'.repeat(200_000)),
      () => read(normal.repeat(8)),
    );
  });
});
