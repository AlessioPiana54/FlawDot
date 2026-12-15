import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FlawDotError,
  type ReportData,
  type SetFindingStateInput,
  type ViewportName,
} from "@flawdot/core-model";
import type { SetFindingStateResult } from "@flawdot/kernel";
import { UNEXPECTED } from "../src/result.js";
import { R1, connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { PAGE_URL, donePage, makeReport, reportFinding } from "./support/report.js";

let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const FP_A = "a".repeat(64);
const FP_B = "b".repeat(64);
const FP_C = "c".repeat(64);

/** One page at one viewport with the findings that the test gives. */
const page = (
  viewport: ViewportName,
  findings: ReturnType<typeof reportFinding>[],
  url = PAGE_URL,
) => donePage({ viewport, findings, url });

const setup = async (
  report: ReportData,
  options: {
    result?: Partial<SetFindingStateResult>;
    kernel?: ConnectOptions["kernel"];
  } = {},
) => {
  const setFindingState = vi.fn((_input: SetFindingStateInput): Promise<SetFindingStateResult> =>
    Promise.resolve({ report, redrawFailed: [], ...options.result }),
  );
  const c = await start({
    kernel: { report: () => Promise.resolve(report), setFindingState, ...options.kernel },
  });
  return { c, setFindingState };
};
const call = (c: Connected, arguments_: Record<string, unknown>) =>
  c.client.callTool({
    name: "flawdot_set_finding_state",
    arguments: { runId: R1, action: "ignore", ...arguments_ },
  });

describe("flawdot_set_finding_state: the tool", () => {
  it("is listed as a tool that changes a saved state but destroys nothing, and can be called again", async () => {
    const { c } = await setup(makeReport());

    const { tools } = await c.client.listTools();

    const tool = tools.find((candidate) => candidate.name === "flawdot_set_finding_state");
    expect(tool?.title).toBe("Ignore or bring back a problem");
    expect(tool?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(tool?.inputSchema.required).toEqual(["runId", "action"]);
    expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual([
      "action",
      "number",
      "page",
      "reason",
      "ref",
      "runId",
      "scope",
      "viewport",
    ]);
  });

  it.each([
    ["neither a number nor a ref", {}],
    ["a number and a ref together", { number: 1, ref: "aaaaaaaaaaaa" }],
    ["a number to bring a problem back", { number: 1, action: "reopen" }],
    [
      "a reason when a problem is brought back",
      { ref: "aaaaaaaaaaaa", action: "reopen", reason: "false_positive" },
    ],
    ["a ref that is not twelve hex characters", { ref: "xyz" }],
    ["a number of zero", { number: 0 }],
    ["an action that does not exist", { number: 1, action: "delete" }],
    ["a scope that does not exist", { number: 1, scope: "everything" }],
    ["a key that is not an option", { number: 1, fingerprint: FP_A }],
  ])("refuses %s before it reaches the kernel", async (_label, arguments_) => {
    const { c, setFindingState } = await setup(makeReport());

    const result = await call(c, arguments_);

    expect(result.isError).toBe(true);
    expect(setFindingState).not.toHaveBeenCalled();
  });
});

describe("flawdot_set_finding_state: ignoring a problem by its circle number", () => {
  const report = makeReport([page("desktop", [reportFinding({ number: 4, fingerprint: FP_B })])]);

  it("finds the problem of that circle and asks the kernel to ignore it, for this run", async () => {
    const { c, setFindingState } = await setup(report);

    const result = await call(c, { number: 4 });

    expect(result.isError).toBeFalsy();
    expect(setFindingState).toHaveBeenCalledOnce();
    expect(setFindingState.mock.calls[0]?.[0]).toEqual({
      runId: R1,
      fingerprint: FP_B,
      change: { kind: "ignored", reason: "false_positive" },
      scope: "run",
    });
  });

  it("takes the reason and the scope of the call", async () => {
    const { c, setFindingState } = await setup(report);

    await call(c, { number: 4, reason: "not_a_problem", scope: "all" });

    expect(setFindingState.mock.calls[0]?.[0]).toMatchObject({
      change: { kind: "ignored", reason: "not_a_problem" },
      scope: "all",
    });
  });

  it("tells which problem it was, how to bring it back, and that it holds for the whole site", async () => {
    const { c } = await setup(report);

    const text = textOf(await call(c, { number: 4 }));

    expect(text).toContain("Text has too little contrast");
    expect(text).toContain("bbbbbbbbbbbb");
    expect(text).toContain("reopen");
    expect(text).toContain("whole site");
    expect(text).toContain("flawdot_next");
  });

  it("says that only this run was drawn again, or every run, as the scope was", async () => {
    const { c } = await setup(report);

    expect(textOf(await call(c, { number: 4 }))).toContain("this run");
    expect(textOf(await call(c, { number: 4, scope: "all" }))).toContain("every run");
  });

  it("says that there is no such circle in the run", async () => {
    const { c, setFindingState } = await setup(report);

    const result = await call(c, { number: 9 });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("number 9");
    expect(setFindingState).not.toHaveBeenCalled();
  });

  it("does not take a circle that still shows on a problem that is ignored: the circle names a problem that counts", async () => {
    const stale = makeReport([
      page("desktop", [reportFinding({ number: 4, fingerprint: FP_B }, true)]),
    ]);
    const { c, setFindingState } = await setup(stale);

    const result = await call(c, { number: 4 });

    expect(result.isError).toBe(true);
    expect(setFindingState).not.toHaveBeenCalled();
  });

  it("does not take a circle of a problem that is already ignored, because it has no number any more", async () => {
    const ignoredOnly = makeReport([
      page("desktop", [reportFinding({ number: null, fingerprint: FP_B }, true)]),
    ]);
    const { c } = await setup(ignoredOnly);

    const result = await call(c, { number: 4 });

    expect(result.isError).toBe(true);
  });
});

describe("flawdot_set_finding_state: a number that is on more than one picture", () => {
  const two = makeReport([
    page("desktop", [reportFinding({ number: 3, fingerprint: FP_A, title: "Desktop problem" })]),
    page("mobile", [reportFinding({ number: 3, fingerprint: FP_B, title: "Mobile problem" })]),
  ]);

  it("asks which picture, and lists them, when the problems are not the same", async () => {
    const { c, setFindingState } = await setup(two);

    const result = await call(c, { number: 3 });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("desktop");
    expect(text).toContain("mobile");
    expect(text).toContain("viewport");
    expect(setFindingState).not.toHaveBeenCalled();
  });

  it("takes the one of the viewport that is named", async () => {
    const { c, setFindingState } = await setup(two);

    await call(c, { number: 3, viewport: "mobile" });

    expect(setFindingState.mock.calls[0]?.[0]).toMatchObject({ fingerprint: FP_B });
  });

  it("takes the one of the page that is named", async () => {
    const pages = makeReport([
      page("desktop", [reportFinding({ number: 3, fingerprint: FP_A })], "http://localhost:3000/a"),
      page("desktop", [reportFinding({ number: 3, fingerprint: FP_B })], "http://localhost:3000/b"),
    ]);
    const { c, setFindingState } = await setup(pages);

    await call(c, { number: 3, page: "HTTP://localhost:3000/b#top" });

    expect(setFindingState.mock.calls[0]?.[0]).toMatchObject({ fingerprint: FP_B });
  });

  it("does not ask when the same problem is on every picture, because it is one problem", async () => {
    const same = makeReport([
      page("desktop", [reportFinding({ number: 3, fingerprint: FP_A })]),
      page("mobile", [reportFinding({ number: 3, fingerprint: FP_A })]),
    ]);
    const { c, setFindingState } = await setup(same);

    const result = await call(c, { number: 3 });

    expect(result.isError).toBeFalsy();
    expect(setFindingState).toHaveBeenCalledOnce();
  });
});

describe("flawdot_set_finding_state: by ref, to bring a problem back", () => {
  const withIgnored = makeReport([
    page("desktop", [
      reportFinding({ number: null, fingerprint: FP_C, title: "Hidden thing" }, true),
      reportFinding({ number: 1, fingerprint: FP_A }),
    ]),
  ]);

  it("finds an ignored problem by its ref and asks the kernel to open it", async () => {
    const { c, setFindingState } = await setup(withIgnored);

    const result = await call(c, { action: "reopen", ref: "cccccccccccc" });

    expect(result.isError).toBeFalsy();
    expect(setFindingState.mock.calls[0]?.[0]).toEqual({
      runId: R1,
      fingerprint: FP_C,
      change: { kind: "open" },
      scope: "run",
    });
    expect(textOf(await call(c, { action: "reopen", ref: "cccccccccccc" }))).toContain(
      "Hidden thing",
    );
  });

  it("can ignore by ref too, so that a drawing that failed is drawn again with the same words", async () => {
    const { c, setFindingState } = await setup(withIgnored);

    await call(c, { ref: "cccccccccccc" });

    expect(setFindingState.mock.calls[0]?.[0]).toMatchObject({
      fingerprint: FP_C,
      change: { kind: "ignored" },
    });
  });

  it("says that no problem of the run has that ref", async () => {
    const { c, setFindingState } = await setup(withIgnored);

    const result = await call(c, { action: "reopen", ref: "dddddddddddd" });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("dddddddddddd");
    expect(setFindingState).not.toHaveBeenCalled();
  });

  it("says that a ref is not enough when two problems begin with it", async () => {
    const clash = makeReport([
      page("desktop", [
        reportFinding({ number: 1, fingerprint: `abc${"0".repeat(61)}` }),
        reportFinding({ number: 2, fingerprint: `abc${"0".repeat(9)}${"1".repeat(52)}` }),
      ]),
    ]);
    const { c, setFindingState } = await setup(clash);

    const result = await call(c, { ref: "abc000000000" });

    expect(result.isError).toBe(true);
    expect(setFindingState).not.toHaveBeenCalled();
  });
});

describe("flawdot_set_finding_state: what goes wrong", () => {
  const report = makeReport([page("desktop", [reportFinding({ number: 1, fingerprint: FP_A })])]);

  it("refuses to change a run that is still going, and names the tools that end it", async () => {
    const report1 = vi.fn(() => Promise.resolve(report));
    const setFindingState = vi.fn();
    const c = await start({ kernel: { report: report1, setFindingState } });
    await c.client.callTool({ name: "flawdot_analyze", arguments: { url: PAGE_URL } });

    const result = await call(c, { number: 1 });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("still going");
    expect(text).toContain("flawdot_next");
    expect(text).toContain("flawdot_cancel");
    expect(setFindingState).not.toHaveBeenCalled();
  });

  it("tells the error of the kernel for a run that it does not know", async () => {
    const { c } = await setup(report, {
      kernel: {
        report: () => Promise.reject(new FlawDotError("INVALID_INPUT", "Run not found.")),
      },
    });

    const result = await call(c, { number: 1 });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Run not found.");
  });

  it("says that the pictures that could not be drawn are to be drawn again, with the ref to ask with", async () => {
    const { c } = await setup(report, {
      result: {
        redrawFailed: [
          {
            runId: R1,
            url: PAGE_URL,
            viewport: "desktop",
            error: { code: "INTERNAL", message: "no disk", retryable: false },
          },
        ],
      },
    });

    const result = await call(c, { number: 1 });

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("could not be drawn again");
    expect(text).toContain("saved");
    expect(text).toContain("aaaaaaaaaaaa");
    expect(text).toContain("desktop");
  });

  it("gives a fixed sentence for an unexpected error and keeps the detail in the log", async () => {
    const { c } = await setup(report, {
      kernel: {
        setFindingState: () => Promise.reject(new Error("SQLITE_FULL C:\\Users\\me\\secret")),
      },
    });

    const result = await call(c, { number: 1 });

    expect(textOf(result)).toBe(UNEXPECTED);
    expect(c.logs.join("\n")).toContain("secret");
  });
});
