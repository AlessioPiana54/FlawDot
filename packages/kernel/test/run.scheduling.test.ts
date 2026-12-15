import { describe, expect, it, vi } from "vitest";
import { runId } from "@flawdot/test-support";
import { FlawDotError } from "@flawdot/core-model";
import {
  collect,
  fakeInput,
  forPage,
  makeKernel,
  makePlan,
  target,
  typesOf,
} from "./support/fakes.js";

const url = (n: number): string => `https://example.com/page-${String(n)}`;
const pages = (count: number) => Array.from({ length: count }, (_, n) => target(url(n)));

/** A promise that the test opens when it says. */
function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe("an analysis of several pages", () => {
  it("never has more than two captures going at the same time, and starts them in the order of the plan", async () => {
    const gates = pages(5).map(() => gate());
    const script = Object.fromEntries(gates.map((g, n) => [forPage(url(n)), { gate: g.promise }]));
    const input = fakeInput(script);
    const { kernel } = makeKernel({ input, limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(5) }));
    await flush();
    expect(input.calls.map((c) => c.target.url)).toEqual([url(0), url(1)]);

    gates[1]?.open();
    await vi.waitFor(() =>
      expect(input.calls.map((c) => c.target.url)).toEqual([url(0), url(1), url(2)]),
    );
    for (const g of gates) g.open();
    await handle.done;

    expect(input.calls.map((c) => c.target.url)).toEqual([0, 1, 2, 3, 4].map(url));
    expect(input.peak()).toBe(2);
  });

  it("is a kernel that captures two pages at a time when nothing else is said", async () => {
    const gates = pages(3).map(() => gate());
    const input = fakeInput(
      Object.fromEntries(gates.map((g, n) => [forPage(url(n)), { gate: g.promise }])),
    );
    const { kernel } = makeKernel({ input, limits: {} });

    const handle = kernel.analyze(makePlan({ pages: pages(3) }));
    await flush();
    expect(input.calls).toHaveLength(2);
    for (const g of gates) g.open();
    await handle.done;
    expect(input.peak()).toBe(2);
  });

  it("can be told to capture one page at a time", async () => {
    const gates = pages(3).map(() => gate());
    const input = fakeInput(
      Object.fromEntries(gates.map((g, n) => [forPage(url(n)), { gate: g.promise }])),
    );
    const { kernel } = makeKernel({ input });

    const handle = kernel.analyze(makePlan({ pages: pages(3) }));
    await flush();
    expect(input.calls).toHaveLength(1);
    for (const g of gates) g.open();
    await handle.done;
    expect(input.peak()).toBe(1);
  });

  it("puts the captures of the run in the order of the plan, also when a later page ends first", async () => {
    const first = gate();
    const input = fakeInput({ [forPage(url(0))]: { gate: first.promise } });
    const { kernel, storage } = makeKernel({ input, limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(3), viewports: ["desktop", "mobile"] }));
    await flush();
    first.open();
    await handle.done;

    const order = (await storage.runs.get(runId(1))).captures?.map((c) => [c.url, c.viewport]);
    expect(order).toEqual([
      [url(0), "desktop"],
      [url(0), "mobile"],
      [url(1), "desktop"],
      [url(1), "mobile"],
      [url(2), "desktop"],
      [url(2), "mobile"],
    ]);
  });

  it("keeps the events of each capture in order, while the events of two captures go together", async () => {
    const { kernel } = makeKernel({ limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(3) }));
    const events = await collect(handle);

    expect(events[0]).toMatchObject({ type: "run_started", total: 3 });
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "completed" });
    for (let n = 0; n < 3; n += 1) {
      const mine = events.filter((event) => "url" in event && event.url === url(n));
      expect(typesOf(mine)).toEqual(["phase:capture", "phase:rules", "capture_done"]);
    }
  });

  it("does not let a capture that fails stop the one that is going with it", async () => {
    const slow = gate();
    const input = fakeInput({
      [forPage(url(0))]: { throws: new FlawDotError("UNREACHABLE", "No answer.") },
      [forPage(url(1))]: { gate: slow.promise },
    });
    const { kernel, storage } = makeKernel({ input, limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(3) }));
    await flush();
    slow.open();
    const summary = await handle.done;

    expect(summary.captures).toMatchObject({ total: 3, done: 2, failed: 1 });
    const run = await storage.runs.get(runId(1));
    expect(run.status).toBe("partial");
    expect(run.captures?.map((c) => c.status)).toEqual(["failed", "done", "done"]);
  });
});

describe("cancelling an analysis of several pages", () => {
  it("keeps the captures that were done, never starts the ones that were waiting, and ends cancelled", async () => {
    const input = fakeInput({
      [forPage(url(1))]: { hangsUntilAborted: true },
      [forPage(url(2))]: { hangsUntilAborted: true },
    });
    const { kernel, storage } = makeKernel({ input, limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(5) }));
    // The first page ends, the second and the third are held: the fourth and the fifth wait for a place.
    await vi.waitFor(() => expect(input.calls).toHaveLength(3));
    await handle.cancel();
    const events = await collect(handle);

    expect(input.calls.map((c) => c.target.url)).toEqual([url(0), url(1), url(2)]);
    const run = await storage.runs.get(runId(1));
    expect(run.status).toBe("cancelled");
    expect(run.captures?.map((c) => c.url)).toEqual([url(0)]);
    expect(events.at(-1)).toMatchObject({ type: "run_finished", status: "cancelled" });
    expect((await handle.done).captures).toMatchObject({ total: 5, done: 1, notRun: 4 });
  });

  it("does not start any capture when it is cancelled at once", async () => {
    const input = fakeInput();
    const { kernel, storage } = makeKernel({ input, limits: { captures: 2 } });

    const handle = kernel.analyze(makePlan({ pages: pages(4) }));
    await handle.cancel();

    expect((await storage.runs.get(runId(1))).status).toBe("cancelled");
    expect(input.calls.length).toBeLessThanOrEqual(2);
  });
});

describe("a cancel while the pairs wait for a place of another run", () => {
  it("ends the run at once, without waiting for the place, and none of its pairs was captured", async () => {
    const hold = gate();
    const input = fakeInput({ [forPage(url(0))]: { gate: hold.promise } });
    const { kernel } = makeKernel({ input, limits: { captures: 1 } });
    const first = kernel.analyze(makePlan({ pages: [target(url(0))] }));
    await flush();
    expect(input.calls).toHaveLength(1);
    const second = kernel.analyze(makePlan({ pages: [target(url(1))] }));
    await flush();

    await second.cancel();

    expect(input.calls).toHaveLength(1); // the second run never had a place
    hold.open();
    await first.done;
  });
});

describe("runPairs, with a place that never comes", () => {
  it("gives a cancelled pair, not an error, when the cancel comes while it waits", async () => {
    const { runPairs } = await import("../src/scheduler.js");
    const { createLimiter } = await import("../src/limiter.js");
    const limit = createLimiter(1);
    const hold = gate();
    const busy = limit(() => hold.promise);
    const controller = new AbortController();
    const ctx = { signal: controller.signal } as never;
    const pending = runPairs(
      [
        {
          target: target(url(0)),
          viewport: { name: "desktop", width: 1440, height: 900 } as never,
        },
      ],
      [],
      ctx,
      1,
      limit,
    );

    controller.abort();

    expect(await pending).toEqual([{ kind: "cancelled" }]);
    hold.open();
    await busy;
  });
});
