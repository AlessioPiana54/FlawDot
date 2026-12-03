import { FlawDotError, type AiFulfiller } from "@flawdot/core-model";
import { rejectionOf, sampleAiRequest, sampleAiResponse } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { createAiSession } from "../src/ai-session.js";

const answer = { response: sampleAiResponse(), model: "claude-code" } as const;
const signal = new AbortController().signal;
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** A fulfiller that holds every request until the test lets it end. */
function holding(mode: AiFulfiller["mode"] = "byok") {
  const open: (() => void)[] = [];
  let calls = 0;
  let peak = 0;
  let active = 0;
  const fulfiller: AiFulfiller = {
    mode,
    fulfill: async () => {
      calls += 1;
      active += 1;
      peak = Math.max(peak, active);
      await new Promise<void>((resolve) => open.push(resolve));
      active -= 1;
      return answer;
    },
  };
  return { fulfiller, release: () => open.shift()?.(), calls: () => calls, peak: () => peak };
}

describe("createAiSession", () => {
  it("is enabled for every fulfiller except the one that nobody answers", () => {
    expect(createAiSession({ mode: "none", fulfill: async () => "not_analyzed" }).enabled).toBe(
      false,
    );
    expect(createAiSession(holding("byok").fulfiller).enabled).toBe(true);
    expect(createAiSession(holding("subscription").fulfiller).enabled).toBe(true);
  });

  it("has a limit of 4 requests at the same time, and the fifth waits for a place", async () => {
    const held = holding();
    const session = createAiSession(held.fulfiller);

    const asks = Array.from({ length: 6 }, () => session.ask(sampleAiRequest(), signal));
    await flush();
    expect(held.calls()).toBe(4);
    held.release();
    await flush();
    expect(held.calls()).toBe(5);
    for (let i = 0; i < 5; i += 1) {
      held.release();
      await flush();
    }

    await Promise.all(asks);
    expect(held.peak()).toBe(4);
  });

  it("gives back what the fulfiller gives back, 'not_analyzed' included", async () => {
    const session = createAiSession({ mode: "none", fulfill: async () => "not_analyzed" });

    await expect(session.ask(sampleAiRequest(), signal)).resolves.toBe("not_analyzed");
  });

  it("passes a failure on as it is", async () => {
    const session = createAiSession({
      mode: "byok",
      fulfill: async () => {
        throw new FlawDotError("AI_RATE_LIMIT", "Busy.");
      },
    });

    expect((await rejectionOf(() => session.ask(sampleAiRequest(), signal))).code).toBe(
      "AI_RATE_LIMIT",
    );
  });

  it("stops asking after a refused key: the requests that wait are refused with the same error, and nobody is called", async () => {
    let calls = 0;
    const open: (() => void)[] = [];
    const session = createAiSession(
      {
        mode: "byok",
        fulfill: async () => {
          calls += 1;
          await new Promise<void>((resolve) => open.push(resolve));
          throw new FlawDotError("AI_AUTH", "The key was refused.");
        },
      },
      1,
    );

    const first = rejectionOf(() => session.ask(sampleAiRequest(), signal));
    const waiting = rejectionOf(() => session.ask(sampleAiRequest(), signal));
    await flush();
    open.shift()?.();
    const [one, two] = await Promise.all([first, waiting]);
    const later = await rejectionOf(() => session.ask(sampleAiRequest(), signal));

    expect([one.code, two.code, later.code]).toEqual(["AI_AUTH", "AI_AUTH", "AI_AUTH"]);
    expect(two.message).toBe("The key was refused.");
    expect(calls).toBe(1);
  });

  it("does not call anybody once the signal is aborted", async () => {
    const held = holding();
    const session = createAiSession(held.fulfiller);
    const controller = new AbortController();
    controller.abort();

    expect((await rejectionOf(() => session.ask(sampleAiRequest(), controller.signal))).code).toBe(
      "CANCELLED",
    );
    expect(held.calls()).toBe(0);
  });

  it("is made for one run: a refused key in one session does not touch another", async () => {
    const refusing = createAiSession({
      mode: "byok",
      fulfill: async () => {
        throw new FlawDotError("AI_AUTH", "No.");
      },
    });
    await rejectionOf(() => refusing.ask(sampleAiRequest(), signal));
    const other = createAiSession({ mode: "byok", fulfill: async () => answer });

    await expect(other.ask(sampleAiRequest(), signal)).resolves.toEqual(answer);
  });
});

describe("claimAuthReport", () => {
  it("gives the right to tell a refused key to the first caller only", () => {
    const session = createAiSession(holding().fulfiller);

    expect([1, 2, 3].map(() => session.claimAuthReport())).toEqual([true, false, false]);
  });

  it("is not shared between sessions, so a refused key of one run does not silence another", () => {
    const first = createAiSession(holding().fulfiller);
    const second = createAiSession(holding().fulfiller);

    expect(first.claimAuthReport()).toBe(true);
    expect(second.claimAuthReport()).toBe(true);
  });
});
