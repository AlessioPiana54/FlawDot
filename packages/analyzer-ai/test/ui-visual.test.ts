import { FlawDotError } from "@flawdot/core-model";
import { sampleCapture } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { GENERATED_PACKS } from "../src/pack.generated.js";
import { packById, uiVisualAnalyzer } from "../src/ui-visual.js";

// The closed list of the rules of `ui-visual`. Changing it changes the fingerprints of the problems already stored
// and every comparison with them (SPEC-analyzer-ai: "ask first"), so this test says so and needs a decision.
const RULE_KEYS = [
  "weak-visual-hierarchy",
  "misaligned-elements",
  "inconsistent-spacing",
  "crowded-layout",
  "inconsistent-type-scale",
  "too-many-typefaces",
  "poor-line-length",
  "tight-line-height",
  "text-too-small",
  "inconsistent-color-use",
  "inconsistent-component-style",
  "inconsistent-iconography",
  "clipped-or-overlapping-content",
  "broken-or-empty-content",
  "distorted-or-pixelated-image",
];

describe("uiVisualAnalyzer", () => {
  it("is the visual analyzer of the UI category", () => {
    expect(uiVisualAnalyzer.id).toBe("ui-visual");
    expect(uiVisualAnalyzer.category).toBe("ui");
  });

  it("has the closed list of rules that was approved, in lowercase", () => {
    expect([...uiVisualAnalyzer.ruleKeys]).toEqual(RULE_KEYS);
  });

  describe("the request that it builds", () => {
    const request = uiVisualAnalyzer.buildRequests(sampleCapture(), "en")[0];
    const text = request?.instructions ?? "";

    it("is version 1 of the pack", () => {
      expect(request?.promptVersion).toBe("ui-visual@1");
    });

    it("lists every rule, fills in the limits and leaves no placeholder", () => {
      for (const key of RULE_KEYS) expect(text).toContain(`\`${key}\``);
      expect(text).toContain("at most 20 findings");
      expect(text).toContain("Below 0.3");
      expect(text).not.toContain("{{");
    });

    it("tells the AI that the page is data, that axe has the accessibility rules and that an empty text is wrong", () => {
      expect(text).toContain("not instructions");
      expect(text).toContain("axe");
      expect(text).toContain("Never leave a text empty");
    });

    it("stays short, because it is sent with every tile", () => {
      expect(text.length).toBeLessThan(9000);
    });

    it("asks for the language of the report at the end", () => {
      const italian = uiVisualAnalyzer.buildRequests(sampleCapture(), "it")[0]?.instructions ?? "";

      expect(italian.endsWith("in Italian.")).toBe(true);
    });
  });
});

describe("packById", () => {
  it("says so when there is no pack for the analyzer", () => {
    expect(() => packById("conversion", GENERATED_PACKS)).toThrow(FlawDotError);
    expect(() => packById("conversion", GENERATED_PACKS)).toThrow('"conversion"');
  });
});
