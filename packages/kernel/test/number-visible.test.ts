import { markIdSchema, type Finding, type FindingState } from "@flawdot/core-model";
import { findingId, fingerprint, makeFinding } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { numberVisible } from "../src/number-visible.js";

/** A problem on an element: the number follows the severity, then the height. */
const element = (n: number, overrides: Partial<Finding> = {}): Finding =>
  makeFinding({
    id: findingId(n),
    fingerprint: fingerprint(n.toString(16)),
    severity: "critical",
    location: {
      kind: "element",
      mark: markIdSchema.parse(n),
      selector: `#e${String(n)}`,
      box: { x: 0, y: n * 100, width: 10, height: 10 },
      count: 1,
    },
    ...overrides,
  });

const ignoredStates = (...digits: string[]): Map<string, FindingState> =>
  new Map(
    digits.map((digit) => [
      fingerprint(digit),
      { kind: "ignored", reason: "not_a_problem", at: "2026-01-01T00:00:00.000Z" } as const,
    ]),
  );

const numbers = (findings: readonly Finding[]): (number | null)[] => findings.map((f) => f.number);

describe("numberVisible", () => {
  it("numbers the findings 1..N from the top of the page when nothing is ignored", () => {
    const { all, visible } = numberVisible([element(3), element(1), element(2)], new Map());
    expect(numbers(all)).toEqual([3, 1, 2]);
    expect(numbers(visible).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 2, 3]);
  });

  it("gives an ignored finding no number, and numbers the others as if it were not there", () => {
    const stale = [element(1, { number: 1 }), element(2, { number: 2 }), element(3, { number: 3 })];
    const { all, visible } = numberVisible(stale, ignoredStates("1"));
    expect(numbers(all)).toEqual([null, 1, 2]);
    expect(visible.map((f) => f.id)).toEqual([findingId(2), findingId(3)]);
    expect(numbers(visible)).toEqual([1, 2]);
  });

  it("gives the old numbers back when the problem is no longer ignored", () => {
    const base = [element(1), element(2), element(3)];
    const ignored = numberVisible(base, ignoredStates("1")).all;
    expect(numbers(numberVisible(ignored, new Map()).all)).toEqual([1, 2, 3]);
  });

  it("keeps the order of the findings it is given in `all`", () => {
    const given = [element(2), element(1), element(3)];
    expect(numberVisible(given, ignoredStates("3")).all.map((f) => f.id)).toEqual(
      given.map((f) => f.id),
    );
  });

  it("leaves a problem of the whole page with no number", () => {
    const page = makeFinding({
      id: findingId(9),
      fingerprint: fingerprint("9"),
      location: { kind: "page" },
      number: null,
    });
    const { all, visible } = numberVisible([element(1), page], new Map());
    expect(numbers(all)).toEqual([1, null]);
    expect(visible).toHaveLength(2);
  });

  it("numbers each page and viewport on its own", () => {
    const other = element(5, { pageUrl: "https://example.com/about" });
    expect(numbers(numberVisible([element(1), other], new Map()).all)).toEqual([1, 1]);
  });

  it("does not change the findings it is given", () => {
    const given = [element(1, { number: 7 }), element(2)];
    const copy = structuredClone(given);
    numberVisible(given, ignoredStates("1"));
    expect(given).toEqual(copy);
  });

  it("treats a state that is not ignored as nothing", () => {
    const states = new Map<string, FindingState>([[fingerprint("1"), { kind: "open" }]]);
    expect(numbers(numberVisible([element(1)], states).all)).toEqual([1]);
  });
});
