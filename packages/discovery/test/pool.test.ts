import { describe, expect, it } from "vitest";
import { mapLimit } from "../src/pool.js";
import { failure, never } from "./support/errors.js";

const tick = (ms = 1): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe("mapLimit", () => {
  it("gives the results in the order of the items", async () => {
    const results = await mapLimit(
      [30, 1, 10],
      3,
      async (ms, index) => {
        await tick(ms);
        return `${String(index)}:${String(ms)}`;
      },
      never,
    );
    expect(results).toEqual(["0:30", "1:1", "2:10"]);
  });

  it("never has more than the limit at the same time, and uses all of it", async () => {
    let active = 0;
    let peak = 0;
    await mapLimit(
      Array.from({ length: 20 }, (_, n) => n),
      4,
      async () => {
        active += 1;
        peak = Math.max(peak, active);
        await tick(2);
        active -= 1;
      },
      never,
    );
    expect(peak).toBe(4);
  });

  it("is fine with no items, and with fewer items than the limit", async () => {
    expect(await mapLimit([], 4, () => Promise.resolve(1), never)).toEqual([]);
    expect(await mapLimit([1, 2], 4, (n) => Promise.resolve(n * 2), never)).toEqual([2, 4]);
  });

  it("does not start another item once the signal is aborted, and says CANCELLED", async () => {
    const controller = new AbortController();
    const started: number[] = [];
    const run = mapLimit(
      Array.from({ length: 10 }, (_, n) => n),
      2,
      async (n) => {
        started.push(n);
        if (n === 1) controller.abort();
        await tick(2);
      },
      controller.signal,
    );
    expect((await failure(run)).code).toBe("CANCELLED");
    expect(started.length).toBeLessThanOrEqual(4);
  });

  it("does not start at all when the signal is aborted before", async () => {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    const error = await failure(
      mapLimit(
        [1, 2, 3],
        2,
        () => {
          calls += 1;
          return Promise.resolve(1);
        },
        controller.signal,
      ),
    );
    expect(error.code).toBe("CANCELLED");
    expect(calls).toBe(0);
  });

  it("stops the others when one fails, and gives that failure", async () => {
    const started: number[] = [];
    const run = mapLimit(
      Array.from({ length: 20 }, (_, n) => n),
      2,
      async (n) => {
        started.push(n);
        await tick(2);
        if (n === 1) throw new Error("boom");
      },
      never,
    );
    await expect(run).rejects.toThrow("boom");
    await tick(100); // long enough for the others to go through every item, if they were not stopped
    expect(started.length).toBeLessThanOrEqual(3); // the two that started together, and one more at the same moment
  });
});
