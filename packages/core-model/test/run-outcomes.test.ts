import { describe, expect, it } from "vitest";
import { captureOutcomeSchema, runSchema } from "../src/index.js";
import { pageTarget, run } from "./fixtures.js";

const done = {
  url: pageTarget.url,
  viewport: "desktop",
  status: "done",
  screenshot: { path: "shots/home-desktop.png", width: 1440, height: 900 },
  annotatedPath: "shots/home-desktop.annotated.png",
  analyzed: ["accessibility"],
  needsReview: 2,
  analysisFailures: 0,
} as const;

const failed = {
  url: pageTarget.url,
  viewport: "mobile",
  status: "failed",
  error: { code: "TIMEOUT", message: "The page took too long to load.", retryable: true },
} as const;

describe("captureOutcome", () => {
  it("accepts a capture that was done and one that failed", () => {
    expect(captureOutcomeSchema.parse(done)).toEqual(done);
    expect(captureOutcomeSchema.parse(failed)).toEqual(failed);
  });

  it("accepts a done capture that has no annotated picture", () => {
    expect(captureOutcomeSchema.safeParse({ ...done, annotatedPath: null }).success).toBe(true);
  });

  it("accepts the visible names of the elements that have a problem, by mark", () => {
    const named = { ...done, names: { "1": "Buy now", "12": "Terms" } };

    expect(captureOutcomeSchema.parse(named)).toEqual(named);
  });

  it.each([
    ["a name that is not text", { ...done, names: { "1": 5 } }],
    ["a name over 120 characters", { ...done, names: { "1": "x".repeat(121) } }],
    ["a key that is not a mark", { ...done, names: { first: "Buy now" } }],
    ["a mark that is zero", { ...done, names: { "0": "Buy now" } }],
  ])("rejects %s in the names", (_label, outcome) => {
    expect(captureOutcomeSchema.safeParse(outcome).success).toBe(false);
  });

  describe("notApplicable: the categories that an analyzer judged not to apply to the page", () => {
    it("is optional: an outcome without it is as before, and one with it keeps it", () => {
      expect(captureOutcomeSchema.parse(done)).not.toHaveProperty("notApplicable");
      const judged = { ...done, notApplicable: ["conversion"] };
      expect(captureOutcomeSchema.parse(judged)).toEqual(judged);
    });

    it("accepts several categories, and none (an empty list)", () => {
      expect(
        captureOutcomeSchema.safeParse({ ...done, notApplicable: ["conversion", "ux"] }).success,
      ).toBe(true);
      expect(captureOutcomeSchema.safeParse({ ...done, notApplicable: [] }).success).toBe(true);
    });

    it.each([
      ["a category twice", { ...done, notApplicable: ["conversion", "conversion"] }],
      ["an unknown category", { ...done, notApplicable: ["performance"] }],
      ["a category that is also analyzed", { ...done, notApplicable: ["accessibility"] }],
      ["a value that is not a list", { ...done, notApplicable: "conversion" }],
    ])("rejects %s", (_label, outcome) => {
      expect(captureOutcomeSchema.safeParse(outcome).success).toBe(false);
    });

    it("says which category is both: the message names the field", () => {
      const result = captureOutcomeSchema.safeParse({ ...done, notApplicable: ["accessibility"] });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path).toEqual(["notApplicable"]);
    });

    it("does not exist on a capture that failed: it has no analysis, and the field is dropped", () => {
      expect(captureOutcomeSchema.parse({ ...failed, notApplicable: ["conversion"] })).toEqual(
        failed,
      );
    });
  });

  it.each([
    ["a failed capture with no error", { ...failed, error: undefined }],
    ["a done capture with no screenshot", { ...done, screenshot: undefined }],
    ["a category twice", { ...done, analyzed: ["accessibility", "accessibility"] }],
    ["an unknown category", { ...done, analyzed: ["performance"] }],
    ["a negative needsReview", { ...done, needsReview: -1 }],
    ["a fractional count of failures", { ...done, analysisFailures: 0.5 }],
    ["an empty annotated path", { ...done, annotatedPath: "" }],
    ["an unknown status", { ...done, status: "skipped" }],
    ["a url that is not http", { ...done, url: "file:///etc/passwd" }],
  ])("rejects %s", (_label, outcome) => {
    expect(captureOutcomeSchema.safeParse(outcome).success).toBe(false);
  });
});

describe("run: what it recorded about its captures", () => {
  it("is still valid with none of the new fields: older runs have none", () => {
    expect(runSchema.safeParse(run).success).toBe(true);
  });

  it("accepts the summary of the analysis and the outcome of each capture", () => {
    const recorded = {
      ...run,
      needsReview: 2,
      analyzedCategories: ["accessibility"],
      captures: [done, failed],
    };

    expect(runSchema.parse(recorded)).toEqual(recorded);
  });

  it.each([
    [
      "an outcome for a page that is not in the run",
      { captures: [{ ...done, url: "http://localhost:3000/other" }] },
    ],
    [
      "an outcome for a viewport that is not in the run",
      { captures: [{ ...done, viewport: "tablet" }] },
    ],
    ["two outcomes for the same page and viewport", { captures: [done, done] }],
    ["a category twice in the summary", { analyzedCategories: ["ux", "ux"] }],
    ["a negative needsReview", { needsReview: -3 }],
  ])("rejects %s", (_label, extra) => {
    expect(runSchema.safeParse({ ...run, ...extra }).success).toBe(false);
  });
});
