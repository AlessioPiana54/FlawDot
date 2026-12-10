import { FlawDotError, type AiFulfiller, type AiMode } from "@flawdot/core-model";
import { sampleAiRequest } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import {
  AI_CLOSED_MESSAGE,
  AI_MAX_TASKS_PER_PAGE,
  AI_MAX_TASKS_PER_RUN,
  createAiSession,
} from "../src/ai-session.js";

const request = (requestId: string) => sampleAiRequest({ requestId });
const never = new AbortController().signal;
const ANSWER = { response: { findings: [] }, model: "m" } as never;

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/** A fulfiller that does what the script says for each request id, and remembers who it was asked and the signals. */
function scripted(
  mode: AiMode["kind"],
  script: (id: string, signal: AbortSignal) => unknown,
): AiFulfiller & { asked: string[]; signals: Map<string, AbortSignal> } {
  const asked: string[] = [];
  const signals = new Map<string, AbortSignal>();
  return {
    mode,
    asked,
    signals,
    fulfill: async (req, signal) => {
      asked.push(req.requestId);
      signals.set(req.requestId, signal as AbortSignal);
      return script(req.requestId, signal as AbortSignal) as never;
    },
  };
}

describe("the limits of the AI of a run", () => {
  it("are 12 tasks for a page and 60 for a run", () => {
    expect(AI_MAX_TASKS_PER_PAGE).toBe(12);
    expect(AI_MAX_TASKS_PER_RUN).toBe(60);
  });
});

describe("reserve", () => {
  const session = (caps = { perPage: 12, perRun: 60 }) =>
    createAiSession(
      scripted("byok", () => ANSWER),
      4,
      caps,
    );

  it("lets through the analyzers of a page that fit, in their order", () => {
    expect(session().reserve([4, 4, 4])).toEqual(["ok", "ok", "ok"]);
  });

  it("drops a whole analyzer that does not fit in the page, never some of its tiles", () => {
    expect(session().reserve([6, 6, 6])).toEqual(["ok", "ok", "page"]);
    expect(session().reserve([13])).toEqual(["page"]);
  });

  it("accepts exactly the cap of the page and refuses one more", () => {
    expect(session().reserve([12])).toEqual(["ok"]);
    expect(session().reserve([6, 6])).toEqual(["ok", "ok"]);
    expect(session().reserve([6, 7])).toEqual(["ok", "page"]);
  });

  it("lets a smaller analyzer after a dropped one still fit", () => {
    expect(session().reserve([10, 5, 2])).toEqual(["ok", "page", "ok"]);
  });

  it("does not count an analyzer that asks nothing", () => {
    expect(session().reserve([0, 12, 0])).toEqual(["ok", "ok", "ok"]);
  });

  it("counts the run: the pages that come after what is left of the cap are dropped", () => {
    const one = session({ perPage: 12, perRun: 20 });
    expect(one.reserve([12])).toEqual(["ok"]);
    expect(one.reserve([8])).toEqual(["ok"]); // 20: exactly the cap of the run
    expect(one.reserve([1])).toEqual(["run"]);
    expect(one.reserve([0])).toEqual(["ok"]);
  });

  it("says the cap of the page before the one of the run, and does not use the run for what it dropped", () => {
    const one = session({ perPage: 4, perRun: 6 });
    expect(one.reserve([5])).toEqual(["page"]);
    expect(one.reserve([4])).toEqual(["ok"]);
    expect(one.reserve([3])).toEqual(["run"]);
    expect(one.reserve([2])).toEqual(["ok"]);
  });

  it("is made of no waiting: two pages that ask together cannot both take what is left", () => {
    const one = session({ perPage: 12, perRun: 12 });
    const first = one.reserve([8]);
    const second = one.reserve([8]);
    expect([first[0], second[0]]).toEqual(["ok", "run"]);
  });
});

describe("claimReport", () => {
  it("gives the right to tell something once for each key, to the first caller", () => {
    const one = createAiSession(scripted("byok", () => ANSWER));
    expect(one.claimReport("a")).toBe(true);
    expect(one.claimReport("a")).toBe(false);
    expect(one.claimReport("b")).toBe(true);
  });

  it("does not share the right between sessions", () => {
    const first = createAiSession(scripted("byok", () => ANSWER));
    const second = createAiSession(scripted("byok", () => ANSWER));
    first.claimReport("a");
    expect(second.claimReport("a")).toBe(true);
  });

  it("is separate from the key that was refused", () => {
    const one = createAiSession(scripted("byok", () => ANSWER));
    expect(one.claimAuthReport()).toBe(true);
    expect(one.claimReport("AI_AUTH")).toBe(true);
  });
});

