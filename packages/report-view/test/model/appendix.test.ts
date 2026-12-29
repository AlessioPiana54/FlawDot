import { describe, expect, it } from "vitest";
import { appendixFacts } from "../../src/model/appendix.js";
import { finding, item, page, reportOf } from "../support/fixtures.js";

describe("appendixFacts: the method of the report", () => {
  it("gives the weights as percents, in the order of the categories", () => {
    expect(appendixFacts(reportOf([])).weights).toEqual([
      { category: "ui", percent: 25 },
      { category: "ux", percent: 25 },
      { category: "accessibility", percent: 25 },
      { category: "conversion", percent: 25 },
    ]);
  });

  it("gives the weights that were in force, to one decimal", () => {
    const report = reportOf([], {
      weights: { ui: 0.1, ux: 0.2, accessibility: 0.333, conversion: 0.367 },
    });
    expect(appendixFacts(report).weights.map((w) => w.percent)).toEqual([10, 20, 33.3, 36.7]);
  });

  it("gives the formula of the score as the report says it", () => {
    expect(appendixFacts(reportOf([])).formula).toEqual({
      scoreK: 40,
      penalty: { critical: 10, medium: 4, low: 1 },
      repeatStepPercent: 10,
      repeatCap: 2,
    });
  });

  it("says that no AI was used for a run of rules only", () => {
    const facts = appendixFacts(reportOf([]));
    expect(facts.ai).toBe("none");
    expect(facts.models).toEqual([]);
  });

  it("names the models by the labels of the report, and keeps one that it does not know as it is", () => {
    const base = reportOf([]);
    const report = reportOf([], {
      run: { ...base.run, ai: { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" } },
      appendix: { ...base.appendix, models: ["claude-haiku-5-5", "some-new-model"] },
    });
    const facts = appendixFacts(report);
    expect(facts.ai).toBe("byok");
    expect(facts.models).toEqual(["Claude Haiku 5.5", "Claude Sonnet 5.5", "some-new-model"]);
  });

  it("names Claude Code for a run through MCP, even when it wrote no problem", () => {
    const base = reportOf([]);
    const report = reportOf([], {
      run: { ...base.run, ai: { kind: "subscription" }, entry: "mcp" },
    });
    expect(appendixFacts(report).models).toEqual(["Claude Code (subscription)"]);
  });

  it("does not name a model twice", () => {
    const base = reportOf([]);
    const report = reportOf([], {
      run: { ...base.run, ai: { kind: "subscription" } },
      appendix: { ...base.appendix, models: ["claude-code"] },
    });
    expect(appendixFacts(report).models).toEqual(["Claude Code (subscription)"]);
  });

  it("lists the prompt versions by analyzer, and the count of places that need a review", () => {
    const base = reportOf([]);
    const report = reportOf([], {
      appendix: {
        ...base.appendix,
        promptVersions: { "ux-usability": "2", conversion: "1" },
        needsReview: 4,
      },
    });
    const facts = appendixFacts(report);
    expect(facts.promptVersions).toEqual([
      { analyzer: "conversion", version: "1" },
      { analyzer: "ux-usability", version: "2" },
    ]);
    expect(facts.needsReview).toBe(4);
  });

  it("has no prompt versions when the report has none", () => {
    expect(appendixFacts(reportOf([])).promptVersions).toEqual([]);
  });

  it("tells the categories that were analyzed and the ones that were not", () => {
    const facts = appendixFacts(reportOf([]));
    expect(facts.analyzedCategories).toEqual(["accessibility"]);
    expect(facts.notAnalyzed).toEqual(["ui", "ux", "conversion"]);
  });

  it("does not call a category not analyzed when it did not apply to any page", () => {
    const pages = [
      page([item(finding(1, "low"))], { notApplicable: ["conversion"] }),
      page([], { url: "https://example.com/b", notApplicable: ["conversion"] }),
    ];
    expect(appendixFacts(reportOf(pages)).notAnalyzed).toEqual(["ui", "ux"]);
  });

  it("still calls it not analyzed when it applied to one page", () => {
    const pages = [
      page([], { notApplicable: ["conversion"] }),
      page([], { url: "https://example.com/b" }),
    ];
    expect(appendixFacts(reportOf(pages)).notAnalyzed).toEqual(["ui", "ux", "conversion"]);
  });
});
