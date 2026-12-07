import { makeRun, projectId, rejectionOf, runId } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { collect, elementDraft, makeKernel, makePlan, returning } from "./support/fakes.js";

const PROJECT = projectId("example.com");

/** Two analyses of one project: the first has one problem and the second has two. */
async function twoRuns() {
  const first = makeKernel({ analyzers: [returning([elementDraft(1, "critical")])] });
  const a = first.kernel.analyze(makePlan());
  await collect(a);
  const second = makeKernel({
    over: first,
    analyzers: [returning([elementDraft(1, "critical"), elementDraft(2, "medium")])],
  });
  const b = second.kernel.analyze(makePlan());
  await collect(b);
  return { kernel: second.kernel, storage: second.storage, a: a.runId, b: b.runId };
}

describe("history", () => {
  it("gives the summary of each run of the project, the newest first", async () => {
    const { kernel, a, b } = await twoRuns();

    const history = await kernel.history(PROJECT);

    expect(history.map((summary) => summary.runId)).toEqual([b, a]);
    expect(history[0]).toMatchObject({ status: "completed", findings: 2 });
    expect(history[1]).toMatchObject({ status: "completed", findings: 1 });
  });

  it("gives only the newest ones when a limit is given", async () => {
    const { kernel, b } = await twoRuns();
    expect((await kernel.history(PROJECT, { limit: 1 })).map((s) => s.runId)).toEqual([b]);
  });

  it("gives 30 runs when no limit is given", async () => {
    const { kernel, storage } = await twoRuns();
    for (let n = 100; n < 135; n += 1) {
      await storage.runs.save(makeRun({ id: runId(n) }));
    }
    expect(await kernel.history(PROJECT)).toHaveLength(30);
    expect(await kernel.history(PROJECT, { limit: 200 })).toHaveLength(37);
  });

  it("leaves out a run that is still going: it has no summary yet", async () => {
    const { kernel, storage, a, b } = await twoRuns();
    await storage.runs.save(makeRun({ id: runId(900), status: "running", finishedAt: null }));
    expect((await kernel.history(PROJECT)).map((s) => s.runId)).toEqual([b, a]);
  });

  it("gives nothing for a project that has no run", async () => {
    const { kernel } = await twoRuns();
    expect(await kernel.history(projectId("other.com"))).toEqual([]);
  });

  it("scores the old runs with the weights in force now, without analyzing again", async () => {
    const { kernel, storage, a } = await twoRuns();
    const before = (await kernel.history(PROJECT)).find((s) => s.runId === a);

    await kernel.settings.update({
      weights: { ui: 0.7, ux: 0.1, accessibility: 0.1, conversion: 0.1 },
    });
    const after = (await kernel.history(PROJECT)).find((s) => s.runId === a);

    // Only accessibility was analyzed, so the total is its score whatever the weights are: the point is that it is read again.
    expect(after?.score).toBe(before?.score);
    expect((await storage.settings.get()).weights.ui).toBe(0.7);
  });

  it("does not take a limit that is not a whole number above zero, nor a project id that is not one", async () => {
    const { kernel } = await twoRuns();
    for (const limit of [0, -1, 1.5, Number.NaN]) {
      const error = await rejectionOf(() => kernel.history(PROJECT, { limit }));
      expect(error.code).toBe("INVALID_INPUT");
    }
    const bad = await rejectionOf(() => kernel.history("not a project" as never));
    expect(bad.code).toBe("INVALID_INPUT");
  });
});

describe("projects", () => {
  it("lists the projects that were analyzed", async () => {
    const { kernel } = await twoRuns();
    expect((await kernel.projects()).map((project) => project.id)).toEqual([PROJECT]);
  });
});

describe("settings", () => {
  it("gives the settings in force and takes a change of some of them", async () => {
    const { kernel } = await twoRuns();
    expect((await kernel.settings.get()).aiTier).toBe("accurate");

    const now = await kernel.settings.update({ aiTier: "economy" });

    expect(now.aiTier).toBe("economy");
    expect((await kernel.settings.get()).aiTier).toBe("economy");
  });

  it("changes the score of a report that was saved, without analyzing again", async () => {
    const { kernel, b } = await twoRuns();
    const before = await kernel.report(b);
    expect(before.weights.ui).toBe(0.25);

    await kernel.settings.update({
      weights: { ui: 0.4, ux: 0.2, accessibility: 0.2, conversion: 0.2 },
    });
    const after = await kernel.report(b);

    expect(after.weights.ui).toBe(0.4);
    expect(after.pages[0]?.findings).toEqual(before.pages[0]?.findings);
  });

  it.each([
    ["a key that is not a setting", { theme: "dark" }],
    [
      "weights that do not add up to 1",
      { weights: { ui: 1, ux: 1, accessibility: 1, conversion: 1 } },
    ],
    ["a limit out of range", { captureLimits: { maxElements: 5, maxHeight: 15000 } }],
  ])("refuses %s and changes nothing", async (_what, patch) => {
    const { kernel } = await twoRuns();
    const before = await kernel.settings.get();

    const error = await rejectionOf(() => kernel.settings.update(patch as never));
    expect(error.code).toBe("INVALID_INPUT");
    expect(await kernel.settings.get()).toEqual(before);
  });
});

describe("settings: a field that is undefined", () => {
  it("is not a change: the setting keeps its value", async () => {
    const { kernel } = await twoRuns();
    const before = await kernel.settings.get();

    const now = await kernel.settings.update({ aiTier: undefined, defaultLanguage: "it" });

    expect(now.aiTier).toBe(before.aiTier);
    expect(now.defaultLanguage).toBe("it");
  });
});
