import { describe, expect, it } from "vitest";
import { topProblems } from "../../src/model/cover.js";
import { finding, item, page, reportOf } from "../support/fixtures.js";

describe("topProblems: the ties", () => {
  it("puts a verified problem before an AI suggestion that is as sure and as serious", () => {
    const sure = finding(1, "critical", { seed: 1, ruleKey: "ai-sure", ai: 1 });
    const verified = finding(2, "critical", { seed: 2, ruleKey: "rule" });
    const report = reportOf([page([item(sure), item(verified)])]);
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual(["rule", "ai-sure"]);
  });

  it("keeps the order of the plan, and not the order of the identifiers, when the rest is equal", () => {
    const first = finding(1, "low", { seed: 30, ruleKey: "first-in-plan" });
    const second = finding(2, "low", { seed: 20, ruleKey: "second-in-plan" });
    const report = reportOf([page([item(first), item(second)])]);
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual([
      "first-in-plan",
      "second-in-plan",
    ]);
  });

  it("does not look at the problems of a page that was not captured", () => {
    const stale = finding(1, "critical", { seed: 5, ruleKey: "stale" });
    const report = reportOf([
      page([item(stale)], {
        status: "failed",
        screenshot: null,
        annotatedPath: null,
        score: null,
        band: null,
        categories: { ui: null, ux: null, accessibility: null, conversion: null },
        error: { code: "TIMEOUT", message: "m", retryable: true },
      }),
    ]);
    expect(topProblems(report)).toEqual([]);
  });

  it("orders two problems that rank the same by where the best of each is in the plan, not by where each was first seen", () => {
    const firstSeenLow = finding(1, "low", { seed: 41, ruleKey: "g1" });
    const critical2 = finding(2, "critical", { seed: 42, ruleKey: "g2" });
    const critical1 = finding(3, "critical", { seed: 43, ruleKey: "g1" });
    const report = reportOf([page([item(firstSeenLow), item(critical2), item(critical1)])]);
    // g1 was seen first, but its critical member comes after the critical member of g2.
    expect(topProblems(report).map((p) => p.finding.ruleKey)).toEqual(["g2", "g1"]);
  });
});
