import { describe, expect, it } from "vitest";
import { stripForPrint } from "../../src/model/strip.js";
import { finding, item, page, reportOf } from "../support/fixtures.js";

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

const open = finding(1, "critical", { title: "Open one" });
const hidden = finding(null, "low", { seed: 8, title: "Ignored one" });
const gone = finding(3, "low", { seed: 9, title: "Fixed one" });
const comparedWith = {
  previousRunId: reportOf([]).run.id,
  previousStartedAt: "2026-12-01T10:00:00.000Z",
  new: 1,
  stillOpen: 2,
  fixed: 3,
};
const sample = () =>
  reportOf(
    [
      page(
        [
          item(open, { comparison: "new", name: "Buy", occurrences: 2 }),
          item(hidden, { ignored: true }),
        ],
        {
          fixed: [gone],
          suggestions: [{ category: "ux", shown: [open.id], more: [] }],
          notApplicable: ["conversion"],
        },
      ),
    ],
    { comparedWith },
  );

describe("stripForPrint: what the printed report leaves out", () => {
  it("drops the problems that were ignored", () => {
    const stripped = stripForPrint(sample());
    expect(stripped.pages[0]?.findings.map((entry) => entry.finding.id)).toEqual([open.id]);
  });

  it("drops the comparison with the last run: the badges, the fixed problems and the counts", () => {
    const stripped = stripForPrint(sample());
    expect(stripped.pages[0]?.findings[0]).not.toHaveProperty("comparison");
    expect(stripped.pages[0]).not.toHaveProperty("fixed");
    expect(stripped).not.toHaveProperty("comparedWith");
  });

  it("drops the folding of the suggestions, because the printed report shows them all", () => {
    expect(stripForPrint(sample()).pages[0]).not.toHaveProperty("suggestions");
  });

  it("keeps everything else as it is, circle numbers included", () => {
    const before = sample();
    const after = stripForPrint(before);
    const entry = after.pages[0]?.findings[0];
    expect(entry).toEqual({ finding: open, ignored: false, name: "Buy", occurrences: 2 });
    expect(entry?.finding.number).toBe(1);
    expect(after.pages[0]?.notApplicable).toEqual(["conversion"]);
    expect(after.pages[0]?.score).toBe(before.pages[0]?.score);
    expect(after.run).toEqual(before.run);
    expect(after.weights).toEqual(before.weights);
    expect(after.appendix).toEqual(before.appendix);
    expect(after.site).toEqual(before.site);
  });

  it("is the input minus the named parts and nothing else", () => {
    const before = sample();
    const after = stripForPrint(before);
    const expected = structuredClone(before) as unknown as Record<string, unknown>;
    delete expected["comparedWith"];
    for (const p of expected["pages"] as Record<string, unknown>[]) {
      delete p["fixed"];
      delete p["suggestions"];
      p["findings"] = (p["findings"] as Record<string, unknown>[])
        .filter((entry) => entry["ignored"] !== true)
        .map((entry) => {
          const copy = { ...entry };
          delete copy["comparison"];
          return copy;
        });
    }
    expect(after).toEqual(expected);
  });

  it("does not change what it is given", () => {
    const frozen = deepFreeze(sample());
    expect(() => stripForPrint(frozen)).not.toThrow();
    expect(frozen.pages[0]?.findings).toHaveLength(2);
    expect(frozen.comparedWith).toBeDefined();
  });

  it("works on a report that has nothing to strip", () => {
    const plain = reportOf([page([item(open)])]);
    expect(stripForPrint(plain)).toEqual(plain);
  });
});
