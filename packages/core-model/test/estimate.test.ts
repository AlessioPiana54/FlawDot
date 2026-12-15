import { describe, expect, it } from "vitest";
import { ESTIMATE, estimateRun, type AiMode } from "../src/index.js";

const accurate: AiMode = { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" };
const economy: AiMode = { kind: "byok", model: "claude-haiku-5-5", tier: "economy" };
const none: AiMode = { kind: "none" };
const subscription: AiMode = { kind: "subscription" };

// The numbers are those of the prototype (docs/prototype/index.html, `calc`): captures = pages x viewports,
// minutes = max(1, round(captures x 0.22)), cost = captures x 0.0333.
describe("estimateRun", () => {
  it("gives 18 captures, 4 minutes and about $0.60 for 9 pages in 2 viewports", () => {
    const estimate = estimateRun({ pages: 9, viewports: 2, ai: accurate });
    expect(estimate.captures).toBe(18);
    expect(estimate.minutes).toBe(4);
    expect(estimate.costUsd).toBeCloseTo(0.5994, 6);
  });

  it("gives 40 captures and 9 minutes for 20 pages in 2 viewports", () => {
    const estimate = estimateRun({ pages: 20, viewports: 2, ai: accurate });
    expect(estimate.captures).toBe(40);
    expect(estimate.minutes).toBe(9);
    expect(estimate.costUsd).toBeCloseTo(1.332, 6);
  });

  it("takes at least one minute", () => {
    expect(estimateRun({ pages: 1, viewports: 1, ai: accurate }).minutes).toBe(1);
    expect(estimateRun({ pages: 1, viewports: 2, ai: accurate }).minutes).toBe(1);
  });

  it("counts a plan with no viewport as one viewport, like the prototype", () => {
    expect(estimateRun({ pages: 3, viewports: 0, ai: accurate }).captures).toBe(3);
  });

  it("has no pages to capture for no pages", () => {
    const estimate = estimateRun({ pages: 0, viewports: 2, ai: accurate });
    expect(estimate.captures).toBe(0);
    expect(estimate.costUsd).toBe(0);
  });

  it("costs a twentieth of the accurate level for the economy level", () => {
    const a = estimateRun({ pages: 9, viewports: 2, ai: accurate }).costUsd ?? Number.NaN;
    const e = estimateRun({ pages: 9, viewports: 2, ai: economy }).costUsd ?? Number.NaN;
    expect(e).toBeCloseTo(a / 20, 9);
    expect(ESTIMATE.costPerCaptureUsd.economy).toBeLessThan(ESTIMATE.costPerCaptureUsd.accurate);
  });

  it("has no cost without an API key (rules only) and with Claude Code (a subscription)", () => {
    expect(estimateRun({ pages: 9, viewports: 2, ai: none }).costUsd).toBeNull();
    expect(estimateRun({ pages: 9, viewports: 2, ai: subscription }).costUsd).toBeNull();
  });

  it("still gives the captures and the time when there is no cost", () => {
    expect(estimateRun({ pages: 9, viewports: 2, ai: none })).toEqual({
      captures: 18,
      minutes: 4,
      costUsd: null,
    });
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s as a number of pages",
    (pages) => {
      expect(() => estimateRun({ pages, viewports: 2, ai: none })).toThrow(/pages/);
    },
  );

  it.each([-1, 0.5, Number.NaN])("rejects %s as a number of viewports", (viewports) => {
    expect(() => estimateRun({ pages: 2, viewports, ai: none })).toThrow(/viewports/);
  });
});