describe("the breaker of a run whose AI is Claude Code", () => {
  const timeout = () => new FlawDotError("TIMEOUT", "Too slow.", { retryable: true });

  it("closes the AI at the first timeout: what comes after is refused and nobody is called", async () => {
    const fulfiller = scripted("subscription", () => {
      throw timeout();
    });
    const one = createAiSession(fulfiller);

    const first = await one.ask(request("a"), never).catch((e: unknown) => e);
    const later = await one.ask(request("b"), never).catch((e: unknown) => e);

    expect(first).toMatchObject({ code: "TIMEOUT", message: AI_CLOSED_MESSAGE });
    expect(later).toMatchObject({ code: "TIMEOUT", message: AI_CLOSED_MESSAGE });
    expect(fulfiller.asked).toEqual(["a"]);
    expect(one.enabled).toBe(false);
  });

  it("is not tripped by a timeout when the answers are with the key of the user: that one is the provider's", async () => {
    const fulfiller = scripted("byok", () => {
      throw timeout();
    });
    const one = createAiSession(fulfiller);

    await one.ask(request("a"), never).catch(() => undefined);
    const second = await one.ask(request("b"), never).catch((e: unknown) => e);

    expect(second).toMatchObject({ code: "TIMEOUT", message: "Too slow." });
    expect(fulfiller.asked).toEqual(["a", "b"]);
    expect(one.enabled).toBe(true);
  });

  it("is not tripped by another failure", async () => {
    const fulfiller = scripted("subscription", () => {
      throw new FlawDotError("INTERNAL", "Broken.");
    });
    const one = createAiSession(fulfiller);

    await one.ask(request("a"), never).catch(() => undefined);
    await one.ask(request("b"), never).catch(() => undefined);

    expect(fulfiller.asked).toEqual(["a", "b"]);
    expect(one.enabled).toBe(true);
  });

  it("drops the requests that wait for Claude Code: their signal is aborted, and they say that the AI is closed", async () => {
    const hold = gate();
    const fulfiller = scripted("subscription", (id, signal) => {
      if (id === "a") throw timeout();
      return new Promise((_, reject) => {
        signal.addEventListener(
          "abort",
          () => reject(new FlawDotError("CANCELLED", "Cancelled.")),
          {
            once: true,
          },
        );
        void hold.promise;
      });
    });
    const one = createAiSession(fulfiller);

    const waiting = one.ask(request("b"), never).catch((e: unknown) => e);
    const tripping = one.ask(request("a"), never).catch((e: unknown) => e);

    expect(await tripping).toMatchObject({ code: "TIMEOUT", message: AI_CLOSED_MESSAGE });
    expect(await waiting).toMatchObject({ code: "TIMEOUT", message: AI_CLOSED_MESSAGE });
    expect(fulfiller.signals.get("b")?.aborted).toBe(true);
  });

  it("does not take a cancel of the user for the breaker: that one is told as a cancel", async () => {
    const controller = new AbortController();
    const fulfiller = scripted(
      "subscription",
      (_id, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener(
            "abort",
            () => reject(new FlawDotError("CANCELLED", "Cancelled.")),
            {
              once: true,
            },
          );
        }),
    );
    const one = createAiSession(fulfiller);

    const pending = one.ask(request("a"), controller.signal).catch((e: unknown) => e);
    controller.abort();

    expect(await pending).toMatchObject({ code: "CANCELLED" });
    expect(one.enabled).toBe(true);
  });

  it("keeps an answer that was already given when the breaker closes", async () => {
    const fulfiller = scripted("subscription", (id) => {
      if (id === "slow") throw timeout();
      return ANSWER;
    });
    const one = createAiSession(fulfiller);

    const answered = one.ask(request("fast"), never);
    const slow = one.ask(request("slow"), never).catch((e: unknown) => e);

    expect(await answered).toBe(ANSWER);
    expect(await slow).toMatchObject({ code: "TIMEOUT" });
  });

  it("does not close the AI of another run: the session is made for one", async () => {
    const tripping = createAiSession(
      scripted("subscription", () => {
        throw timeout();
      }),
    );
    await tripping.ask(request("a"), never).catch(() => undefined);
    const other = createAiSession(scripted("subscription", () => ANSWER));

    expect(other.enabled).toBe(true);
    expect(await other.ask(request("a"), never)).toBe(ANSWER);
  });
});
