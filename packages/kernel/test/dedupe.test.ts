import { AI_AXE_EQUIVALENTS, markIdSchema, type Finding } from "@flawdot/core-model";
import { findingId, makeFinding } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { dedupeAiAgainstRules } from "../src/dedupe.js";

let next = 0;
const element = (mark: number) =>
  ({
    kind: "element",
    mark: markIdSchema.parse(mark),
    selector: `#e${String(mark)}`,
    box: { x: 0, y: 0, width: 10, height: 10 },
    count: 1,
  }) as const;

/** A finding of an axe rule on the element `mark` (or on the page when `mark` is null). */
function rule(ruleId: string, mark: number | null): Finding {
  next += 1;
  return makeFinding({
    id: findingId(next),
    ruleKey: ruleId,
    source: { kind: "rule", engine: "axe-core", ruleId },
    location: mark === null ? { kind: "page" } : element(mark),
    number: null,
  });
}

/** A finding of the AI with a rule key, on the element `mark` (or on the page when `mark` is null). */
function ai(ruleKey: string, mark: number | null): Finding {
  next += 1;
  return makeFinding({
    id: findingId(next),
    category: "ux",
    ruleKey,
    source: { kind: "ai", confidence: 0.8, model: "claude-code" },
    location: mark === null ? { kind: "page" } : element(mark),
    number: null,
  });
}

describe("dedupeAiAgainstRules", () => {
  it("drops the AI finding that a rule of axe made on the same element, and keeps the rule", () => {
    const axe = rule("button-name", 3);
    const duplicate = ai("ambiguous-label-or-icon", 3);

    const { kept, dropped } = dedupeAiAgainstRules([duplicate, axe]);

    expect(kept).toEqual([axe]);
    expect(dropped).toEqual([duplicate]);
  });

  it("keeps the AI finding on another element", () => {
    const findings = [rule("button-name", 3), ai("ambiguous-label-or-icon", 4)];

    expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
  });

  it("keeps the AI finding when the rule is not one that says the same thing", () => {
    const findings = [rule("color-contrast", 3), ai("ambiguous-label-or-icon", 3)];

    expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
  });

  it("keeps a key that is not in the table, an other:<slug> key included", () => {
    const findings = [
      rule("button-name", 3),
      ai("weak-affordance", 3),
      ai("other:something-else", 3),
    ];

    expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
  });

  describe("a problem of the whole page", () => {
    it("is dropped when a rule of axe made an equivalent problem of the whole page, and the rule stays", () => {
      const axe = rule("page-has-heading-one", null);
      const duplicate = ai("hard-to-scan-content", null);

      const { kept, dropped } = dedupeAiAgainstRules([duplicate, axe]);

      expect(kept).toEqual([axe]);
      expect(dropped).toEqual([duplicate]);
    });

    it("stays when the rule of axe is on an element: only the same side is the same problem", () => {
      const mixed = [rule("heading-order", 5), ai("hard-to-scan-content", null)];

      expect(dedupeAiAgainstRules(mixed).kept).toEqual(mixed);
    });

    it("stays when the rule of the whole page is not one that says the same thing", () => {
      const findings = [rule("document-title", null), ai("hard-to-scan-content", null)];

      expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
    });

    it("stays when its key is not in the table, an other:<slug> key included", () => {
      const findings = [
        rule("page-has-heading-one", null),
        ai("weak-affordance", null),
        ai("other:something-else", null),
      ];

      expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
    });

    it("does not drop a problem on an element because of a rule of the whole page", () => {
      const findings = [rule("page-has-heading-one", null), ai("hard-to-scan-content", 5)];

      expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
    });

    it("looks at the source: a rule with the key of an AI rule does not drop the AI one", () => {
      const findings = [rule("hard-to-scan-content", null), ai("hard-to-scan-content", null)];

      expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
    });
  });

  it("drops the duplicate when any of the rules on that element is in the table", () => {
    const findings = [rule("color-contrast", 6), rule("label", 6), ai("form-friction", 6)];

    expect(dedupeAiAgainstRules(findings).dropped.map((one) => one.ruleKey)).toEqual([
      "form-friction",
    ]);
  });

  it("keeps the order of what it is given", () => {
    const a = ai("weak-affordance", 1);
    const b = rule("label", 2);
    const c = ai("form-friction", 7);
    const d = ai("no-way-out", 2);

    expect(dedupeAiAgainstRules([a, b, c, d]).kept).toEqual([a, b, c, d]);
  });

  it("tells the rules of each element apart, so that a rule on one element does not drop a finding on another", () => {
    const findings = [
      rule("button-name", 3),
      rule("label", 4),
      ai("ambiguous-label-or-icon", 4),
      ai("form-friction", 3),
    ];

    expect(dedupeAiAgainstRules(findings).dropped).toEqual([]);
  });

  it("looks at the source and not at the key: a finding of a rule with the key of an AI rule stays", () => {
    const findings = [rule("label", 2), rule("form-friction", 2)];

    expect(dedupeAiAgainstRules(findings).kept).toEqual(findings);
  });

  it("says nothing about an empty list", () => {
    expect(dedupeAiAgainstRules([])).toEqual({ kept: [], dropped: [] });
  });
});

describe("AI_AXE_EQUIVALENTS", () => {
  it("is the short table that was approved, with exact lowercase keys", () => {
    expect([...AI_AXE_EQUIVALENTS.keys()]).toEqual([
      "ambiguous-label-or-icon",
      "form-friction",
      "hard-to-scan-content",
      "empty-or-placeholder-state",
    ]);
    expect([...AI_AXE_EQUIVALENTS.values()].map((ids) => ids.size)).toEqual([8, 3, 5, 1]);
    for (const [key, ids] of AI_AXE_EQUIVALENTS) {
      expect(key).toBe(key.toLowerCase());
      for (const id of ids) expect(id).toBe(id.toLowerCase());
    }
  });
});
