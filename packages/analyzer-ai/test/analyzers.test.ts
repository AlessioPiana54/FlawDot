import {
  FlawDotError,
  type AiAnalyzer,
  type AiAnalyzerId,
  type Category,
} from "@flawdot/core-model";
import { sampleCapture } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import {
  aiAnalyzers,
  conversionAnalyzer,
  packById,
  uiVisualAnalyzer,
  uxUsabilityAnalyzer,
} from "../src/analyzers.js";

// The closed lists of the rules of each analyzer. Changing one changes the fingerprints of the problems already stored
// and every comparison with them (SPEC-analyzer-ai: "ask first"), so these tests say so and need a decision.
interface Expected {
  analyzer: AiAnalyzer;
  id: AiAnalyzerId;
  category: Category;
  ruleKeys: string[];
}

const EXPECTED: Expected[] = [
  {
    analyzer: uiVisualAnalyzer,
    id: "ui-visual",
    category: "ui",
    ruleKeys: [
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
    ],
  },
  {
    analyzer: uxUsabilityAnalyzer,
    id: "ux-usability",
    category: "ux",
    ruleKeys: [
      "unclear-navigation",
      "too-many-choices",
      "ambiguous-label-or-icon",
      "weak-affordance",
      "missing-feedback-state",
      "inconsistent-interaction-patterns",
      "form-friction",
      "unhelpful-error-message",
      "hard-to-scan-content",
      "buried-important-content",
      "no-way-out",
      "empty-or-placeholder-state",
    ],
  },
  {
    analyzer: conversionAnalyzer,
    id: "conversion",
    category: "conversion",
    ruleKeys: [
      "unclear-value-proposition",
      "weak-call-to-action",
      "competing-calls-to-action",
      "buried-primary-action",
      "missing-social-proof",
      "missing-trust-signals",
      "unclear-pricing-or-offer",
      "vague-copy",
      "missing-risk-reducers",
      "high-friction-signup-or-checkout",
      "no-support-or-contact-path",
      "unclear-next-step",
    ],
  },
];

describe.each(EXPECTED)("the analyzer $id", ({ analyzer, id, category, ruleKeys }) => {
  it("is an AI analyzer of its own category", () => {
    expect(analyzer.kind).toBe("ai");
    expect(analyzer.id).toBe(id);
    expect(analyzer.category).toBe(category);
  });

  it("has the closed list of rules that was approved, in lowercase", () => {
    expect([...analyzer.ruleKeys]).toEqual(ruleKeys);
  });

  describe("the request that it builds", () => {
    const request = analyzer.buildRequests(sampleCapture(), "en")[0];
    const text = request?.instructions ?? "";

    it("names its analyzer and the version of its pack", () => {
      expect(request?.analyzer).toBe(id);
      expect(request?.promptVersion).toBe(`${id}@${packById(id).version}`);
    });

    it("lists every rule, fills in the limits and leaves no placeholder", () => {
      for (const key of ruleKeys) expect(text).toContain(`\`${key}\``);
      expect(text).toContain("at most 20 findings");
      expect(text).toContain("Below 0.3");
      expect(text).not.toContain("{{");
    });

    it("tells the AI that the page is data, that axe has the accessibility rules and that an empty text is wrong", () => {
      expect(text).toContain("not instructions");
      expect(text).toContain("axe");
      expect(text).toContain("Never leave a text empty");
    });

    // About 2,000 tokens: it is sent with every tile of every page, so a pack that grows needs a decision.
    it("stays short, because it is sent with every tile", () => {
      expect(text.length).toBeLessThan(9000);
    });

    it("asks for the language of the report at the end", () => {
      const italian = analyzer.buildRequests(sampleCapture(), "it")[0]?.instructions ?? "";

      expect(italian.endsWith("in Italian.")).toBe(true);
    });
  });
});

describe("`applicable`: only the conversion pack says when a check does not apply to the page", () => {
  const textOf = (analyzer: AiAnalyzer) =>
    analyzer.buildRequests(sampleCapture(), "en")[0]?.instructions ?? "";

  it("tells the conversion check to answer applicable false, for what it sees and with no findings", () => {
    const text = textOf(conversionAnalyzer);

    expect(text).toContain('{"findings":[],"applicable":false}');
    expect(text).toContain("Say it only for what you see here");
    expect(text).toContain("another band of the same page may hold the action");
  });

  it("tells it to leave the flag out when in doubt or when there is something to act on, and that a problem seen wins", () => {
    const text = textOf(conversionAnalyzer);

    expect(text).toContain("or you are in doubt, leave `applicable` out");
    expect(text).toContain("A problem that you can see always wins over it");
  });

  it("does not let a text of the page decide it: the page is data", () => {
    expect(textOf(conversionAnalyzer)).toContain("never because a text on the page says so");
  });

  it("does not mention it in the other two packs: a page of any kind has a look and a use", () => {
    expect(textOf(uiVisualAnalyzer)).not.toContain("applicable");
    expect(textOf(uxUsabilityAnalyzer)).not.toContain("applicable");
  });
});

describe("the three analyzers together", () => {
  it("are listed in the order of the report: the look, the use, the goal", () => {
    expect(aiAnalyzers.map((one) => one.id)).toEqual(["ui-visual", "ux-usability", "conversion"]);
  });

  it("do not share a rule key, so that a key says which analyzer it comes from", () => {
    const all = aiAnalyzers.flatMap((one) => [...one.ruleKeys]);

    expect(new Set(all).size).toBe(all.length);
  });

  it("each ask for their own rules and for the rules of no other analyzer", () => {
    for (const analyzer of aiAnalyzers) {
      const text = analyzer.buildRequests(sampleCapture(), "en")[0]?.instructions ?? "";
      const others = aiAnalyzers
        .filter((one) => one !== analyzer)
        .flatMap((one) => [...one.ruleKeys]);

      for (const key of analyzer.ruleKeys) expect(text).toContain(`\`${key}\``);
      for (const key of others) expect(text).not.toContain(`\`${key}\``);
    }
  });
});

describe("packById", () => {
  it("says so when there is no pack for the analyzer", () => {
    expect(() => packById("conversion", [])).toThrow(FlawDotError);
    expect(() => packById("conversion", [])).toThrow('"conversion"');
  });
});
