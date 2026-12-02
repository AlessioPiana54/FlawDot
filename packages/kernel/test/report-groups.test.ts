import { markIdSchema, type Finding, type ReportFinding } from "@flawdot/core-model";
import { findingId, makeFinding } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { groupByRule, suggestionLists } from "../src/report-groups.js";

let next = 0;
const place = (mark: number | null, count = 1): Finding["location"] =>
  mark === null
    ? { kind: "page" }
    : {
        kind: "element",
        mark: markIdSchema.parse(mark),
        selector: `#e${String(mark)}`,
        box: { x: 0, y: 0, width: 10, height: 10 },
        count,
      };

interface Spec {
  ruleKey?: string;
  category?: Finding["category"];
  severity?: Finding["severity"];
  ai?: number; // confidence of a suggestion of the AI; absent is a rule of axe
  number?: number | null;
  mark?: number | null;
  count?: number;
  title?: string;
}

function entry(spec: Spec = {}, ignored = false): ReportFinding {
  next += 1;
  const mark = spec.mark === undefined ? (spec.number ?? null) : spec.mark;
  return {
    ignored,
    finding: makeFinding({
      id: findingId(next),
      category: spec.category ?? "accessibility",
      severity: spec.severity ?? "medium",
      ruleKey: spec.ruleKey ?? "image-alt",
      title: spec.title ?? "A title",
      source:
        spec.ai === undefined
          ? { kind: "rule", engine: "axe-core", ruleId: spec.ruleKey ?? "image-alt" }
          : { kind: "ai", confidence: spec.ai, model: "claude-code" },
      location: place(mark, spec.count),
      number: spec.number === undefined ? null : spec.number,
    }),
  };
}

describe("suggestionLists", () => {
  it("shows the first ten of a category and folds the rest", () => {
    const entries = Array.from({ length: 12 }, (_, i) =>
      entry({ category: "ux", ai: 0.5, number: i + 1, ruleKey: `rule-${String(i)}` }),
    );

    const [list] = suggestionLists(entries);

    expect(list?.category).toBe("ux");
    expect(list?.shown).toHaveLength(10);
    expect(list?.more).toHaveLength(2);
  });

  it("folds the least important: severity first, then how sure the AI is, then the number", () => {
    const low = entry({ category: "ux", ai: 0.99, severity: "low", number: 1 });
    const sure = entry({ category: "ux", ai: 0.9, severity: "critical", number: 5 });
    const unsure = entry({ category: "ux", ai: 0.4, severity: "critical", number: 2 });
    const tieA = entry({ category: "ux", ai: 0.4, severity: "critical", number: 4 });

    const [list] = suggestionLists([low, unsure, tieA, sure]);

    expect(list?.shown).toEqual([sure, unsure, tieA, low].map((one) => one.finding.id));
  });

  it("puts the ones with no number after the ones that have one when all else is the same", () => {
    const page = entry({ category: "ux", ai: 0.5, severity: "low", mark: null, number: null });
    const circle = entry({ category: "ux", ai: 0.5, severity: "low", number: 3 });

    const [list] = suggestionLists([page, circle]);

    expect(list?.shown).toEqual([circle.finding.id, page.finding.id]);
  });

  it("makes one list for each category that has suggestions, in the order of the categories", () => {
    const lists = suggestionLists([
      entry({ category: "conversion", ai: 0.5, number: 1 }),
      entry({ category: "ui", ai: 0.5, number: 2 }),
      entry({ category: "ui", ai: 0.5, number: 3, ruleKey: "other" }),
    ]);

    expect(lists.map((one) => [one.category, one.shown.length])).toEqual([
      ["ui", 2],
      ["conversion", 1],
    ]);
  });

  it("never folds a finding of a rule, and leaves out the ignored ones", () => {
    const rules = Array.from({ length: 12 }, (_, i) =>
      entry({ number: i + 1, ruleKey: `r${String(i)}` }),
    );
    const ignored = entry({ category: "ux", ai: 0.9, number: 20 }, true);

    expect(suggestionLists([...rules, ignored])).toEqual([]);
  });

  it("is empty when there is nothing from the AI", () => {
    expect(suggestionLists([])).toEqual([]);
  });
});

describe("groupByRule", () => {
  it("makes one entry of the findings of a rule, with the circles in order and the count of axe", () => {
    const entries = [
      entry({ number: 8, count: 33 }),
      entry({ number: 3, count: 33 }),
      entry({ number: 4, count: 33 }),
    ];

    const [group] = groupByRule(entries);

    expect(group).toMatchObject({
      ruleKey: "image-alt",
      category: "accessibility",
      source: "rule",
      title: "A title",
      elements: 33,
      numbers: [3, 4, 8],
      onPage: false,
    });
    expect(group?.findingIds).toEqual(entries.map((one) => one.finding.id));
  });

  it("counts the members for the AI, which has one finding for each element", () => {
    const [group] = groupByRule([
      entry({ category: "ux", ai: 0.5, number: 1, ruleKey: "weak-affordance" }),
      entry({ category: "ux", ai: 0.5, number: 2, ruleKey: "weak-affordance" }),
    ]);

    expect(group).toMatchObject({ source: "ai", elements: 2, numbers: [1, 2] });
  });

  it("says that one of the members is about the whole page, with no circle", () => {
    const [group] = groupByRule([entry({ number: 1 }), entry({ mark: null, number: null })]);

    expect(group).toMatchObject({ onPage: true, numbers: [1], elements: 2 });
  });

  it("takes the most serious severity of the members", () => {
    const [group] = groupByRule([
      entry({ number: 1, severity: "low" }),
      entry({ number: 2, severity: "critical" }),
      entry({ number: 3, severity: "medium" }),
    ]);

    expect(group?.severity).toBe("critical");
  });

  it("keeps a rule of axe and a suggestion of the AI with the same key apart, and a category apart", () => {
    const groups = groupByRule([
      entry({ number: 1, ruleKey: "same" }),
      entry({ ai: 0.5, number: 2, ruleKey: "same" }),
      entry({ category: "ux", ai: 0.5, number: 3, ruleKey: "same" }),
    ]);

    expect(groups).toHaveLength(3);
  });

  it("leaves the ignored findings out, and a group that has only those", () => {
    const groups = groupByRule([
      entry({ number: 1 }, true),
      entry({ number: 2, ruleKey: "other-rule" }),
    ]);

    expect(groups.map((one) => one.ruleKey)).toEqual(["other-rule"]);
  });

  it("puts the groups in order of severity, then of their first circle, then of the key", () => {
    const groups = groupByRule([
      entry({ number: 5, ruleKey: "b", severity: "medium" }),
      entry({ number: 2, ruleKey: "c", severity: "medium" }),
      entry({ number: 9, ruleKey: "a", severity: "critical" }),
      entry({ mark: null, number: null, ruleKey: "p", severity: "medium" }),
      entry({ number: 5, ruleKey: "a2", severity: "medium" }),
    ]);

    expect(groups.map((one) => one.ruleKey)).toEqual(["a", "c", "a2", "b", "p"]);
  });

  it("is empty when there is nothing", () => {
    expect(groupByRule([])).toEqual([]);
  });
});
