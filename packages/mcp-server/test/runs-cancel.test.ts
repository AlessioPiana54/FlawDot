import { describe, expect, it } from "vitest";
import { FlawDotError, singlePagePlan } from "@flawdot/core-model";
import { runId } from "@flawdot/test-support";
import { createRunRegistry } from "../src/runs.js";
import { fakeHandle } from "./support/fake-handle.js";

const plan = singlePagePlan("http://localhost:3000/", {
  viewports: ["desktop"],
  language: "en",
  ai: { kind: "none" },
});
const R1 = runId(1);

const rejection = async (run: () => Promise<unknown>): Promise<FlawDotError> => {
  try {
    await run();
  } catch (error) {
    if (error instanceof FlawDotError) return error;
    throw error;
  }
  throw new Error("expected a FlawDotError");
};

describe("the run that is going", () => {
  it("is none before a run starts and none again once it is over", async () => {
    const runs = createRunRegistry();
    expect(runs.current()).toBeUndefined();

    const handle = fakeHandle(R1);
    runs.start(plan, () => handle);
    expect(runs.current()?.runId).toBe(R1);

    handle.finish();
    await runs.get(R1).over;
    expect(runs.current()).toBeUndefined();
  });
});

describe("cancelling a run", () => {
  it("stops the run that is going when no id is given, waits for its end, and says it was going", async () => {
    const runs = createRunRegistry();
    const handle = fakeHandle(R1);
    runs.start(plan, () => handle);

    const outcome = await runs.cancel();

    expect(outcome.wasGoing).toBe(true);
    expect(outcome.run.runId).toBe(R1);
    expect(handle.cancelled()).toBe(1);
    expect(outcome.run.isOver()).toBe(true);
  });

  it("stops the run that is named", async () => {
    const runs = createRunRegistry();
    const handle = fakeHandle(R1);
    runs.start(plan, () => handle);

    const outcome = await runs.cancel(R1);

    expect(outcome.wasGoing).toBe(true);
    expect(handle.cancelled()).toBe(1);
  });

  it("says INVALID_INPUT when no id is given and no run is going", async () => {
    const error = await rejection(() => createRunRegistry().cancel());
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.message).toContain("No analysis is going");
  });

  it("says INVALID_INPUT for an id that did not come from this server", async () => {
    const error = await rejection(() => createRunRegistry().cancel(runId(9)));
    expect(error.code).toBe("INVALID_INPUT");
  });

  it("does not touch a run that is already over, and says it was not going", async () => {
    const runs = createRunRegistry();
    const handle = fakeHandle(R1);
    runs.start(plan, () => handle);
    handle.finish();
    await runs.get(R1).over;

    const outcome = await runs.cancel(R1);

    expect(outcome.wasGoing).toBe(false);
    expect(handle.cancelled()).toBe(0);
  });

  it("lets a second start happen after the cancel", async () => {
    const runs = createRunRegistry();
    runs.start(plan, () => fakeHandle(R1));
    await runs.cancel();

    expect(() => runs.start(plan, () => fakeHandle(runId(2)))).not.toThrow();
  });
});
