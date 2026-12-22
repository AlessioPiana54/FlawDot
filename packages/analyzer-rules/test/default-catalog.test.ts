import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { EXPLANATION_MAX, FIX_MAX, TITLE_MAX, type ReportLanguage } from "@flawdot/core-model";
import { AXE_TAGS } from "../src/axe-runner.js";
import { defaultCatalog } from "../src/default-catalog.js";
import en from "../src/catalog/en.json" with { type: "json" };
import it_ from "../src/catalog/it.json" with { type: "json" };

// The rules that the catalog must have a text for: the contract of Task 13 (the first 30) and of Task 13a (the other
// 61: every rule that axe runs with the tags of the analyzer). It is written here, and not read from the files, so that
// a rule that is dropped from the files fails a test.
const CATALOG_RULES = [
  "color-contrast",
  "image-alt",
  "link-name",
  "button-name",
  "label",
  "html-has-lang",
  "document-title",
  "heading-order",
  "empty-heading",
  "page-has-heading-one",
  "landmark-one-main",
  "region",
  "select-name",
  "input-button-name",
  "input-image-alt",
  "frame-title",
  "aria-hidden-focus",
  "aria-roles",
  "aria-valid-attr-value",
  "aria-required-attr",
  "aria-allowed-attr",
  "aria-input-field-name",
  "aria-command-name",
  "aria-required-children",
  "role-img-alt",
  "svg-img-alt",
  "list",
  "listitem",
  "target-size",
  "meta-viewport",
  "aria-hidden-body",
  "aria-valid-attr",
  "aria-prohibited-attr",
  "aria-conditional-attr",
  "aria-allowed-role",
  "aria-deprecated-role",
  "aria-required-parent",
  "aria-text",
  "aria-braille-equivalent",
  "aria-dialog-name",
  "aria-meter-name",
  "aria-progressbar-name",
  "aria-tab-name",
  "aria-toggle-field-name",
  "aria-tooltip-name",
  "aria-treeitem-name",
  "duplicate-id-aria",
  "area-alt",
  "object-alt",
  "video-caption",
  "no-autoplay-audio",
  "server-side-image-map",
  "bypass",
  "skip-link",
  "tabindex",
  "scrollable-region-focusable",
  "nested-interactive",
  "frame-focusable-content",
  "frame-title-unique",
  "frame-tested",
  "definition-list",
  "dlitem",
  "empty-table-header",
  "th-has-data-cells",
  "td-headers-attr",
  "scope-attr-valid",
  "table-duplicate-name",
  "form-field-multiple-labels",
  "label-title-only",
  "label-content-name-mismatch",
  "autocomplete-valid",
  "image-redundant-alt",
  "presentation-role-conflict",
  "landmark-banner-is-top-level",
  "landmark-contentinfo-is-top-level",
  "landmark-main-is-top-level",
  "landmark-no-duplicate-banner",
  "landmark-no-duplicate-contentinfo",
  "landmark-no-duplicate-main",
  "landmark-unique",
  "html-lang-valid",
  "html-xml-lang-mismatch",
  "valid-lang",
  "link-in-text-block",
  "avoid-inline-spacing",
  "meta-viewport-large",
  "meta-refresh",
  "blink",
  "marquee",
  "accesskeys",
  "summary-name",
];

const LANGUAGES: readonly ReportLanguage[] = ["en", "it"];
const FILES: Readonly<Record<ReportLanguage, Record<string, unknown>>> = { en, it: it_ };

const requireFrom = createRequire(import.meta.url);

