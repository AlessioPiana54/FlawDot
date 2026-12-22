import type { Finding, FlawDotErrorShape } from "@flawdot/core-model";
import { FlawDotError, isFlawDotError } from "@flawdot/core-model";
import { fingerprint, makeRun, rejectionOf, runId } from "@flawdot/test-support";
import { describe, expect, it, vi } from "vitest";
import {
  collect,
  elementDraft,
  fakeAnnotator,
  fakeInput,
  forPage,
  type Behaviour,
  makeKernel,
  makePlan,
  returning,
} from "./support/fakes.js";

const drafts = () => [
  elementDraft(1, "critical"),
  elementDraft(2, "medium"),
  elementDraft(3, "low"),
];

/** An analysis with three problems, the numbers 1, 2 and 3 (critical, medium, low). */
async function analyzed(options: Parameters<typeof makeKernel>[0] = {}) {
  const made = makeKernel({ analyzers: [returning(drafts())], ...options });
  const handle = made.kernel.analyze(makePlan());
  await collect(handle);
  const findings = await made.storage.findings.byRun(handle.runId);
  const by = (severity: string): Finding => {
    const found = findings.find((f) => f.severity === severity);
    if (found === undefined) throw new Error(`no ${severity} finding`);
    return found;
  };
  return { ...made, runId: handle.runId, by };
}

const numbersOf = async (
  storage: Awaited<ReturnType<typeof analyzed>>["storage"],
  id: Parameters<typeof storage.findings.byRun>[0],
) => Object.fromEntries((await storage.findings.byRun(id)).map((f) => [f.severity, f.number]));

const ignore = (
  runIdValue: Parameters<ReturnType<typeof makeKernel>["kernel"]["report"]>[0],
  f: Finding,
) => ({
  runId: runIdValue,
  fingerprint: f.fingerprint,
  change: { kind: "ignored", reason: "false_positive" } as const,
});

describe("the language of the legend of the picture", () => {
  it("is the language of the report, when the picture is drawn in the run and when it is drawn again", async () => {
    const annotator = fakeAnnotator();
    const made = makeKernel({ analyzers: [returning(drafts())], annotator });
    const handle = made.kernel.analyze({ ...makePlan(), language: "it" });
    await collect(handle);
    expect(annotator.calls.map((call) => call.language)).toEqual(["it"]);

    const findings = await made.storage.findings.byRun(handle.runId);
    const critical = findings.find((f) => f.severity === "critical")!;
    await made.kernel.setFindingState(ignore(handle.runId, critical));
    expect(annotator.calls.map((call) => call.language)).toEqual(["it", "it"]);
  });
});

describe("setFindingState: ignore", () => {
  it("renumbers the rest 1..N, gives the ignored problem no number, and says so in the report", async () => {
    const { kernel, storage, runId: id, by } = await analyzed();

    const { report, redrawFailed } = await kernel.setFindingState(ignore(id, by("critical")));

    expect(redrawFailed).toEqual([]);
    expect(await numbersOf(storage, id)).toEqual({ critical: null, medium: 1, low: 2 });
    expect(report.pages[0]?.findings.map((e) => [e.finding.severity, e.ignored])).toEqual([
      ["medium", false],
      ["low", false],
      ["critical", true], // a problem with no number goes last
    ]);
  });

  it("takes the ignored problem out of the score", async () => {
    const { kernel, runId: id, by } = await analyzed();
    const before = (await kernel.report(id)).pages[0]?.categories.accessibility ?? 0;

    const { report } = await kernel.setFindingState(ignore(id, by("critical")));

    expect(report.pages[0]?.categories.accessibility).toBeGreaterThan(before);
  });

  it("draws the picture again with the problems that count, and no others", async () => {
    const annotator = fakeAnnotator();
    const { kernel, runId: id, by } = await analyzed({ annotator });
    annotator.calls.length = 0;

    await kernel.setFindingState(ignore(id, by("critical")));

    expect(annotator.calls).toHaveLength(1);
    expect(annotator.calls[0]?.findings.map((f) => f.number)).toEqual([1, 2]);
    expect(annotator.calls[0]?.capture.screenshot.path).toContain("shots/");
  });

  it("holds for the later analyses of the project", async () => {
    const first = await analyzed();
    await first.kernel.setFindingState(ignore(first.runId, first.by("critical")));

    const second = makeKernel({ over: first, analyzers: [returning(drafts())] });
    const handle = second.kernel.analyze(makePlan());
    await collect(handle);

    expect(await numbersOf(second.storage, handle.runId)).toEqual({
      critical: null,
      medium: 1,
      low: 2,
    });
  });

  it("stamps the time with the clock of the kernel, and the caller cannot say it", async () => {
    const { kernel, storage, clock, by, runId: id } = await analyzed();
    clock.advance(5000);

    await kernel.setFindingState(ignore(id, by("critical")));

    const { projectId } = await storage.runs.get(id);
    const states = await storage.findings.states(projectId);
    expect(states.get(by("critical").fingerprint)).toEqual({
      kind: "ignored",
      reason: "false_positive",
      at: clock.now().toISOString(),
    });
  });
});

