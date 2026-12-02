import { MAX_AI_FINDINGS, MIN_AI_CONFIDENCE } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { promptVersion, renderInstructions, ruleKeySet, type PromptPack } from "../src/pack.js";

const pack: PromptPack = {
  id: "ui-visual",
  category: "ui",
  version: "3",
  template:
    "## Limits\nAt most {{MAX_FINDINGS}} findings, above {{MIN_CONFIDENCE}}.\nAgain {{MAX_FINDINGS}}.\n",
  ruleKeys: [
    { key: "weak-hierarchy", label: { en: "Weak hierarchy", it: "Gerarchia debole" } },
    { key: "crowded-layout", label: { en: "Crowded layout", it: "Layout affollato" } },
  ],
};

describe("promptVersion", () => {
  it("names the analyzer and the version of its pack", () => {
    expect(promptVersion(pack)).toBe("ui-visual@3");
  });
});

describe("renderInstructions", () => {
  it("fills in the limits from the constants of core-model, every time they appear", () => {
    const text = renderInstructions(pack, "en");

    expect(text).toContain(
      `At most ${String(MAX_AI_FINDINGS)} findings, above ${String(MIN_AI_CONFIDENCE)}.`,
    );
    expect(text).toContain(`Again ${String(MAX_AI_FINDINGS)}.`);
    expect(text).not.toContain("{{");
  });

  it("ends with the language of the report and changes nothing else between languages", () => {
    const english = renderInstructions(pack, "en");
    const italian = renderInstructions(pack, "it");

    expect(english.endsWith("in English.")).toBe(true);
    expect(italian.endsWith("in Italian.")).toBe(true);
    expect(english.replace("English", "Italian")).toBe(italian);
  });

  it("is the same text every time", () => {
    expect(renderInstructions(pack, "it")).toBe(renderInstructions(pack, "it"));
  });
});

describe("ruleKeySet", () => {
  it("holds the keys of the pack, and no label", () => {
    expect(ruleKeySet(pack)).toEqual(new Set(["weak-hierarchy", "crowded-layout"]));
    expect(ruleKeySet(pack).has("Weak hierarchy")).toBe(false);
  });
});
