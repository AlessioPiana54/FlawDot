import { FlawDotError } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { createAnthropicTransport, type ClaudeCall } from "../src/index.js";

// N1: the SDK is given a `fetch` of the test, so nothing leaves the machine, and the address is one that cannot exist.
const KEY = "a-key-that-only-this-test-knows";
const BASE = "http://fake.invalid";
const signal = new AbortController().signal;

const CALL: ClaudeCall = {
  model: "claude-sonnet-5-5",
  maxTokens: 16_000,
  system: "You review a page.",
  imageBase64: "AAAA",
  userText: "elements",
  schema: { type: "object", properties: { findings: { type: "array" } } },
};

const MESSAGE = {
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [
    { type: "thinking", thinking: "", signature: "s" },
    { type: "text", text: '{"findings":' },
    { type: "text", text: "[]}" },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 5 },
};

interface Seen {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function service(reply: () => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({
      url: typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
      headers: new Headers(init?.headers),
      body: JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<
        string,
        unknown
      >,
    });
    return reply();
  }) as typeof fetch;
  const transport = createAnthropicTransport({ apiKey: KEY, fetch: fetchImpl, baseURL: BASE });
  return { transport, seen };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const apiError = (type: string) => ({ type: "error", error: { type, message: `a ${type}` } });

describe("the anthropic transport: the request", () => {
  it("sends the model, the cached instructions, the picture, the data and the schema, with the key in the header", async () => {
    const { transport, seen } = service(() => json(200, MESSAGE));
    const reply = await transport.send(CALL, signal);

    expect(reply).toEqual({
      stopReason: "end_turn",
      text: '{"findings":[]}',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const [request] = seen;
    expect(request?.url).toBe(`${BASE}/v1/messages`);
    expect(request?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    const body = request?.body as Record<string, unknown>;
    expect(body["model"]).toBe("claude-sonnet-5-5");
    expect(body["max_tokens"]).toBe(16_000);
    expect(body["system"]).toEqual([
      { type: "text", text: "You review a page.", cache_control: { type: "ephemeral" } },
    ]);
    expect(body["output_config"]).toEqual({
      effort: "medium",
      format: { type: "json_schema", schema: CALL.schema },
    });
    expect(body["messages"]).toEqual([
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } },
          { type: "text", text: "elements" },
        ],
      },
    ]);
    // What the request must not have: forced tool use, a prefill, sampling, a thinking budget.
    for (const name of ["tool_choice", "temperature", "top_p", "top_k", "thinking", "tools"]) {
      expect(body, name).not.toHaveProperty(name);
    }
  });

  it("does not let the SDK try again: the fulfiller owns the retries", async () => {
    const { transport, seen } = service(() => json(500, apiError("api_error")));
    await expect(transport.send(CALL, signal)).rejects.toBeInstanceOf(FlawDotError);
    expect(seen).toHaveLength(1);
  });

  it("counts the tokens of the same input, without a limit on the output", async () => {
    const { transport, seen } = service(() => json(200, { input_tokens: 1234 }));
    expect(await transport.countInputTokens(CALL, signal)).toBe(1234);
    expect(seen[0]?.url).toBe(`${BASE}/v1/messages/count_tokens`);
    expect(seen[0]?.body["model"]).toBe("claude-sonnet-5-5");
    expect(seen[0]?.body).not.toHaveProperty("max_tokens");
  });

  it("gives the stop reason as it is, so that a refusal is seen", async () => {
    const { transport } = service(() =>
      json(200, { ...MESSAGE, content: [], stop_reason: "refusal" }),
    );
    expect(await transport.send(CALL, signal)).toEqual({
      stopReason: "refusal",
      text: "",
      usage: { inputTokens: 10, outputTokens: 5 },
    });
  });
});

describe("the anthropic transport: the failures", () => {
  const failing = async (reply: () => Response | Promise<Response>) =>
    service(reply)
      .transport.send(CALL, signal)
      .catch((error: unknown) => error as FlawDotError);

  it.each([
    [401, "authentication_error"],
    [403, "permission_error"],
  ])("a key that is refused (%i) is AI_AUTH and is not tried again", async (status, type) => {
    const error = await failing(() => json(status, apiError(type)));
    expect(error).toMatchObject({ code: "AI_AUTH", retryable: false });
  });

  it("a limit of requests (429) can pass", async () => {
    const error = await failing(() =>
      json(429, apiError("rate_limit_error"), { "retry-after": "1" }),
    );
    expect(error).toMatchObject({ code: "AI_RATE_LIMIT", retryable: true });
  });

  it("a server that is overloaded (529) can pass, as a limit does", async () => {
    const error = await failing(() => json(529, apiError("overloaded_error")));
    expect(error).toMatchObject({ code: "AI_RATE_LIMIT", retryable: true });
  });

  it.each([500, 502, 503])("a server error (%i) can pass", async (status) => {
    const error = await failing(() => json(status, apiError("api_error")));
    expect(error).toMatchObject({ code: "INTERNAL", retryable: true });
  });

  it("a connection that fails can pass", async () => {
    const error = await failing(() => Promise.reject(new TypeError("fetch failed")));
    expect(error).toMatchObject({ code: "INTERNAL", retryable: true });
    expect((error as Error).message).toContain("could not reach Anthropic");
  });

  it("a request that is refused as wrong (400) does not pass, and says the status", async () => {
    const error = await failing(() => json(400, apiError("invalid_request_error")));
    expect(error).toMatchObject({ code: "INTERNAL", retryable: false });
    expect((error as Error).message).toContain("HTTP 400");
  });

  it("a cancel is CANCELLED, whether the signal was aborted before or during the request", async () => {
    const before = new AbortController();
    before.abort();
    const early = await service(() => json(200, MESSAGE))
      .transport.send(CALL, before.signal)
      .catch((error: unknown) => error);
    expect(early).toMatchObject({ code: "CANCELLED" });

    const during = new AbortController();
    const slow = service(
      () =>
        new Promise<Response>((_resolve, reject) => {
          during.signal.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    );
    const pending = slow.transport.send(CALL, during.signal).catch((error: unknown) => error);
    during.abort();
    expect(await pending).toMatchObject({ code: "CANCELLED" });
  });

  it.each([
    ["a refused key", () => json(401, apiError("authentication_error"))],
    ["a server error", () => json(500, apiError("api_error"))],
    ["a wrong request", () => json(400, apiError("invalid_request_error"))],
    ["a connection that fails", () => Promise.reject(new TypeError(`fetch failed ${KEY}`))],
  ])("the key is not in the message, the data or the cause of %s", async (_name, reply) => {
    const error = (await failing(reply)) as FlawDotError;
    expect(error.message).not.toContain(KEY);
    expect(JSON.stringify(error.toShape())).not.toContain(KEY);
  });

  it("gives a message that does not repeat what the service said", async () => {
    const error = await failing(() =>
      json(400, {
        type: "error",
        error: { type: "invalid_request_error", message: "SECRET-IN-THE-BODY" },
      }),
    );
    expect((error as Error).message).not.toContain("SECRET-IN-THE-BODY");
  });
});
