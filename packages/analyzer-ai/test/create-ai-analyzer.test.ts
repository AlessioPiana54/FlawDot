import { sampleCapture } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { createAiAnalyzer } from "../src/create-ai-analyzer.js";
import { renderInstructions } from "../src/pack.js";
import { draft } from "./support/drafts.js";
import { testPack } from "./support/pack.js";

describe("createAiAnalyzer", () => {
  const analyzer = createAiAnalyzer(testPack);

  it("is an AI analyzer of the category of its pack, and states the keys of its rules", () => {
    expect(analyzer.kind).toBe("ai");
    expect(analyzer.id).toBe("ui-visual");
    expect(analyzer.category).toBe("ui");
    expect(analyzer.ruleKeys).toEqual(new Set(["weak-hierarchy", "crowded-layout"]));
  });

  it("builds the requests of its pack", () => {
    const capture = sampleCapture();

    const requests = analyzer.buildRequests(capture, "it");

    expect(requests).toHaveLength(1);
    expect(requests[0]?.analyzer).toBe("ui-visual");
    expect(requests[0]?.language).toBe("it");
    expect(requests[0]?.instructions).toBe(renderInstructions(testPack, "it"));
  });

  it("merges the tiles as every analyzer does", () => {
    const tiles = [
      [draft({ mark: 2, title: "a" })],
      [draft({ mark: 2, confidence: 0.9, title: "b" })],
    ];

    expect(analyzer.mergeTileDrafts(tiles).map((one) => one.title)).toEqual(["b"]);
  });

  it("works the same for another pack, without any new code", () => {
    const conversion = createAiAnalyzer({
      ...testPack,
      id: "conversion",
      category: "conversion",
      ruleKeys: [{ key: "weak-cta", label: { en: "Weak call to action", it: "Invito debole" } }],
    });

    expect(conversion.id).toBe("conversion");
    expect(conversion.category).toBe("conversion");
    expect(conversion.ruleKeys).toEqual(new Set(["weak-cta"]));
    expect(conversion.buildRequests(sampleCapture(), "en")[0]?.analyzer).toBe("conversion");
  });
});
