import { afterEach, describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { sampleAiRequest } from "@flawdot/test-support";
import { R1, connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { fakeHandle, summaryOf } from "./support/fake-handle.js";

let current: Connected | undefined;
const start = async (
  override: Parameters<typeof connect>[0] = {},
  options: ConnectOptions = {},
): Promise<Connected> => {
  current = await connect(override, options);
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const analyze = (c: Connected) =>
  c.client.callTool({ name: "flawdot_analyze", arguments: { url: "http://localhost:3000/" } });
const cancel = (c: Connected, arguments_: Record<string, unknown> = {}) =>
  c.client.callTool({ name: "flawdot_cancel", arguments: arguments_ });

describe("flawdot_cancel", () => {
  it("is listed as a tool that changes the run but destroys nothing, and can be called again", async () => {
    const { client } = await start();

    const { tools } = await client.listTools();

    const tool = tools.find((candidate) => candidate.name === "flawdot_cancel");
    expect(tool?.title).toBe("Stop an analysis");
    expect(tool?.annotations).toEqual({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
    expect(tool?.inputSchema.required).toBeUndefined();
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["runId"]);
  });

  it("stops the run that is going when no id is given, and says what was kept", async () => {
    const summary = summaryOf(R1, {
      status: "cancelled",
      captures: { total: 8, done: 3, failed: 1, notRun: 4 },
    });
    const handle = fakeHandle(R1, { cancelSummary: summary });
    const c = await start({}, { kernel: { analyze: () => handle } });
    await analyze(c);

    const result = await cancel(c);

    expect(result.isError).toBeFalsy();
    expect(handle.cancelled()).toBe(1);
    const text = textOf(result);
    expect(text).toContain(R1);
    expect(text).toContain("stopped");
    expect(text).toContain("3 of 8 captures");
    expect(text).toContain("1 failed");
    expect(text).toContain("4 not run");
    expect(text).toContain("saved");
    expect(text).toContain("flawdot_next");
  });

  it("stops the run that is named", async () => {
    const c = await start();
    await analyze(c);

    const result = await cancel(c, { runId: R1 });

    expect(result.isError).toBeFalsy();
    expect(c.handles[0]?.cancelled()).toBe(1);
  });

  it("leaves the result of what was captured to flawdot_next", async () => {
    const c = await start();
    await analyze(c);
    await cancel(c);

    const result = await c.client.callTool({ name: "flawdot_next", arguments: { runId: R1 } });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("FlawDot analysis");
  });

  it("lets a new analysis start after the stop", async () => {
    const c = await start();
    await analyze(c);
    await cancel(c);

    const again = await analyze(c);

    expect(again.isError).toBeFalsy();
  });

  it("says that there is nothing to stop when no analysis is going", async () => {
    const c = await start();

    const result = await cancel(c);

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("No analysis is going");
  });

  it("says it does not know a run id that did not come from this server", async () => {
    const c = await start();

    const result = await cancel(c, { runId: "run-that-is-not-here" });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Unknown run id");
  });

  it("does not touch a run that is already over, and says so", async () => {
    const c = await start();
    await analyze(c);
    c.handles[0]?.finish();
    await c.client.callTool({ name: "flawdot_next", arguments: { runId: R1 } });

    const result = await cancel(c, { runId: R1 });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("already over");
    expect(c.handles[0]?.cancelled()).toBe(0);
  });

  it("says that the task that waited for Claude Code is dropped and the AI is off for the rest of the run", async () => {
    const controller = new AbortController();
    const handle = fakeHandle(R1, { onCancel: () => controller.abort() });
    const c = await start({ ai: { kind: "subscription" } }, { kernel: { analyze: () => handle } });
    await analyze(c);
    const answered = c.queue.submit(
      sampleAiRequest({ requestId: "ai-one", runId: R1 }),
      controller.signal,
    );
    const outcome = answered.then(
      () => "answered",
      (error: unknown) => (error instanceof FlawDotError ? error.code : "other"),
    );

    const result = await cancel(c);

    expect(textOf(result)).toContain("AI off for the rest of this run");
    expect(c.queue.peek(R1)).toBeUndefined();
    expect(await outcome).toBe("CANCELLED");
  });

  it("does not talk about the AI when no task was waiting", async () => {
    const c = await start({ ai: { kind: "subscription" } });
    await analyze(c);

    const result = await cancel(c);

    expect(textOf(result)).not.toContain("AI off");
  });
});
