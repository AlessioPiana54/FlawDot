import { FlawDotError, parseAiResponse, type AiFulfillment } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import {
  URL_A,
  URL_B,
  collect,
  draft,
  fakeAiAnalyzer,
  fakeAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  returning,
  scriptedAi,
  target,
  typesOf,
} from "./support/fakes.js";

const aiFinding = (
  mark: number | null,
  title: string,
  ruleKey = "weak-affordance",
  confidence = 0.8,
) => ({
  mark,
  severity: "medium",
  ruleKey,
  title,
  explanation: "Why.",
  fix: "How.",
  evidence: null,
  principle: { code: null, label: "A principle" },
  confidence,
});
const answer = (...findings: ReturnType<typeof aiFinding>[]): AiFulfillment => ({
  response: parseAiResponse({ findings }),
  model: "claude-code",
});

/** An answer that says the check does not apply to the tile (or does, with `true`), and the findings that came with it. */
const verdict = (
  applicable: boolean,
  ...findings: ReturnType<typeof aiFinding>[]
): AiFulfillment => ({
  response: parseAiResponse({ findings, applicable }),
  model: "claude-code",
});

const ux = fakeAiAnalyzer("ux-usability", "ux");
const conversion = fakeAiAnalyzer("conversion", "conversion", {
  ruleKeys: ["weak-call-to-action"],
});
const tiledInput = () =>
  fakeInput({ [forPage(URL_A)]: { tiled: true }, [forPage(URL_B)]: { tiled: true } });
const plan = (pages = [target()]) => makePlan({ ai: { kind: "subscription" }, pages });

