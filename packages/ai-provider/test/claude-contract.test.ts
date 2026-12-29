import { runAiProviderContract, sampleAiResponse } from "@flawdot/test-support";
import {
  createAnthropicTransport,
  createClaudeProvider,
  costOf,
  createProviderFulfiller,
} from "../src/index.js";
import { sampleAiRequest } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";

// The contract of every provider, run on the real one all the way down: the provider, the adapter of the SDK and the SDK
// itself, with a `fetch` of the test in place of the network (N1). Cutting the network makes `fetch` fail the way it does
// when the connection is gone, so the suite checks what the real adapter makes of it.
const KEY = ["a", "value", "for", "the", "tests"].join("-");
const PNG = new Uint8Array([137, 80, 78, 71]);

const MESSAGE = {
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [{ type: "text", text: JSON.stringify(sampleAiResponse()) }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

function provider() {
  let cut = false;
  const fetchImpl = ((input: string | URL | Request) => {
    if (cut) return Promise.reject(new TypeError("fetch failed"));
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = url.endsWith("/count_tokens") ? { input_tokens: 1200 } : MESSAGE;
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  }) as typeof fetch;
  return {
    subject: createClaudeProvider({
      transport: createAnthropicTransport({
        apiKey: KEY,
        fetch: fetchImpl,
        baseURL: "http://fake.invalid",
      }),
      readImage: () => Promise.resolve(PNG),
    }),
    breakNetwork: () => {
      cut = true;
    },
  };
}

runAiProviderContract(() => provider());

describe("the fulfiller on the real provider, when the network goes", () => {
  it("tries again a failure of the network, and gives it up after the tries, as a failure that can pass", async () => {
    const { subject, breakNetwork } = provider();
    breakNetwork();
    const pauses: number[] = [];
    const fulfiller = createProviderFulfiller(subject, {
      tier: "accurate",
      maxRetries: 2,
      sleep: (ms) => {
        pauses.push(ms);
        return Promise.resolve();
      },
    });
    const error = await fulfiller
      .fulfill(sampleAiRequest(), new AbortController().signal)
      .catch((caught: unknown) => caught);
    expect(pauses).toHaveLength(2);
    expect(error).toMatchObject({ code: "INTERNAL", retryable: true });
  });
});

describe("what an answer cost", () => {
  it("says it from the tokens that the service counted, at the price of the tier, through the fulfiller", async () => {
    const { subject } = provider();
    const fulfiller = createProviderFulfiller(subject, { tier: "accurate" });
    const answer = await fulfiller.fulfill(sampleAiRequest(), new AbortController().signal);
    // 10 tokens in and 5 out at the price of the accurate tier.
    expect(answer).not.toBe("not_analyzed");
    expect(answer !== "not_analyzed" ? answer.usd : undefined).toBeCloseTo(
      costOf("accurate", 10, 5),
      12,
    );
    expect(costOf("accurate", 10, 5)).toBeGreaterThan(0);
  });
});
