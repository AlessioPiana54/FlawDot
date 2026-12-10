import { FlawDotError, parseAiResponse, type AiFulfillment } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { AI_CLOSED_MESSAGE } from "../src/ai-session.js";
import {
  collect,
  fakeAiAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  scriptedAi,
  target,
  typesOf,
} from "./support/fakes.js";

const empty: AiFulfillment = { response: parseAiResponse({ findings: [] }), model: "claude-code" };
const url = (n: number): string => `https://example.com/page-${String(n)}`;
const pages = (count: number) => Array.from({ length: count }, (_, n) => target(url(n)));
const analyzers = (each: number) => [
  fakeAiAnalyzer("ux-usability", "ux", { requests: each }),
  fakeAiAnalyzer("conversion", "conversion", { requests: each, ruleKeys: ["weak-call-to-action"] }),
  fakeAiAnalyzer("ui-visual", "ui", { requests: each, ruleKeys: ["spacing"] }),
];
const plan = (count: number, kind: "subscription" | "byok" = "subscription") =>
  makePlan({
    pages: pages(count),
    ai: kind === "byok" ? { kind: "byok", model: "m", tier: "accurate" } : { kind },
  });

describe("the cap of the AI tasks", () => {
  it("leaves out the analyzer that does not fit in the page, whole, and tells it once for the run", async () => {
    const ai = scriptedAi("subscription", () => empty);
    const { kernel, storage } = makeKernel({ aiAnalyzers: analyzers(6), ai: ai.factory });

    const handle = kernel.analyze(plan(2));
    const events = await collect(handle);

    // 6 + 6 fit in a page (12); the third analyzer would make 18.
    expect(ai.requests).toHaveLength(24);
    expect(ai.requests.some((r) => r.analyzer === "ui-visual")).toBe(false);
    const told = events.filter((e) => e.type === "analysis_failed");
    expect(told).toMatchObject([
      { analyzer: "ui-visual", error: { code: "AI_RATE_LIMIT", retryable: false } },
    ]);
    const run = await storage.runs.get(handle.runId);
    expect(run.status).toBe("completed");
    expect([...(run.analyzedCategories ?? [])].sort()).toEqual([
      "accessibility",
      "conversion",
      "ux",
    ]);
  });

  it("counts the run: the pages that come after what is left of its cap lose their analyzers", async () => {
    const ai = scriptedAi("subscription", () => empty);
    const { kernel } = makeKernel({
      aiAnalyzers: analyzers(6).slice(0, 2),
      ai: ai.factory,
      limits: { captures: 1, aiTasksPerPage: 12, aiTasksPerRun: 14 },
    });

    const events = await collect(kernel.analyze(plan(2)));

    expect(ai.requests).toHaveLength(12); // the second page has no place left in the run
    const told = events.filter((e) => e.type === "analysis_failed").map((e) => e.analyzer);
    expect(told.sort()).toEqual(["conversion", "ux-usability"]);
  });

  it("keeps the instructions of every task whole: a request is the one the analyzer made", async () => {
    const ai = scriptedAi("subscription", () => empty);
    const { kernel } = makeKernel({ aiAnalyzers: analyzers(2).slice(0, 1), ai: ai.factory });

    await kernel.analyze(plan(1)).done;

    expect(ai.requests.map((r) => r.requestId)).toEqual(["ux-usability-0", "ux-usability-1"]);
  });
});

describe("the AI of Claude Code that does not answer", () => {
  const slowFirst = () =>
    scriptedAi("subscription", (request) => {
      if (request.requestId === "ux-usability-0" && request.pageUrl === url(0)) {
        throw new FlawDotError("TIMEOUT", "Too slow.", { retryable: true });
      }
      return empty;
    });

  it("is off for the rest of the run: the other pages use the rules only, and it is told once", async () => {
    const ai = slowFirst();
    const { kernel, storage } = makeKernel({
      aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux", { requests: 1 })],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan(3));
    const events = await collect(handle);

    expect(ai.requests).toHaveLength(1);
    const failures = events.filter((e) => e.type === "analysis_failed");
    expect(failures).toMatchObject([{ error: { code: "TIMEOUT", message: AI_CLOSED_MESSAGE } }]);
    for (const n of [1, 2]) {
      const mine = events.filter((e) => "url" in e && e.url === url(n));
      expect(typesOf(mine)).toEqual(["phase:capture", "phase:rules", "capture_done"]);
    }
    expect((await storage.runs.get(handle.runId)).status).toBe("completed");
  });

  it("closes the AI for the pages that are going at the same time, not only for those that come after", async () => {
    const ai = slowFirst();
    const { kernel } = makeKernel({
      aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux", { requests: 1 })],
      ai: ai.factory,
      limits: { captures: 2 },
    });

    const events = await collect(kernel.analyze(plan(2)));

    expect(events.filter((e) => e.type === "analysis_failed")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "completed" });
  });

  it("is a timeout of one page only when the answers are with the key of the user", async () => {
    const ai = scriptedAi("byok", (request) => {
      if (request.requestId === "ux-usability-0" && request.pageUrl === url(0)) {
        throw new FlawDotError("TIMEOUT", "Too slow.", { retryable: true });
      }
      return empty;
    });
    const { kernel } = makeKernel({
      aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux", { requests: 1 })],
      ai: ai.factory,
    });

    await kernel.analyze(plan(3, "byok")).done;

    expect(ai.requests).toHaveLength(3);
  });
});

describe("the requests of the AI", () => {
  it("are never more than 4 at the same time, nor the captures more than 2, in a run of many pages", async () => {
    let active = 0;
    let peak = 0;
    const ai = scriptedAi("subscription", async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return empty;
    });
    const input = fakeInput();
    const { kernel } = makeKernel({
      input,
      aiAnalyzers: analyzers(2),
      ai: ai.factory,
      limits: { captures: 2 },
    });

    await kernel.analyze(plan(4)).done;

    expect(ai.requests).toHaveLength(24);
    expect(ai.peak()).toBeLessThanOrEqual(4);
    expect(peak).toBeLessThanOrEqual(4);
    expect(input.peak()).toBeLessThanOrEqual(2);
  });

  it("are asked once each, whatever fails: the kernel adds no second try to the one of the provider", async () => {
    const ai = scriptedAi("subscription", () => {
      throw new Error("ECONNRESET");
    });
    const { kernel } = makeKernel({
      input: fakeInput({ [forPage(url(0))]: { tiled: true } }),
      aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux")],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan(1));
    const events = await collect(handle);

    expect(ai.requests).toHaveLength(2); // one for each of the two tiles, and none again
    expect(events.filter((e) => e.type === "analysis_failed")).toHaveLength(1);
  });
});
