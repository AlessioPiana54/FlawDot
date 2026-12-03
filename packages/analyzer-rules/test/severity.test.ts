import { describe, expect, it } from "vitest";
import { BEST_PRACTICE_TAG, severityOf as severityOfViolation } from "../src/severity.js";
import type { AxeImpact } from "../src/axe-results.js";

const of = (impact: AxeImpact | null, id = "some-rule", tags: readonly string[] = []) =>
  severityOfViolation({ id, impact, tags });

/** A rule that FlawDot weighs by the impact alone: no override, no best-practice tag (the call of the first tests). */
const severityOf = (impact: AxeImpact | null) => of(impact);

describe("severityOf: how bad an axe impact is for FlawDot", () => {
  it.each([
    ["critical", "critical"],
    ["serious", "critical"],
    ["moderate", "medium"],
    ["minor", "low"],
  ] as const)("axe %s is %s", (impact, severity) => {
    expect(severityOf(impact)).toBe(severity);
  });

  it("calls an impact that axe did not give medium: a violation always has one, but it must not crash", () => {
    expect(severityOf(null)).toBe("medium");
  });
});

describe("severityOf: the rules that FlawDot weighs on its own", () => {
  it("calls a best practice low whatever axe says, because it is advice and not a failure of a criterion", () => {
    for (const impact of ["critical", "serious", "moderate", "minor", null] as const) {
      expect(of(impact, "region", [BEST_PRACTICE_TAG, "cat.keyboard"])).toBe("low");
    }
  });

  it("matches the tag exactly: a tag that only starts like it does not count", () => {
    expect(of("serious", "x", ["best-practice-x"])).toBe("critical");
    expect(of("serious", "x", ["wcag2a", "best_practice"])).toBe("critical");
  });

  it("does not depend on where the tag is in the list", () => {
    expect(of("moderate", "x", ["wcag2a", BEST_PRACTICE_TAG])).toBe("low");
    expect(of("moderate", "x", [BEST_PRACTICE_TAG, "wcag2a"])).toBe("low");
  });

  it("calls target-size (WCAG 2.5.8) medium: a small target is a real barrier, but not a blocker like a missing name", () => {
    expect(of("serious", "target-size", ["wcag22aa", "wcag258"])).toBe("medium");
    expect(of("critical", "target-size", ["wcag22aa"])).toBe("medium");
    expect(of(null, "target-size", [])).toBe("medium");
  });

  it("lets the rule win over the tag", () => {
    expect(of("serious", "target-size", [BEST_PRACTICE_TAG])).toBe("medium");
  });

  it("keeps the impact for a rule that is neither: a tag of a WCAG criterion does not lower it", () => {
    expect(of("serious", "color-contrast", ["wcag2aa", "wcag143"])).toBe("critical");
  });

  it("looks a rule id up as data: an id that names something of every object is not a rule of the table", () => {
    for (const id of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      expect(of("serious", id)).toBe("critical");
    }
  });
});
