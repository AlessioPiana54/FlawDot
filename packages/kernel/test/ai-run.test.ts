import {
  FlawDotError,
  type AiAnalyzer,
  type AiFulfillment,
  parseAiResponse,
} from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import {
  URL_A,
  collect,
  draft,
  fakeAiAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  scriptedAi,
  typesOf,
} from "./support/fakes.js";

const empty: AiFulfillment = { response: parseAiResponse({ findings: [] }), model: "claude-code" };
const tiled = () => fakeInput({ [forPage(URL_A)]: { tiled: true } });
const ux = fakeAiAnalyzer("ux-usability", "ux");

describe("the fulfiller of a run", () => {
  it("is asked of the factory with the mode of the plan, once for each run", async () => {
    const modes: string[] = [];
    const { kernel } = makeKernel({
      ai: (mode) => {
        modes.push(mode.kind);
        return scriptedAi(mode.kind, () => empty).fulfiller;
      },
    });

    await kernel.analyze(makePlan({ ai: { kind: "subscription" } })).done;
    await kernel.analyze(makePlan()).done;

    expect(modes).toEqual(["subscription", "none"]);
  });

  it("leaves the AI steps off when the fulfiller says that nobody answers, whatever the plan says", async () => {
    const asked = scriptedAi("none", () => empty);
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: asked.factory });

    const events = await collect(kernel.analyze(makePlan({ ai: { kind: "subscription" } })));

    expect(typesOf(events)).not.toContain("phase:ai");
    expect(asked.requests).toEqual([]);
  });

  it("tells a factory that fails before the run has an id, and shows nothing of a stranger's error", () => {
    const failing = makeKernel({
      ai: () => {
        throw new Error("secret key sk-xyz");
      },
    }).kernel;
    const refusing = makeKernel({
      ai: () => {
        throw new FlawDotError("AI_AUTH", "No key.");
      },
    }).kernel;

    expect(() => failing.analyze(makePlan())).toThrow("could not be set up");
    expect(() => failing.analyze(makePlan())).not.toThrow("sk-xyz");
    expect(() => refusing.analyze(makePlan())).toThrow("No key.");
  });
});

describe("a draft of the AI that the finding schema refuses", () => {
  it("is a failure of that analyzer only: the page is captured, the rules stay, and the category has no score", async () => {
    const bad = { ...draft(), category: "ux", title: "   " } as never;
    const broken: AiAnalyzer = { ...ux, mergeTileDrafts: () => [bad] };
    const ai = scriptedAi("subscription", () => empty);
    const { kernel, storage } = makeKernel({
      input: tiled(),
      aiAnalyzers: [broken],
      ai: ai.factory,
    });

    const handle = kernel.analyze(makePlan({ ai: { kind: "subscription" } }));
    const events = await collect(handle);

    expect(typesOf(events)).not.toContain("capture_failed");
    expect(events.filter((one) => one.type === "analysis_failed")).toMatchObject([
      { analyzer: "ux-usability" },
    ]);
    const run = await storage.runs.get(handle.runId);
    expect(run.status).toBe("completed");
    expect(run.analyzedCategories).toEqual(["accessibility"]);
    expect(run.promptVersions).toBeUndefined();
    expect(await storage.findings.byRun(handle.runId)).toHaveLength(1);
  });
});
