import { describe, expect, it } from "vitest";
import {
  defaultSettings,
  findingStateChangeSchema,
  fingerprintSchema,
  reportDataSchema,
  reportFindingSchema,
  reportPageSchema,
  setFindingStateInputSchema,
  settingsPatchSchema,
} from "../src/index.js";
import { RUN_ULID } from "./fixtures.js";

const FINGERPRINT = "a".repeat(64);

describe("the contracts of the history, the comparison and the ignore", () => {
  describe("setFindingStateInputSchema", () => {
    const input = { runId: RUN_ULID, fingerprint: FINGERPRINT, change: { kind: "open" } };

    it("takes the run, the fingerprint and the change, and the scope is the run by default", () => {
      expect(setFindingStateInputSchema.parse(input).scope).toBe("run");
      expect(setFindingStateInputSchema.parse({ ...input, scope: "all" }).scope).toBe("all");
    });

    it.each([
      ["a scope that does not exist", { ...input, scope: "project" }],
      ["a key that is not part of it", { ...input, projectId: "example.com" }],
      ["a fingerprint that is not a sha256", { ...input, fingerprint: "abc" }],
      ["a run that is not a ULID", { ...input, runId: "run-1" }],
    ])("refuses %s", (_what, candidate) => {
      expect(setFindingStateInputSchema.safeParse(candidate).success).toBe(false);
    });
  });

  describe("findingStateChangeSchema", () => {
    it("has no time, so a caller cannot say when it happened", () => {
      expect(
        findingStateChangeSchema.safeParse({
          kind: "ignored",
          reason: "false_positive",
          at: "2026-01-01T00:00:00.000Z",
        }).success,
      ).toBe(false);
    });

    it("takes a reason for an ignore and none for a reopen", () => {
      expect(
        findingStateChangeSchema.safeParse({ kind: "ignored", reason: "not_a_problem" }).success,
      ).toBe(true);
      expect(findingStateChangeSchema.safeParse({ kind: "ignored" }).success).toBe(false);
      expect(findingStateChangeSchema.safeParse({ kind: "open", reason: "x" }).success).toBe(false);
    });
  });

  it("fingerprintSchema wants 64 hex digits in lower case", () => {
    expect(fingerprintSchema.safeParse(FINGERPRINT).success).toBe(true);
    expect(fingerprintSchema.safeParse("A".repeat(64)).success).toBe(false);
    expect(fingerprintSchema.safeParse("a".repeat(63)).success).toBe(false);
  });

  describe("settingsPatchSchema", () => {
    it("takes some of the fields", () => {
      const { weights } = defaultSettings();
      expect(settingsPatchSchema.parse({ weights })).toEqual({ weights });
      expect(settingsPatchSchema.parse({})).toEqual({});
    });

    it("is strict like the settings, and keeps their rules", () => {
      expect(settingsPatchSchema.safeParse({ theme: "dark" }).success).toBe(false);
      const weights = { ...defaultSettings().weights, ui: 0.9 }; // the sum is not 1
      expect(settingsPatchSchema.safeParse({ weights }).success).toBe(false);
    });
  });

  describe("the optional fields of a report", () => {
    it("are not required, so a report saved before them still parses", () => {
      expect(reportFindingSchema.shape.comparison.isOptional()).toBe(true);
      expect(reportFindingSchema.shape.occurrences.isOptional()).toBe(true);
      expect(reportPageSchema.shape.fixed.isOptional()).toBe(true);
      expect(reportDataSchema.shape.comparedWith.isOptional()).toBe(true);
    });

    it("count a repeated problem from two, because one is not a repetition", () => {
      expect(reportFindingSchema.shape.occurrences.safeParse(1).success).toBe(false);
      expect(reportFindingSchema.shape.occurrences.safeParse(2).success).toBe(true);
    });

    it("compare a finding as new or still open, and never as fixed (a fixed one is not in the page any more)", () => {
      expect(reportFindingSchema.shape.comparison.safeParse("fixed").success).toBe(false);
      expect(reportFindingSchema.shape.comparison.safeParse("new").success).toBe(true);
    });
  });
});