describe("setFindingState: bring it back", () => {
  it("gives the numbers back as they were, and draws the picture with all the problems", async () => {
    const annotator = fakeAnnotator();
    const { kernel, storage, runId: id, by } = await analyzed({ annotator });
    await kernel.setFindingState(ignore(id, by("critical")));
    annotator.calls.length = 0;

    const { report } = await kernel.setFindingState({
      runId: id,
      fingerprint: by("critical").fingerprint,
      change: { kind: "open" },
    });

    expect(await numbersOf(storage, id)).toEqual({ critical: 1, medium: 2, low: 3 });
    expect(report.pages[0]?.findings.every((e) => !e.ignored)).toBe(true);
    expect(annotator.calls[0]?.findings.map((f) => f.number)).toEqual([1, 2, 3]);
  });
});

describe("setFindingState: scope", () => {
  /** The same page analyzed twice, so the project has two runs with the same three problems. */
  async function twoRuns() {
    const first = await analyzed();
    const second = makeKernel({ over: first, analyzers: [returning(drafts())] });
    const handle = second.kernel.analyze(makePlan());
    await collect(handle);
    return { first, second, secondId: handle.runId };
  }

  it("by default makes anew only the run that is named: the other one keeps its numbers and its picture", async () => {
    const { first, second, secondId } = await twoRuns();
    const secondFindings = await second.storage.findings.byRun(secondId);
    const top = secondFindings.find((f) => f.severity === "critical") as Finding;
    first.annotator.calls.length = 0;

    await second.kernel.setFindingState(ignore(secondId, top));

    expect(await numbersOf(second.storage, secondId)).toEqual({
      critical: null,
      medium: 1,
      low: 2,
    });
    expect(await numbersOf(first.storage, first.runId)).toEqual({ critical: 1, medium: 2, low: 3 });
    expect(first.annotator.calls).toHaveLength(0);
    // The ignore is read when a report is built, so the old run is right all the same.
    const old = await second.kernel.report(first.runId);
    expect(old.pages[0]?.findings.find((e) => e.finding.severity === "critical")?.ignored).toBe(
      true,
    );
  });

  it("with `all` makes anew every run of the project that has the problem", async () => {
    const { first, second, secondId } = await twoRuns();
    const top = (await second.storage.findings.byRun(secondId)).find(
      (f) => f.severity === "critical",
    ) as Finding;
    const annotator = fakeAnnotator();
    const other = makeKernel({ over: second, annotator, analyzers: [returning(drafts())] });

    await other.kernel.setFindingState({ ...ignore(secondId, top), scope: "all" });

    expect(await numbersOf(first.storage, first.runId)).toEqual({
      critical: null,
      medium: 1,
      low: 2,
    });
    expect(await numbersOf(first.storage, secondId)).toEqual({ critical: null, medium: 1, low: 2 });
    expect(annotator.calls).toHaveLength(2);
  });

  it("with `all` leaves out a run that is still going", async () => {
    const { first, second, secondId } = await twoRuns();
    const top = (await second.storage.findings.byRun(secondId)).find(
      (f) => f.severity === "critical",
    ) as Finding;
    await first.storage.runs.save(
      makeRun({
        ...(await first.storage.runs.get(first.runId)),
        status: "running",
        finishedAt: null,
      }),
    );

    const { report } = await second.kernel.setFindingState({
      ...ignore(secondId, top),
      scope: "all",
    });

    expect(report.run.id).toBe(secondId);
    expect(await numbersOf(first.storage, first.runId)).toEqual({ critical: 1, medium: 2, low: 3 });
  });
});

