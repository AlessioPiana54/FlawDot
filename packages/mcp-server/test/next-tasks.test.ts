import { afterEach, describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import { sampleAiRequest } from "@flawdot/test-support";
import {
  PNG_BASE64,
  R1,
  R2,
  connect,
  imagesOf,
  textOf,
  type Connected,
} from "./support/connect.js";
import { makeReport } from "./support/report.js";

let current: Connected | undefined;
const start = async (...args: Parameters<typeof connect>): Promise<Connected> => {
  current = await connect({ ai: { kind: "subscription" }, ...args[0] });
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const analyze = (c: Connected) =>
  c.client.callTool({ name: "flawdot_analyze", arguments: { url: "http://localhost:3000/" } });
const next = (c: Connected, runId = R1) =>
  c.client.callTool({ name: "flawdot_next", arguments: { runId } });

/** The kernel asks a question: it goes in the queue and waits. */
function ask(c: Connected, requestId: string, run = R1) {
  const controller = new AbortController();
  const answered = c.queue.submit(sampleAiRequest({ requestId, runId: run }), controller.signal);
  answered.catch(() => undefined);
  return { answered, controller };
}

describe("flawdot_next, when the AI waits for Claude Code", () => {
  it("hands out the task that waits, with its picture, and does not wait for the end of the run", async () => {
    const c = await start({ nextWaitMs: 60_000 });
    await analyze(c);
    ask(c, "ai-one");

    const result = await next(c);

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("ai-one");
    expect(text).toContain("flawdot_record_findings");
    expect(imagesOf(result)).toEqual([{ type: "image", data: PNG_BASE64, mimeType: "image/png" }]);
  });

  it("asks the reader for the picture of the tile, not for a picture of the report", async () => {
    const paths: string[] = [];
    const c = await start({
      nextWaitMs: 60_000,
      images: (path) => {
        paths.push(path);
        return Promise.resolve({ data: PNG_BASE64, mimeType: "image/png" });
      },
    });
    await analyze(c);
    c.queue
      .submit(
        sampleAiRequest({
          requestId: "ai-one",
          runId: R1,
          image: { path: "runs/run-1/tile-3.png", mediaType: "image/png" },
        }),
        new AbortController().signal,
      )
      .catch(() => undefined);

    await next(c);

    expect(paths).toEqual(["runs/run-1/tile-3.png"]);
  });

  it("hands out the same task again until it is answered", async () => {
    const c = await start({ nextWaitMs: 60_000 });
    await analyze(c);
    ask(c, "ai-one");

    const first = textOf(await next(c));
    const second = textOf(await next(c));

    expect(second).toBe(first);
  });

  it("hands out the next task after the answer, in the order they were asked", async () => {
    const c = await start({ nextWaitMs: 60_000 });
    await analyze(c);
    ask(c, "ai-one");
    ask(c, "ai-two");

    await c.client.callTool({
      name: "flawdot_record_findings",
      arguments: { requestId: "ai-one", findings: [] },
    });
    const result = await next(c);

    expect(textOf(result)).toContain("ai-two");
    expect(textOf(result)).not.toContain("ai-one");
  });

  it("wakes when the kernel asks while it waits, and gives the task", async () => {
    const c = await start({ nextWaitMs: 5_000 });
    await analyze(c);

    const waiting = next(c);
    setTimeout(() => ask(c, "ai-late"), 30);
    const result = await waiting;

    expect(textOf(result)).toContain("ai-late");
  });

  it("still tells the progress when nobody asks anything and the time is up", async () => {
    const c = await start({ nextWaitMs: 30 });
    await analyze(c);

    const result = await next(c);

    expect(textOf(result)).toMatch(/still running/);
    expect(imagesOf(result)).toEqual([]);
  });

  it("tells the progress, and does not wait for the end of the run, when the task that woke it is already gone", async () => {
    const c = await start({ nextWaitMs: 5_000 });
    await analyze(c);

    const waiting = next(c);
    await new Promise((resolve) => setTimeout(resolve, 50)); // next is now waiting
    const { controller } = ask(c, "ai-gone");
    controller.abort(); // the kernel gave the request up in the same moment

    const result = await Promise.race([
      waiting,
      new Promise<"hung">((resolve) => setTimeout(() => resolve("hung"), 1_000)),
    ]);
    expect(result).not.toBe("hung");
    expect(textOf(result as Awaited<typeof waiting>)).toMatch(/still running/);
  });

  it("gives the result, not a task, when the run is over", async () => {
    const c = await start({ nextWaitMs: 60_000 });
    c.report.mockResolvedValue(makeReport());
    await analyze(c);
    c.handles[0]?.finish();

    const result = await next(c);

    expect(textOf(result)).toContain("FlawDot analysis completed");
  });

  it("does not hand out a task of another run", async () => {
    const c = await start({ nextWaitMs: 30 });
    await analyze(c);
    ask(c, "ai-other", R2);

    const result = await next(c);

    expect(textOf(result)).not.toContain("ai-other");
    expect(textOf(result)).toMatch(/still running/);
  });

  it("gives the task with a note when its picture cannot be read, and not an error", async () => {
    const c = await start({
      nextWaitMs: 60_000,
      images: () => Promise.reject(new FlawDotError("INTERNAL", "The file is gone.")),
    });
    await analyze(c);
    ask(c, "ai-one");

    const result = await next(c);

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("ai-one");
    expect(textOf(result)).toMatch(/not attached/i);
  });

  it("leaves nothing waiting for the queue after the call is over", async () => {
    const c = await start({ nextWaitMs: 20 });
    await analyze(c);

    await next(c);
    ask(c, "ai-after");

    // a waiter that was left behind would hold the request: it must still be there for the next call
    expect(c.queue.peek(R1)?.requestId).toBe("ai-after");
  });
});
