import { describe, expect, it } from "vitest";
import { languageForms } from "../src/languages.js";
import { templatePatterns } from "../src/pattern.js";
import type { PageDigest } from "../src/skeleton.js";
import { learnLanguages } from "../src/templates.js";

// A language with more than one subtag (`zh-Hant-TW`) is read whole, by its primary language, and by the ways a site
// writes it in its addresses in between.

const ORIGIN = "https://example.com";

describe("languageForms", () => {
  it.each([
    ["en", ["en"]],
    ["pt-BR", ["pt", "pt-br"]],
    ["zh-Hant-TW", ["zh", "zh-hant", "zh-hant-tw", "zh-tw"]],
    ["sr-Latn-RS", ["sr", "sr-latn", "sr-latn-rs", "sr-rs"]],
    ["es-419", ["es", "es-419"]],
  ])("writes %s as %j", (code, forms) => {
    expect(languageForms(code).sort()).toEqual(forms);
  });
});

describe("templatePatterns with a language of more than one subtag", () => {
  const patterns = (paths: string[], languages: Set<string>): string[] => [
    ...templatePatterns(
      paths.map((p) => `${ORIGIN}${p}`),
      languages,
    ).values(),
  ];

  it("takes each way of writing it for a language at the start of a path", () => {
    const declared = new Set(["zh-hant-tw", "en"]);
    for (const folder of ["zh", "zh-hant", "zh-tw", "zh-hant-tw", "ZH-Hant"]) {
      expect(patterns([`/${folder}/about`, `/${folder}/pricing`], declared)).toEqual([
        `/${folder}/about`,
        `/${folder}/pricing`,
      ]);
    }
    // `hant` alone, or `tw`, is not the language: a folder by that name is a section.
    expect(patterns(["/tw/about", "/tw/pricing"], declared)).toEqual(["/tw/:slug", "/tw/:slug"]);
    expect(patterns(["/hant/about", "/hant/pricing"], declared)).toEqual([
      "/hant/:slug",
      "/hant/:slug",
    ]);
  });
});

describe("learnLanguages with a language of more than one subtag", () => {
  const digest = (lang: string | null): PageDigest => ({ skeleton: new Set(), lang });

  it("learns the folder of a page whose `lang` is written in it in any of its ways", () => {
    const languages = new Set(["en"]);
    const digests = new Map([
      [`${ORIGIN}/zh-tw/about`, digest("zh-hant-tw")],
      [`${ORIGIN}/sr-latn/about`, digest("sr-latn-rs")],
      [`${ORIGIN}/pt-br/about`, digest("pt")],
      [`${ORIGIN}/es-419/x`, digest("es-419")],
    ]);
    expect(learnLanguages(digests, languages)).toBe(true);
    expect([...languages].sort()).toEqual(["en", "es-419", "sr-latn", "zh-tw"]);
  });

  it("does not learn a folder that is already a way of writing a declared language", () => {
    const languages = new Set(["zh-hant-tw"]);
    const digests = new Map([[`${ORIGIN}/zh-hant/about`, digest("zh-hant-tw")]]);
    expect(learnLanguages(digests, languages)).toBe(false);
    expect([...languages]).toEqual(["zh-hant-tw"]);
  });
});