describe("the catalog that FlawDot ships", () => {
  it("has the same 91 rules in English and in Italian, and no other", () => {
    expect(CATALOG_RULES).toHaveLength(91);
    expect(Object.keys(en).sort()).toEqual([...CATALOG_RULES].sort());
    expect(Object.keys(it_).sort()).toEqual([...CATALOG_RULES].sort());
  });

  it.each(LANGUAGES)(
    "gives a text for every rule in %s, inside the limits of a finding",
    (language) => {
      for (const rule of CATALOG_RULES) {
        const text = defaultCatalog.lookup(rule, language);
        expect(text, `${rule} in ${language}`).toBeDefined();
        expect(text?.title.trim()).not.toBe("");
        expect(text?.title.length).toBeLessThanOrEqual(TITLE_MAX);
        expect(text?.explanation.length).toBeLessThanOrEqual(EXPLANATION_MAX);
        expect(text?.fix.length).toBeLessThanOrEqual(FIX_MAX);
        expect(text?.explanation).not.toBe(text?.fix);
      }
    },
  );

  it.each(LANGUAGES)("has a different title in %s for every rule", (language) => {
    const titles = CATALOG_RULES.map((rule) => defaultCatalog.lookup(rule, language)?.title);
    expect(new Set(titles).size).toBe(CATALOG_RULES.length);
  });

  it("has Italian that is not a copy of the English", () => {
    for (const rule of CATALOG_RULES) {
      const english = defaultCatalog.lookup(rule, "en");
      const italian = defaultCatalog.lookup(rule, "it");
      expect(italian?.title, rule).not.toBe(english?.title);
      expect(italian?.explanation, rule).not.toBe(english?.explanation);
      expect(italian?.fix, rule).not.toBe(english?.fix);
    }
  });

  it.each(LANGUAGES)(
    "has no work marker, no template placeholder and no control character in %s",
    (language) => {
      for (const [rule, text] of Object.entries(FILES[language])) {
        const all = JSON.stringify(text);
        // The words of an unfinished text are put together here, so that this file does not carry them itself.
        for (const marker of ["TO" + "DO", "FIX" + "ME"]) expect(all, rule).not.toContain(marker);
        expect(all, rule).not.toMatch(/\$\{|\{\{|\p{Cc}/u);
      }
    },
  );

  it("is made of rules that axe really runs: a text for a rule that never runs would be dead", () => {
    const axe = requireFrom("axe-core") as {
      getRules: (tags: string[]) => { ruleId: string; tags: string[] }[];
    };
    const running = new Set(
      axe
        .getRules([...AXE_TAGS])
        .filter((rule) => !rule.tags.includes("experimental") && !rule.tags.includes("deprecated"))
        .map((rule) => rule.ruleId),
    );
    for (const rule of CATALOG_RULES) expect(running.has(rule), rule).toBe(true);
  });

  it("has a text for every rule that axe runs with the tags of the analyzer: none is left to the fallback", () => {
    const axe = requireFrom("axe-core") as {
      getRules: (tags: string[]) => { ruleId: string; tags: string[] }[];
    };
    // The same rules that a run selects: axe leaves out the ones tagged experimental or deprecated.
    const running = axe
      .getRules([...AXE_TAGS])
      .filter((rule) => !rule.tags.includes("experimental") && !rule.tags.includes("deprecated"))
      .map((rule) => rule.ruleId);
    expect(running.length).toBeGreaterThan(80);
    for (const language of LANGUAGES) {
      for (const rule of running) {
        expect(defaultCatalog.lookup(rule, language), `${rule} in ${language}`).toBeDefined();
      }
    }
  });

  it.each(LANGUAGES)("has a fix that is not a copy of the title in %s", (language) => {
    for (const [rule, text] of Object.entries(FILES[language])) {
      const { title, fix } = text as { title: string; fix: string };
      expect(fix.trim().toLowerCase(), rule).not.toBe(title.trim().toLowerCase());
    }
  });

  it("uses the same axe as the one that runs on the page, so the Italian of axe matches the rules", () => {
    const direct = (requireFrom("axe-core/package.json") as { version: string }).version;
    const playwrightRequire = createRequire(requireFrom.resolve("@axe-core/playwright"));
    const used = (playwrightRequire("axe-core/package.json") as { version: string }).version;
    expect(used).toBe(direct);
  });
});

describe("the rules that are not in the catalog", () => {
  it("use the Italian of axe in Italian, and the title of axe as the fix", () => {
    const text = defaultCatalog.lookup("duplicate-id", "it");
    expect(text?.title).toBeTruthy();
    expect(text?.explanation).toBeTruthy();
    expect(text?.fix).toBe(text?.title);
  });

  it("keep the English of axe in English", () => {
    expect(defaultCatalog.lookup("duplicate-id", "en")).toBeUndefined();
  });

  it("keep the English of axe in Italian too when axe has no Italian text for the rule", () => {
    expect(defaultCatalog.lookup("not-a-rule-of-axe", "it")).toBeUndefined();
    expect(defaultCatalog.lookup("another-rule-that-axe-lacks", "it")).toBeUndefined();
  });
});
