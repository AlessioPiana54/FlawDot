import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project, ProjectId } from "@flawdot/core-model";
import { runId } from "@flawdot/test-support";
import { UNEXPECTED } from "../src/result.js";
import { connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { summaryOf } from "./support/fake-handle.js";

let current: Connected | undefined;
const start = async (options: ConnectOptions = {}): Promise<Connected> => {
  current = await connect({}, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const SHOP: Project = {
  id: "shop.example" as ProjectId,
  origin: "https://shop.example",
  createdAt: "2026-01-02T10:00:00.000Z",
};
const LOCAL: Project = {
  id: "localhost-3000" as ProjectId,
  origin: "http://localhost:3000",
  createdAt: "2026-02-03T11:30:00.000Z",
};

const history = (c: Connected, arguments_: Record<string, unknown> = {}) =>
  c.client.callTool({ name: "flawdot_history", arguments: arguments_ });

describe("flawdot_history: the tool", () => {
  it("is listed as a tool that only reads, with an address and a limit as options", async () => {
    const { client } = await start();

    const { tools } = await client.listTools();

    const tool = tools.find((candidate) => candidate.name === "flawdot_history");
    expect(tool?.title).toBe("Look at the past analyses");
    expect(tool?.annotations).toEqual({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(tool?.inputSchema.required).toBeUndefined();
    expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual(["limit", "url"]);
  });
});

describe("flawdot_history: without an address", () => {
  it("lists the sites that were analyzed, with their project and when it began", async () => {
    const projects = vi.fn(() => Promise.resolve([SHOP, LOCAL]));
    const c = await start({ kernel: { projects } });

    const text = textOf(await history(c));

    expect(text).toContain("https://shop.example");
    expect(text).toContain("shop.example");
    expect(text).toContain("2026-01-02");
    expect(text).toContain("http://localhost:3000");
    expect(text).toContain("flawdot_history");
  });

  it("says that nothing was analyzed yet when there is no site", async () => {
    const c = await start({ kernel: { projects: () => Promise.resolve([]) } });

    const result = await history(c);

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("No site was analyzed yet");
  });
});

describe("flawdot_history: for a site", () => {
  const runs = [
    summaryOf(runId(2), {
      status: "partial",
      captures: { total: 6, done: 4, failed: 2, notRun: 0 },
      findings: 21,
      score: 64,
      band: "needs_work",
      needsReview: 3,
      startedAt: "2026-03-04T09:15:00.000Z",
    }),
    summaryOf(runId(1), {
      status: "completed",
      captures: { total: 6, done: 6, failed: 0, notRun: 0 },
      findings: 8,
      score: 91,
      band: "excellent",
      startedAt: "2026-03-01T08:00:00.000Z",
    }),
  ];

  it("finds the site by its origin, whatever the page of the address, and asks for its runs", async () => {
    const historyFn = vi.fn((_id: ProjectId, _options?: { limit?: number }) =>
      Promise.resolve(runs),
    );
    const c = await start({
      kernel: { projects: () => Promise.resolve([LOCAL, SHOP]), history: historyFn },
    });

    await history(c, { url: "HTTPS://Shop.example/products?page=2#top" });

    expect(historyFn).toHaveBeenCalledOnce();
    expect(historyFn.mock.calls[0]?.[0]).toBe(SHOP.id);
    expect(historyFn.mock.calls[0]?.[1]).toEqual({});
  });

  it("passes the limit on", async () => {
    const historyFn = vi.fn((_id: ProjectId, _options?: { limit?: number }) =>
      Promise.resolve(runs),
    );
    const c = await start({
      kernel: { projects: () => Promise.resolve([SHOP]), history: historyFn },
    });

    await history(c, { url: "https://shop.example/", limit: 5 });

    expect(historyFn.mock.calls[0]?.[1]).toEqual({ limit: 5 });
  });

  it("lists the runs as the kernel gave them, with status, score, captures, problems and places to review", async () => {
    const c = await start({
      kernel: {
        projects: () => Promise.resolve([SHOP]),
        history: () => Promise.resolve(runs),
      },
    });

    const text = textOf(await history(c, { url: "https://shop.example/" }));

    expect(text).toContain(runId(2));
    expect(text).toContain("2026-03-04 09:15");
    expect(text).toContain("finished, some captures failed or were not reached");
    expect(text).toContain("score 64 (needs work)");
    expect(text).toContain("4 of 6 captures");
    expect(text).toContain("2 failed");
    expect(text).toContain("21 problems");
    expect(text).toContain("3 need a manual review");
    expect(text).toContain(runId(1));
    expect(text).toContain("score 91 (excellent)");
    expect(text.indexOf(runId(2))).toBeLessThan(text.indexOf(runId(1)));
    expect(text).toContain("flawdot_next");
  });

  it("says a dash for the score of a run that analyzed nothing", async () => {
    const c = await start({
      kernel: {
        projects: () => Promise.resolve([SHOP]),
        history: () =>
          Promise.resolve([summaryOf(runId(3), { score: null, band: null, findings: 0 })]),
      },
    });

    const text = textOf(await history(c, { url: "https://shop.example/" }));

    expect(text).toContain("score —");
  });

  it("says that a site that was never analyzed has no analysis, and creates nothing", async () => {
    const historyFn = vi.fn((_id: ProjectId, _options?: { limit?: number }) =>
      Promise.resolve(runs),
    );
    const c = await start({
      kernel: { projects: () => Promise.resolve([LOCAL]), history: historyFn },
    });

    const result = await history(c, { url: "https://shop.example/" });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("No analysis of this site is saved yet");
    expect(historyFn).not.toHaveBeenCalled();
  });

  it("says that a site with no finished analysis has none", async () => {
    const c = await start({
      kernel: { projects: () => Promise.resolve([SHOP]), history: () => Promise.resolve([]) },
    });

    const result = await history(c, { url: "https://shop.example/" });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("No finished analysis");
  });

  it.each([
    ["an address that is not an address", { url: "not a url" }],
    ["an address of a file", { url: "file:///etc/passwd" }],
    ["a limit of zero", { url: "https://shop.example/", limit: 0 }],
    ["a limit that is too high", { url: "https://shop.example/", limit: 51 }],
  ])("refuses %s", async (_label, arguments_) => {
    const c = await start({ kernel: { projects: () => Promise.resolve([SHOP]) } });

    const result = await history(c, arguments_);

    expect(result.isError).toBe(true);
  });

  it("does not repeat the path or the query of the address", async () => {
    const c = await start({ kernel: { projects: () => Promise.resolve([LOCAL]) } });

    const result = await history(c, { url: "https://shop.example/a?token=SECRET-WORD" });

    expect(textOf(result)).not.toContain("SECRET-WORD");
  });

  it("gives a fixed sentence for an unexpected error and keeps the detail in the log", async () => {
    const c = await start({
      kernel: { projects: () => Promise.reject(new Error("SQLITE_BUSY C:\\Users\\me\\secret")) },
    });

    const result = await history(c);

    expect(textOf(result)).toBe(UNEXPECTED);
    expect(c.logs.join("\n")).toContain("secret");
  });
});
