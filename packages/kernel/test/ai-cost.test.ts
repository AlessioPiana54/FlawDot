import { parseAiResponse, type AiFulfillment } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import {
  URL_A,
  URL_B,
  collect,
  fakeAiAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  scriptedAi,
  target,
} from "./support/fakes.js";

// What the AI costs on the key of the user, page by page: the provider says it for each answer, the session of the run
// adds it up for the page and the viewport, and the event of the page that is done carries it to the screen of the run.

const empty = (usd?: number): AiFulfillment => ({
  response: parseAiResponse({ findings: [] }),
  model: "claude-sonnet-5-5",
  ...(usd === undefined ? {} : { usd }),
});
const ux = fakeAiAnalyzer("ux-usability", "ux");
const tiled = () =>
  fakeInput({ [forPage(URL_A)]: { tiled: true }, [forPage(URL_B)]: { tiled: true } });
const byok = { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" } as const;

const doneEvents = (events: readonly { type: string }[]) =>
  events.filter(
    (event): event is { type: "capture_done"; url: string; costUsd: number | null } =>
      event.type === "capture_done",
  );

describe("what the AI cost, in the events of the run", () => {
  it("adds up the answers of a page, one per tile, and says it when the page is done", async () => {
    const ai = scriptedAi("byok", () => empty(0.25));
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: ai.factory });

    const events = await collect(kernel.analyze(makePlan({ ai: byok })));

    // Two tiles of one analyzer, 0.25 dollars each.
    expect(doneEvents(events).map((event) => event.costUsd)).toEqual([0.5]);
  });

  it("keeps the cost of each page apart", async () => {
    const ai = scriptedAi("byok", (request) => empty(request.pageUrl === URL_A ? 0.1 : 0.4));
    const { kernel } = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: ai.factory });

    const events = await collect(
      kernel.analyze(makePlan({ ai: byok, pages: [target(URL_A), target(URL_B)] })),
    );

    const costs = Object.fromEntries(doneEvents(events).map((event) => [event.url, event.costUsd]));
    expect(costs[URL_A]).toBeCloseTo(0.2, 10);
    expect(costs[URL_B]).toBeCloseTo(0.8, 10);
  });

  it("says nothing of a cost when the provider does not say it (Claude Code), and when nobody answers", async () => {
    const subscription = scriptedAi("subscription", () => empty());
    const first = makeKernel({ input: tiled(), aiAnalyzers: [ux], ai: subscription.factory });
    const events = await collect(first.kernel.analyze(makePlan({ ai: { kind: "subscription" } })));
    expect(doneEvents(events).map((event) => event.costUsd)).toEqual([null]);

    const second = makeKernel({ input: tiled(), aiAnalyzers: [ux] });
    const rules = await collect(second.kernel.analyze(makePlan()));
    expect(doneEvents(rules).map((event) => event.costUsd)).toEqual([null]);
  });
});