describe("setFindingState: when the picture cannot be drawn", () => {
  it("keeps the state and the numbers, says which page failed, and a second call repairs the picture", async () => {
    let broken = false;
    const annotator = fakeAnnotator({
      fail: () => (broken ? new FlawDotError("INTERNAL", "sharp is not here") : undefined),
    });
    const { kernel, storage, runId: id, by } = await analyzed({ annotator });
    broken = true;

    const first = await kernel.setFindingState(ignore(id, by("critical")));

    expect(await numbersOf(storage, id)).toEqual({ critical: null, medium: 1, low: 2 });
    expect(first.redrawFailed).toHaveLength(1);
    const failure = first.redrawFailed[0] as {
      url: string;
      viewport: string;
      error: FlawDotErrorShape;
    };
    expect(failure).toMatchObject({ url: "https://example.com/", viewport: "desktop" });
    expect(failure.error.code).toBe("INTERNAL");

    broken = false;
    annotator.calls.length = 0;
    const again = await kernel.setFindingState(ignore(id, by("critical")));
    expect(again.redrawFailed).toEqual([]);
    expect(annotator.calls).toHaveLength(1); // drawn again though nothing changed in the numbers
  });

  it("goes on with the other pages when one fails", async () => {
    const about = "https://example.com/about";
    const annotator = fakeAnnotator({
      fail: (capture) =>
        capture.page.url === about ? new FlawDotError("INTERNAL", "no sharp") : undefined,
    });
    // Two pages of one template have the same fingerprints, so one ignore reaches both pictures.
    const made = makeKernel({ analyzers: [returning(drafts())], annotator });
    const handle = made.kernel.analyze(
      makePlan({
        pages: [
          { url: "https://example.com/", templateKey: "/", templateSize: 2 },
          { url: about, templateKey: "/", templateSize: 2 },
        ],
      }),
    );
    await collect(handle);
    const top = (await made.storage.findings.byRun(handle.runId)).find(
      (f) => f.severity === "critical",
    ) as Finding;
    annotator.calls.length = 0;

    const result = await made.kernel.setFindingState(ignore(handle.runId, top));

    expect(result.redrawFailed.map((failure) => failure.url)).toEqual([about]);
    expect(annotator.calls.map((call) => call.capture.page.url).sort()).toEqual([
      "https://example.com/",
      about,
    ]);
    expect(await numbersOf(made.storage, handle.runId)).toEqual({
      critical: null,
      medium: 1,
      low: 2,
    });
  });

  it("fills the path of a picture that was never drawn, and saves the run once", async () => {
    let broken = true;
    const annotator = fakeAnnotator({
      fail: () => (broken ? new FlawDotError("INTERNAL", "no sharp") : undefined),
    });
    const { kernel, storage, runId: id, by } = await analyzed({ annotator });
    expect((await storage.runs.get(id)).captures?.[0]).toMatchObject({ annotatedPath: null });
    broken = false;

    await kernel.setFindingState(ignore(id, by("critical")));

    expect((await storage.runs.get(id)).captures?.[0]).toMatchObject({
      annotatedPath: expect.stringContaining("annotated") as unknown as string,
    });
  });
});