describe("the AI step", () => {
  it("comes after the rules and before the end of the page, and the findings of the AI are in the report", async () => {
    const ai = scriptedAi("subscription", (request) =>
      answer(...(request.tile === 0 ? [aiFinding(2, "A real one")] : [])),
    );
    const { kernel } = makeKernel({ input: tiledInput(), aiAnalyzers: [ux], ai: ai.factory });

    const handle = kernel.analyze(plan());
    const events = await collect(handle);
    const report = await kernel.report(handle.runId);

    expect(typesOf(events)).toEqual([
      "run_started",
      "phase:capture",
      "phase:rules",
      "phase:ai",
      "capture_done",
      "run_finished",
    ]);
    const found = report.pages[0]?.findings.map((one) => one.finding) ?? [];
    expect(found.map((one) => one.source.kind).sort()).toEqual(["ai", "rule"]);
    expect(found.find((one) => one.source.kind === "ai")).toMatchObject({
      category: "ux",
      ruleKey: "weak-affordance",
    });
    // medium (4) x confidence 0.8 = 3.2: 100 * e^(-3.2 / 40) = 92
    expect(report.pages[0]?.categories.ux).toBe(92);
    expect(ai.requests.map((one) => one.tile)).toEqual([0, 1]);
  });

  it("makes the categories of the AI analyzed when they were answered", async () => {
    const ai = scriptedAi("subscription", () => answer());
    const { kernel, storage } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux, conversion],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    await handle.done;

    const run = await storage.runs.get(handle.runId);
    expect(run.analyzedCategories).toEqual(["ux", "accessibility", "conversion"]);
  });

  describe("a category that does not apply to the page", () => {
    /** ux answers with no problem, conversion says on every tile that it does not apply. */
    const conversionDoesNotApply = (request: { analyzer: string }) =>
      request.analyzer === "conversion" ? verdict(false) : answer();

    it("is kept apart from the categories that were analyzed: it has no score, and it is not a gap", async () => {
      const ai = scriptedAi("subscription", conversionDoesNotApply);
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan());
      await handle.done;

      const run = await storage.runs.get(handle.runId);
      const outcome = run.captures?.[0];
      expect(outcome).toMatchObject({
        status: "done",
        analyzed: ["ux", "accessibility"],
        notApplicable: ["conversion"],
      });
      // It was asked, so its prompt is the one that gave the answer.
      expect(run.promptVersions).toMatchObject({ conversion: "conversion@1" });
    });

    it("is left out of the total, and the report says which category it is", async () => {
      const ai = scriptedAi("subscription", conversionDoesNotApply);
      const { kernel } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan());
      await handle.done;
      const page = (await kernel.report(handle.runId)).pages[0];

      expect(page?.categories.conversion).toBeNull();
      expect(page?.notApplicable).toEqual(["conversion"]);
      // ux is 100 with no problem, so the total is the mean of ux and accessibility alone: no 100 comes from conversion.
      const mean = ((page?.categories.ux ?? 0) + (page?.categories.accessibility ?? 0)) / 2;
      expect(page?.score).toBe(Math.round(mean));
    });

    it("is left out of the run summary when it does not apply on any page, since no page has a score for it", async () => {
      const ai = scriptedAi("subscription", conversionDoesNotApply);
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan());
      await handle.done;

      expect((await storage.runs.get(handle.runId)).analyzedCategories).toEqual([
        "ux",
        "accessibility",
      ]);
    });

    it("is part of the summary when it applies on a page that scored it, and not on another", async () => {
      const ai = scriptedAi("subscription", (request) =>
        request.analyzer === "conversion" && request.pageUrl === URL_A ? verdict(false) : answer(),
      );
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [conversion],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan([target(URL_A), target(URL_B)]));
      await handle.done;

      expect((await storage.runs.get(handle.runId)).analyzedCategories).toEqual([
        "accessibility",
        "conversion",
      ]);
      const pages = (await kernel.report(handle.runId)).pages;
      expect(pages.find((one) => one.url === URL_A)?.notApplicable).toEqual(["conversion"]);
      expect(pages.find((one) => one.url === URL_B)?.notApplicable).toBeUndefined();
    });

    it("is not one when another analyzer of the same category scored it: the score wins", async () => {
      // Two analyzers can share a category. One of them says that its check does not apply, the other scored it.
      const second = fakeAiAnalyzer("conversion", "ux");
      const ai = scriptedAi("subscription", (request) =>
        request.analyzer === "conversion" ? verdict(false) : answer(),
      );
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, second],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan());
      await handle.done;

      const outcome = (await storage.runs.get(handle.runId)).captures?.[0];
      expect(outcome).toMatchObject({ analyzed: ["ux", "accessibility"] });
      expect(outcome).not.toHaveProperty("notApplicable");
    });

    it("is not one when the AI saw a problem on the page, whatever it said about applying", async () => {
      const ai = scriptedAi("subscription", (request) =>
        request.analyzer === "conversion" ? verdict(false, aiFinding(2, "A real one")) : answer(),
      );
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan([target(URL_A)]));
      await handle.done;

      const outcome = (await storage.runs.get(handle.runId)).captures?.[0];
      expect(outcome).toMatchObject({ analyzed: ["ux", "accessibility", "conversion"] });
      expect(outcome).not.toHaveProperty("notApplicable");
    });

    it("never shows up when nothing says it: an outcome with no such category has no notApplicable key", async () => {
      const ai = scriptedAi("subscription", () => answer());
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux],
        ai: ai.factory,
      });

      const handle = kernel.analyze(plan());
      await handle.done;

      expect((await storage.runs.get(handle.runId)).captures?.[0]).not.toHaveProperty(
        "notApplicable",
      );
      expect((await kernel.report(handle.runId)).pages[0]).not.toHaveProperty("notApplicable");
    });
  });

  it("saves the version of the prompt of each analyzer that asked", async () => {
    const ai = scriptedAi("subscription", () => answer());
    const { kernel, storage } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux, conversion],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    await handle.done;

    expect((await storage.runs.get(handle.runId)).promptVersions).toEqual({
      "ux-usability": "ux-usability@1",
      conversion: "conversion@1",
    });
  });

  it("does nothing, and sends no phase, when nobody answers the AI", async () => {
    const ai = scriptedAi("none", () => answer());
    const { kernel, storage } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux],
      ai: ai.factory,
    });

    const handle = kernel.analyze(makePlan({ ai: { kind: "none" } }));
    const events = await collect(handle);

    expect(typesOf(events)).not.toContain("phase:ai");
    expect(ai.requests).toEqual([]);
    const run = await storage.runs.get(handle.runId);
    expect(run.analyzedCategories).toEqual(["accessibility"]);
    expect(run.promptVersions).toBeUndefined();
  });

  it("leaves a category with no score when the fulfiller says that nobody answered", async () => {
    const ai = scriptedAi("subscription", () => "not_analyzed");
    const { kernel, storage } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    const events = await collect(handle);

    expect(events.some((one) => one.type === "analysis_failed")).toBe(false);
    expect((await storage.runs.get(handle.runId)).analyzedCategories).toEqual(["accessibility"]);
  });

  describe("when a tile fails", () => {
    const failing = () =>
      scriptedAi("subscription", (request) => {
        if (request.analyzer === "ux-usability" && request.tile === 1) {
          throw new FlawDotError("TIMEOUT", "Too slow.");
        }
        return answer(aiFinding(request.tile === 0 ? 1 : 3, `from ${request.analyzer}`));
      });

    it("has nothing of that analyzer on the page, tells it once, and keeps the other analyzer and the rules", async () => {
      const { kernel, storage } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: failing().factory,
      });

      const handle = kernel.analyze(plan());
      const events = await collect(handle);
      const report = await kernel.report(handle.runId);

      const failures = events.filter((one) => one.type === "analysis_failed");
      expect(failures).toMatchObject([{ analyzer: "ux-usability", error: { code: "TIMEOUT" } }]);
      const sources = report.pages[0]?.findings.map(
        (one) => `${one.finding.category}:${one.finding.source.kind}`,
      );
      expect(sources?.sort()).toEqual(
        ["accessibility:rule", "conversion:ai", "conversion:ai"].sort(),
      );
      const run = await storage.runs.get(handle.runId);
      expect(run.status).toBe("completed");
      expect(run.analyzedCategories).toEqual(["accessibility", "conversion"]);
      expect(run.captures?.[0]).toMatchObject({ status: "done", analysisFailures: 1 });
    });
  });

  it("stops asking after a refused key, in the whole run, and tells it once", async () => {
    const ai = scriptedAi("subscription", () => {
      throw new FlawDotError("AI_AUTH", "The key was refused.");
    });
    const { kernel } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux, conversion],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan([target(URL_A), target(URL_B)]));
    const events = await collect(handle);

    const failures = events.filter((one) => one.type === "analysis_failed");
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ error: { code: "AI_AUTH" } });
    // The four requests of the first page were already with the fulfiller when the key was refused; the second page asks nothing.
    expect(ai.requests).toHaveLength(4);
    const report = await kernel.report(handle.runId);
    expect(report.appendix.analyzedCategories).toEqual(["accessibility"]);
  });

  it("still tells a refused key on the next page when the first page is lost before it could tell it", async () => {
    const ai = scriptedAi("subscription", () => {
      throw new FlawDotError("AI_AUTH", "The key was refused.");
    });
    let saves = 0;
    const { kernel } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux],
      ai: ai.factory,
      wrap: (storage) => ({
        ...storage,
        findings: {
          ...storage.findings,
          saveAll: async (batch) => {
            saves += 1;
            if (saves === 1) throw new Error("The disk is full.");
            await storage.findings.saveAll(batch);
          },
        },
      }),
    });

    const events = await collect(kernel.analyze(plan([target(URL_A), target(URL_B)])));

    expect(events.filter((one) => one.type === "capture_failed")).toHaveLength(1);
    const failures = events.filter((one) => one.type === "analysis_failed");
    expect(failures).toMatchObject([{ error: { code: "AI_AUTH" } }]);
  });

  it("tells a refused key with the first analyzer of the list, not with the one that failed first", async () => {
    const ai = scriptedAi("subscription", async (request) => {
      if (request.analyzer === "ux-usability") await new Promise<void>((r) => setImmediate(r));
      throw new FlawDotError("AI_AUTH", "The key was refused.");
    });
    const { kernel } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux, conversion],
      ai: ai.factory,
    });

    const events = await collect(kernel.analyze(plan()));

    const failures = events.filter((one) => one.type === "analysis_failed");
    expect(failures).toMatchObject([{ analyzer: "ux-usability" }]);
  });

  it("never has more than 4 requests with the fulfiller at the same time", async () => {
    const wide = fakeAiAnalyzer("ui-visual", "ui", { requests: 9 });
    const ai = scriptedAi("subscription", async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      return answer();
    });
    const { kernel } = makeKernel({ input: tiledInput(), aiAnalyzers: [wide], ai: ai.factory });

    await kernel.analyze(plan()).done;

    expect(ai.requests).toHaveLength(9);
    expect(ai.peak()).toBe(4);
  });

  it("keeps the page and its rules, and nothing of the AI, when the user cancels while the AI is busy", async () => {
    const ai = scriptedAi(
      "subscription",
      (_request, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new FlawDotError("CANCELLED", "Cancelled.")),
            {
              once: true,
            },
          );
        }),
    );
    const { kernel, storage } = makeKernel({
      input: tiledInput(),
      aiAnalyzers: [ux],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    while (ai.requests.length === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    await handle.cancel();

    const run = await storage.runs.get(handle.runId);
    expect(run.status).toBe("cancelled");
    // The page was captured and the rules had run: they stay. Nothing of the AI does, and the AI has no score.
    const kept = await storage.findings.byRun(handle.runId);
    expect(kept.every((finding) => finding.source.kind === "rule")).toBe(true);
    const outcome = run.captures?.[0];
    expect(outcome?.status).toBe("done");
    expect(outcome?.status === "done" ? outcome.analyzed : []).not.toContain("ux");
    expect(typesOf(await collect(handle))).toContain("capture_done");
  });

  it("counts the page as captured after such a cancel, and gives it the score of the rules only", async () => {
    const ai = scriptedAi(
      "subscription",
      (_request, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new FlawDotError("CANCELLED", "Cancelled.")),
            {
              once: true,
            },
          );
        }),
    );
    const { kernel } = makeKernel({ input: tiledInput(), aiAnalyzers: [ux], ai: ai.factory });

    const handle = kernel.analyze(plan());
    while (ai.requests.length === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    await handle.cancel();
    const summary = await handle.done;
    const report = await kernel.report(handle.runId);

    expect(summary.captures).toMatchObject({ total: 1, done: 1, failed: 0, notRun: 0 });
    expect(report.run.status).toBe("cancelled");
    expect(report.pages[0]?.status).toBe("done");
    expect(report.pages[0]?.categories.ux).toBeNull();
    expect(Object.values(report.pages[0]?.categories ?? {}).some((score) => score !== null)).toBe(
      true,
    );
  });

  it("drops the finding of the AI that axe made on the same element, and numbers the rest after that", async () => {
    const axe = returning([
      draft({
        ruleKey: "button-name",
        source: { kind: "rule", engine: "axe-core", ruleId: "button-name" },
      }),
    ]);
    const ai = scriptedAi("subscription", (request) =>
      answer(
        ...(request.tile === 0
          ? [
              aiFinding(1, "Same element as axe", "ambiguous-label-or-icon"),
              aiFinding(2, "Another element"),
            ]
          : []),
      ),
    );
    const subject = fakeAiAnalyzer("ux-usability", "ux", {
      ruleKeys: ["ambiguous-label-or-icon", "weak-affordance"],
    });
    const { kernel } = makeKernel({
      input: tiledInput(),
      analyzers: [axe],
      aiAnalyzers: [subject],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    await handle.done;
    const found =
      (await kernel.report(handle.runId)).pages[0]?.findings.map((one) => one.finding) ?? [];

    expect(found.map((one) => one.title).sort()).toEqual(
      ["Another element", "Low contrast"].sort(),
    );
    expect(found.map((one) => one.number).sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 2]);
  });

  it("drops the finding of the AI on an element that axe counted but made no finding for", async () => {
    // axe makes a finding for the first 10 marks of a rule only: the mark 2 is an offender that it just counted.
    const axe = fakeAnalyzer(() => ({
      drafts: [
        draft({
          ruleKey: "button-name",
          source: { kind: "rule", engine: "axe-core", ruleId: "button-name" },
        }),
      ],
      needsReview: 0,
      offenders: [{ ruleId: "button-name", marks: [1, 2] }],
    }));
    const ai = scriptedAi("subscription", (request) =>
      answer(
        ...(request.tile === 0
          ? [
              aiFinding(2, "Counted by axe", "ambiguous-label-or-icon"),
              aiFinding(3, "Not counted by axe", "ambiguous-label-or-icon"),
            ]
          : []),
      ),
    );
    const subject = fakeAiAnalyzer("ux-usability", "ux", {
      ruleKeys: ["ambiguous-label-or-icon", "weak-affordance"],
    });
    const { kernel } = makeKernel({
      input: tiledInput(),
      analyzers: [axe],
      aiAnalyzers: [subject],
      ai: ai.factory,
    });

    const handle = kernel.analyze(plan());
    await handle.done;
    const found =
      (await kernel.report(handle.runId)).pages[0]?.findings.map((one) => one.finding.title) ?? [];

    expect(found.sort()).toEqual(["Low contrast", "Not counted by axe"].sort());
  });

  it("gives the same ids and numbers however the answers arrive", async () => {
    const run = async (slowFirst: boolean) => {
      const ai = scriptedAi("subscription", async (request) => {
        const slow = (request.analyzer === "ux-usability") === slowFirst;
        if (slow) await new Promise<void>((resolve) => setTimeout(resolve, 5));
        return answer(aiFinding(request.tile === 0 ? 1 : 3, `from ${request.analyzer}`));
      });
      const { kernel } = makeKernel({
        input: tiledInput(),
        aiAnalyzers: [ux, conversion],
        ai: ai.factory,
      });
      const handle = kernel.analyze(plan());
      await handle.done;
      return (await kernel.report(handle.runId)).pages[0]?.findings.map((one) => [
        one.finding.id,
        one.finding.number,
        one.finding.title,
      ]);
    };

    expect(await run(true)).toEqual(await run(false));
  });
});
