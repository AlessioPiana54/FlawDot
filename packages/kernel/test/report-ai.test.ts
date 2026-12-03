import { parseAiResponse, type AiFulfillment, type ReportData } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import {
  URL_A,
  fakeAiAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  scriptedAi,
} from "./support/fakes.js";

const suggestion = (mark: number, title: string, ruleKey = "weak-affordance") => ({
  mark,
  severity: "medium",
  ruleKey,
  title,
  explanation: "Why.",
  fix: "How.",
  evidence: null,
  principle: { code: null, label: "A principle" },
  confidence: 0.8,
});
const answerWith = (model: AiFulfillment["model"], findings: ReturnType<typeof suggestion>[]) => ({
  response: parseAiResponse({ findings }),
  model,
});

const tiled = () => fakeInput({ [forPage(URL_A)]: { tiled: true } });
const ux = fakeAiAnalyzer("ux-usability", "ux");

describe("the report of a run with the AI", () => {
  it("shows ten suggestions of a category, folds the rest, and still numbers and counts all of them", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) =>
      suggestion(1 + (i % 3), `Suggestion ${String(i)}`),
    );
    const ai = scriptedAi("subscription", (request) =>
      answerWith("claude-code", request.tile === 0 ? twelve : []),
    );
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: ai.factory });

    const handle = kernel.analyze(makePlan({ ai: { kind: "subscription" } }));
    await handle.done;
    const page = (await kernel.report(handle.runId)).pages[0];

    const aiFindings = page?.findings.filter((one) => one.finding.source.kind === "ai") ?? [];
    expect(aiFindings).toHaveLength(12);
    expect(aiFindings.every((one) => one.finding.number !== null)).toBe(true);
    expect(page?.suggestions).toHaveLength(1);
    expect(page?.suggestions?.[0]).toMatchObject({ category: "ux" });
    expect(page?.suggestions?.[0]?.shown).toHaveLength(10);
    expect(page?.suggestions?.[0]?.more).toHaveLength(2);
    expect(page?.groups?.find((one) => one.source === "ai")).toMatchObject({
      ruleKey: "weak-affordance",
      elements: 12,
    });
  });

  it("says which prompt each analyzer used, and the model, in the appendix", async () => {
    const ai = scriptedAi("subscription", () => answerWith("claude-code", []));
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: ai.factory });

    const handle = kernel.analyze(makePlan({ ai: { kind: "subscription" } }));
    await handle.done;
    const { appendix } = await kernel.report(handle.runId);

    expect(appendix.promptVersions).toEqual({ "ux-usability": "ux-usability@1" });
    expect(appendix.analyzedCategories).toEqual(["ux", "accessibility"]);
  });

  it("has no score for the categories of the AI when nobody answers, and the total is of the one that was analyzed", async () => {
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux] });

    const handle = kernel.analyze(makePlan());
    await handle.done;
    const page = (await kernel.report(handle.runId)).pages[0];

    expect(page?.categories).toEqual({ ui: null, ux: null, accessibility: 78, conversion: null });
    expect(page?.score).toBe(78);
    expect(page?.suggestions).toBeUndefined();
    expect(page?.groups).toHaveLength(1);
    expect((await kernel.report(handle.runId)).appendix.promptVersions).toBeUndefined();
  });
});

/** What is the same in two reports of the same thing made from the web and from Claude Code. */
function withoutTheWay(report: ReportData) {
  const clone = structuredClone(report) as ReportData;
  const way = { entry: clone.run.entry, ai: clone.run.ai, models: clone.appendix.models };
  clone.run = { ...clone.run, entry: "web", ai: { kind: "none" } };
  clone.appendix.models = [];
  for (const page of clone.pages) {
    for (const one of page.findings) {
      if (one.finding.source.kind === "ai") one.finding.source.model = "model";
    }
  }
  return { clone, way };
}

describe("the report from the web and from Claude Code", () => {
  const scenario = [suggestion(1, "One", "weak-affordance"), suggestion(2, "Two")];

  async function reportOf(entry: "web" | "mcp", mode: "byok" | "subscription") {
    const model = mode === "byok" ? "claude-sonnet-5-5" : "claude-code";
    const ai = scriptedAi(mode, (request) => answerWith(model, request.tile === 0 ? scenario : []));
    const { kernel } = makeKernel({ entry, input: tiled(), aiAnalyzers: [ux], ai: ai.factory });
    const plan = makePlan({
      ai:
        mode === "byok"
          ? { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" }
          : { kind: "subscription" },
    });
    const handle = kernel.analyze(plan);
    await handle.done;
    return kernel.report(handle.runId);
  }

  it("is the same in everything but the way it was made", async () => {
    const web = withoutTheWay(await reportOf("web", "byok"));
    const mcp = withoutTheWay(await reportOf("mcp", "subscription"));

    expect(web.clone).toEqual(mcp.clone);
    // The test is not empty: the two do differ in what was taken out.
    expect(web.way).not.toEqual(mcp.way);
    expect(
      web.clone.pages[0]?.findings.filter((one) => one.finding.source.kind === "ai"),
    ).toHaveLength(2);
  });
});