describe("setFindingState: what it refuses", () => {
  it("a fingerprint that is not in the run", async () => {
    const { kernel, runId: id } = await analyzed();
    const error = await rejectionOf(() =>
      kernel.setFindingState({
        runId: id,
        fingerprint: fingerprint("f"),
        change: { kind: "open" },
      }),
    );
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toContain("No such problem");
  });

  it("a run that does not exist", async () => {
    const { kernel, by } = await analyzed();
    const error = await rejectionOf(() => kernel.setFindingState(ignore(runId(777), by("low"))));
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("a run that is still going", async () => {
    const { kernel, storage, runId: id, by } = await analyzed();
    await storage.runs.save(
      makeRun({ ...(await storage.runs.get(id)), status: "running", finishedAt: null }),
    );
    const error = await rejectionOf(() => kernel.setFindingState(ignore(id, by("low"))));
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toContain("still running");
  });

  it.each([
    ["a fingerprint that is not a sha256", { fingerprint: "abc" }],
    ["a reason that does not exist", { change: { kind: "ignored", reason: "later" } }],
    [
      "a time given by the caller",
      { change: { kind: "ignored", reason: "false_positive", at: "2026-01-01T00:00:00.000Z" } },
    ],
    ["a scope that does not exist", { scope: "project" }],
    ["a key that is not part of it", { projectId: "example.com" }],
  ])("%s, and nothing is changed", async (_what, bad) => {
    const { kernel, storage, runId: id, by } = await analyzed();
    const before = await numbersOf(storage, id);

    const error = await rejectionOf(() =>
      kernel.setFindingState({ ...ignore(id, by("low")), ...bad } as never),
    );

    expect(isFlawDotError(error) && error.code).toBe("INVALID_INPUT");
    expect(await numbersOf(storage, id)).toEqual(before);
    expect((await storage.findings.states((await storage.runs.get(id)).projectId)).size).toBe(0);
  });
});

describe("setFindingState: only what has the problem is made again", () => {
  it("does not draw a page that does not have the problem", async () => {
    const annotator = fakeAnnotator();
    const made = makeKernel({ analyzers: [returning(drafts())], annotator });
    const handle = made.kernel.analyze(
      makePlan({
        pages: [
          { url: "https://example.com/", templateKey: "/", templateSize: 1 },
          { url: "https://example.com/about", templateKey: "/about", templateSize: 1 },
        ],
      }),
    );
    await collect(handle);
    const top = (await made.storage.findings.byRun(handle.runId)).find(
      (f) => f.severity === "critical" && f.pageUrl === "https://example.com/",
    ) as Finding;
    annotator.calls.length = 0;

    await made.kernel.setFindingState(ignore(handle.runId, top));

    expect(annotator.calls.map((call) => call.capture.page.url)).toEqual(["https://example.com/"]);
  });

  it("with `all`, leaves alone a run of the project that does not have the problem", async () => {
    const first = await analyzed();
    const annotator = fakeAnnotator();
    const second = makeKernel({
      over: first,
      annotator,
      analyzers: [returning([elementDraft(7, "low")])], // another problem, so another fingerprint
    });
    const other = second.kernel.analyze(makePlan());
    await collect(other);
    annotator.calls.length = 0;

    await second.kernel.setFindingState({
      ...ignore(first.runId, first.by("critical")),
      scope: "all",
    });

    expect(annotator.calls.map((call) => call.capture.runId)).toEqual([first.runId]); // only the run that was named
    expect(await numbersOf(second.storage, other.runId)).toEqual({ low: 1 });
  });
});

describe("setFindingState: a run that a retry is going on", () => {
  it("is refused, because the numbers and pictures of the run are being made again", async () => {
    const script: Record<string, Behaviour> = {};
    const input = fakeInput(script);
    const { kernel, storage, by, runId: id } = await analyzed({ input });
    const run = await storage.runs.get(id);
    const page = run.pages[0]?.url ?? "";
    await storage.runs.save({ ...run, captures: [] });
    script[forPage(page)] = { hangsUntilAborted: true };
    const calls = input.calls.length;
    const retry = kernel.retryCapture(id, page, "desktop");
    await vi.waitFor(() => expect(input.calls).toHaveLength(calls + 1));

    await expect(kernel.setFindingState(ignore(id, by("critical")))).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });

    await retry.cancel();
  });
});
