import { FlawDotError, type DiscoveryResult } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { fakeAiAnalyzer, makeKernel, makePlan, target } from "./support/fakes.js";

const result: DiscoveryResult = {
  origin: "https://example.com",
  totalFound: 0,
  groups: [],
  options: [],
};
const opts = { coverage: "site", viewports: ["desktop"], ai: { kind: "none" }, limit: 20 } as const;

describe("discover", () => {
  it("asks the discovery of the kernel, with the address, the options and the signal that was given", async () => {
    const seen: unknown[] = [];
    const { kernel } = makeKernel({
      discovery: {
        discover: async (input, options, signal) => {
          seen.push(input, options, signal);
          return result;
        },
      },
    });
    const controller = new AbortController();

    expect(await kernel.discover("https://example.com", opts, controller.signal)).toBe(result);
    expect(seen).toEqual(["https://example.com", opts, controller.signal]);
  });

  it("gives a signal that is never aborted when there is none", async () => {
    let aborted: boolean | undefined;
    const { kernel } = makeKernel({
      discovery: {
        discover: async (_i, _o, signal) => {
          aborted = signal.aborted;
          return result;
        },
      },
    });

    await kernel.discover("https://example.com", opts);

    expect(aborted).toBe(false);
  });

  it("passes on an error of the discovery, and hides one that is not typed", async () => {
    const typed = makeKernel({
      discovery: { discover: () => Promise.reject(new FlawDotError("UNREACHABLE", "No answer.")) },
    });
    await expect(typed.kernel.discover("https://example.com", opts)).rejects.toMatchObject({
      code: "UNREACHABLE",
    });
    const plain = makeKernel({
      discovery: { discover: () => Promise.reject(new Error("CANARY secret")) },
    });
    const error = await plain.kernel.discover("https://example.com", opts).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "INTERNAL" });
    expect((error as Error).message).not.toContain("CANARY");
  });
});

describe("estimate", () => {
  const pages = (n: number) =>
    Array.from({ length: n }, (_, i) => target(`https://example.com/p${String(i)}`));

  it("gives the captures, minutes and cost of the prototype: 9 pages in 2 viewports are 18 captures", () => {
    const { kernel } = makeKernel();

    const estimate = kernel.estimate(
      makePlan({
        pages: pages(9),
        viewports: ["desktop", "mobile"],
        ai: { kind: "byok", model: "m", tier: "accurate" },
      }),
    );

    expect(estimate).toMatchObject({ captures: 18, minutes: 4, aiTasks: null });
    expect(estimate.costUsd).toBeCloseTo(0.5994, 6);
  });

  it("says up to how many tasks of the AI, within the caps of a page and of the run", () => {
    const { kernel } = makeKernel({ aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux")] });
    const ask = (count: number, viewports: ("desktop" | "mobile")[]) =>
      kernel.estimate(makePlan({ pages: pages(count), viewports, ai: { kind: "subscription" } }));

    expect(ask(1, ["desktop"]).aiTasks).toBe(12);
    expect(ask(2, ["desktop", "mobile"]).aiTasks).toBe(48);
    expect(ask(9, ["desktop", "mobile"]).aiTasks).toBe(60);
  });

  it("has no tasks of the AI without a plan for it or without an analyzer for it", () => {
    const none = makeKernel({ aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux")] });
    expect(none.kernel.estimate(makePlan()).aiTasks).toBeNull();
    const noAnalyzer = makeKernel();
    expect(
      noAnalyzer.kernel.estimate(makePlan({ ai: { kind: "subscription" } })).aiTasks,
    ).toBeNull();
  });

  it("follows the caps that the kernel was made with", () => {
    const { kernel } = makeKernel({
      aiAnalyzers: [fakeAiAnalyzer("ux-usability", "ux")],
      limits: { aiTasksPerPage: 5, aiTasksPerRun: 8 },
    });

    expect(kernel.estimate(makePlan({ ai: { kind: "subscription" } })).aiTasks).toBe(5);
    expect(
      kernel.estimate(makePlan({ pages: pages(3), ai: { kind: "subscription" } })).aiTasks,
    ).toBe(8);
  });

  it("refuses a plan that is not valid, as analyze does", () => {
    const { kernel } = makeKernel();
    expect(() => kernel.estimate(makePlan({ pages: [] }))).toThrow(/analysis plan/);
  });
});
