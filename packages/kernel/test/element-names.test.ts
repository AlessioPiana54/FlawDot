import { describe, expect, it } from "vitest";
import { sampleCapture, makeFinding, findingId } from "@flawdot/test-support";
import { markIdSchema, type Finding } from "@flawdot/core-model";
import { namesOfFindings } from "../src/names.js";
import {
  URL_A,
  collect,
  elementDraft,
  fakeAnalyzer,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  pageDraft,
  target,
} from "./support/fakes.js";

const onElement = (mark: number, id: number): Finding =>
  makeFinding({
    id: findingId(id),
    location: {
      kind: "element",
      mark: markIdSchema.parse(mark),
      selector: `#e${String(mark)}`,
      box: { x: 0, y: 0, width: 10, height: 10 },
      count: 1,
    },
  });

describe("namesOfFindings", () => {
  it("gives the visible name of the element of each finding, by mark as text", () => {
    const names = namesOfFindings(sampleCapture(), [onElement(1, 1), onElement(3, 2)]);

    expect(names).toEqual({ "1": "Buy now", "3": "Terms" });
  });

  it("leaves out an element with no name, an empty name or only blanks, and a finding of the whole page", () => {
    const capture = sampleCapture({
      elements: sampleCapture().elements.map((element, index) => ({
        ...element,
        name: ([null, "", "   \n "] as const)[index] ?? null,
      })),
    });

    const names = namesOfFindings(capture, [
      onElement(1, 1),
      onElement(2, 2),
      onElement(3, 3),
      makeFinding({ id: findingId(4), location: { kind: "page" }, number: null }),
    ]);

    expect(names).toEqual({});
  });

  it("trims the name and says the mark of a finding that no element of the capture has by leaving it out", () => {
    const capture = sampleCapture({
      elements: sampleCapture().elements.map((element) => ({
        ...element,
        name: `  ${element.name ?? ""}  `,
      })),
    });

    expect(namesOfFindings(capture, [onElement(1, 1), onElement(99, 2)])).toEqual({
      "1": "Buy now",
    });
  });

  it("has no entry twice when two findings are on the same element", () => {
    expect(namesOfFindings(sampleCapture(), [onElement(2, 1), onElement(2, 2)])).toEqual({
      "2": "Welcome",
    });
  });
});

describe("the names in the report", () => {
  const tiled = () => fakeInput({ [forPage(URL_A)]: { tiled: true } });

  it("puts the name of the element on its finding, and none on a problem of the whole page", async () => {
    const analyzer = fakeAnalyzer(() => ({
      drafts: [elementDraft(1, "critical"), elementDraft(3, "medium"), pageDraft()],
      needsReview: 0,
    }));
    const { kernel } = makeKernel({ input: tiled(), analyzers: [analyzer] });

    const handle = kernel.analyze(makePlan({ pages: [target(URL_A)] }));
    await collect(handle);
    const report = await kernel.report(handle.runId);

    const byMark = (report.pages[0]?.findings ?? []).map((entry) => [
      entry.finding.location.kind === "element" ? entry.finding.location.mark : null,
      entry.name,
    ]);
    expect(byMark).toEqual(
      expect.arrayContaining([
        [1, "Buy now"],
        [3, "Terms"],
        [null, undefined],
      ]),
    );
    expect(byMark).toHaveLength(3);
  });

  it("keeps the name of an ignored finding too, as the entry stays in the list", async () => {
    const analyzer = fakeAnalyzer(() => ({
      drafts: [elementDraft(2, "critical")],
      needsReview: 0,
    }));
    const { kernel } = makeKernel({ input: tiled(), analyzers: [analyzer] });

    const handle = kernel.analyze(makePlan({ pages: [target(URL_A)] }));
    await collect(handle);
    const report = await kernel.report(handle.runId);

    expect(report.pages[0]?.findings[0]?.name).toBe("Welcome");
  });

  it("has no names when the capture has no finding on an element", async () => {
    const analyzer = fakeAnalyzer(() => ({ drafts: [pageDraft()], needsReview: 0 }));
    const { kernel, storage } = makeKernel({ input: tiled(), analyzers: [analyzer] });

    const handle = kernel.analyze(makePlan({ pages: [target(URL_A)] }));
    await collect(handle);

    const outcome = (await storage.runs.get(handle.runId)).captures?.[0];
    expect(outcome?.status === "done" && outcome.names).toBeUndefined();
  });
});
