import { describe, expect, it } from "vitest";
import { mapPool } from "../src/pool.js";

/** A promise that the test settles when it says. */
function gate<T = void>() {
  let open!: (value: T) => void;
  let fail!: (error: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  return { promise, open, fail };
}
const never = { aborted: false, addEventListener() {}, removeEventListener() {} };
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe("mapPool", () => {
  it("gives the results in the order of the items, whatever the order in which they end", async () => {
    const gates = [gate<string>(), gate<string>(), gate<string>()];
    const pool = mapPool([0, 1, 2], 3, (n) => gates[n]?.promise ?? Promise.resolve(""), never);
    gates[2]?.open("c");
    gates[0]?.open("a");
    gates[1]?.open("b");
    expect(await pool).toEqual(["a", "b", "c"]);
  });

  it("starts the items in their order, and never more than the limit at the same time", async () => {
    const started: number[] = [];
    const gates = [0, 1, 2, 3, 4].map(() => gate());
    let active = 0;
    let peak = 0;
    const pool = mapPool(
      [0, 1, 2, 3, 4],
      2,
      async (n) => {
        started.push(n);
        active += 1;
        peak = Math.max(peak, active);
        await gates[n]?.promise;
        active -= 1;
        return n;
      },
      never,
    );
    await flush();
    expect(started).toEqual([0, 1]);
    gates[1]?.open();
    await flush();
    expect(started).toEqual([0, 1, 2]);
    gates[0]?.open();
    gates[2]?.open();
    await flush();
    expect(started).toEqual([0, 1, 2, 3, 4]);
    gates[3]?.open();
    gates[4]?.open();
    expect(await pool).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
  });

  it("is sequential with a limit of 1", async () => {
    const order: string[] = [];
    await mapPool(
      ["a", "b", "c"],
      1,
      async (item) => {
        order.push(`start ${item}`);
        await Promise.resolve();
        order.push(`end ${item}`);
      },
      never,
    );
    expect(order).toEqual(["start a", "end a", "start b", "end b", "start c", "end c"]);
  });

  it("does not start a worker more than there are items", async () => {
    let calls = 0;
    const result = await mapPool(
      [1],
      5,
      async (n) => {
        calls += 1;
        return n;
      },
      never,
    );
    expect(result).toEqual([1]);
    expect(calls).toBe(1);
    expect(await mapPool([], 2, () => Promise.resolve(1), never)).toEqual([]);
  });

  it("starts nothing when it is stopped before, and leaves every item unstarted", async () => {
    let calls = 0;
    const result = await mapPool(
      [1, 2, 3],
      2,
      async () => {
        calls += 1;
        return 1;
      },
      { ...never, aborted: true },
    );
    expect(result).toEqual([undefined, undefined, undefined]);
    expect(calls).toBe(0);
  });

  it("stops taking items when it is stopped: the ones that were going finish and the others are left", async () => {
    const stop = { ...never, aborted: false };
    const gates = [gate(), gate(), gate(), gate()];
    const started: number[] = [];
    const pool = mapPool(
      [0, 1, 2, 3],
      2,
      async (n) => {
        started.push(n);
        await gates[n]?.promise;
        return `done ${String(n)}`;
      },
      stop,
    );
    await flush();
    stop.aborted = true;
    gates[0]?.open();
    gates[1]?.open();
    expect(await pool).toEqual(["done 0", "done 1", undefined, undefined]);
    expect(started).toEqual([0, 1]);
  });

  it("waits for the items that are going before it says that one failed, and takes no more", async () => {
    const slow = gate();
    const started: number[] = [];
    let settled = false;
    const pool = mapPool(
      [0, 1, 2],
      2,
      async (n) => {
        started.push(n);
        if (n === 0) throw new Error("boom");
        await slow.promise;
        return n;
      },
      never,
    ).then(
      () => "resolved",
      (error: unknown) => {
        settled = true;
        return error;
      },
    );
    await flush();
    expect(settled).toBe(false); // the item 1 is still going
    slow.open();
    expect(await pool).toMatchObject({ message: "boom" });
    expect(started).toEqual([0, 1]);
  });

  it.each([0, -1, 1.5, Number.NaN])("refuses a limit of %s", async (max) => {
    await expect(mapPool([1], max, () => Promise.resolve(1), never)).rejects.toThrow(
      /A limit is a whole number of 1 or more/,
    );
  });
});
