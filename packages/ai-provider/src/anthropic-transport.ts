import Anthropic from "@anthropic-ai/sdk";
import { FlawDotError, type AbortSignalLike } from "@flawdot/core-model";
import type { ClaudeCall, ClaudeReply, ClaudeTransport } from "./claude.js";

export interface AnthropicTransportOptions {
  /** The key of the user. It goes to the SDK and nowhere else: no message, no log and no error has it. */
  apiKey: string;
  /** For a test: the `fetch` the SDK uses, so that no request leaves the machine. */
  fetch?: typeof fetch;
  /** For a test: the address of the service. */
  baseURL?: string;
}

/** How long one request may take. A tile has one picture and a short answer; two minutes is generous. */
const REQUEST_TIMEOUT_MS = 120_000;

/** Anthropic answers 529 when its servers are busy: it passes, as a limit does. */
const OVERLOADED = 529;

/**
 * What a failure of the SDK is for FlawDot. The text is written here, never taken from the service: it may repeat the
 * request, and a message that reaches a chat must not. The key is not in any of them.
 */
export function classifyFailure(error: unknown): FlawDotError {
  if (error instanceof FlawDotError) return error;
  if (error instanceof Anthropic.APIUserAbortError) {
    return new FlawDotError("CANCELLED", "The analysis was cancelled.", { retryable: false });
  }
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  ) {
    return new FlawDotError(
      "AI_AUTH",
      "Anthropic did not accept the API key. Check the key in Settings.",
      { retryable: false, cause: error },
    );
  }
  if (
    error instanceof Anthropic.RateLimitError ||
    (error instanceof Anthropic.APIError && error.status === OVERLOADED)
  ) {
    return new FlawDotError(
      "AI_RATE_LIMIT",
      "Anthropic is busy or the limit of requests was reached. FlawDot will try again.",
      { retryable: true, cause: error },
    );
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new FlawDotError(
      "INTERNAL",
      "FlawDot could not reach Anthropic. Check the connection.",
      {
        retryable: true,
        cause: error,
      },
    );
  }
  if (error instanceof Anthropic.InternalServerError) {
    return new FlawDotError("INTERNAL", "Anthropic had a problem and could not answer.", {
      retryable: true,
      cause: error,
    });
  }
  if (error instanceof Anthropic.APIError) {
    return new FlawDotError(
      "INTERNAL",
      `Anthropic refused the request (HTTP ${String(error.status)}).`,
      { retryable: false, cause: error },
    );
  }
  return new FlawDotError("INTERNAL", "The request to Anthropic failed in an unexpected way.", {
    retryable: false,
    cause: error,
  });
}

function paramsOf(call: ClaudeCall) {
  return {
    model: call.model,
    system: [
      { type: "text" as const, text: call.system, cache_control: { type: "ephemeral" as const } },
    ],
    messages: [
      {
        role: "user" as const,
        content: [
          {
            type: "image" as const,
            source: {
              type: "base64" as const,
              media_type: "image/png" as const,
              data: call.imageBase64,
            },
          },
          { type: "text" as const, text: call.userText },
        ],
      },
    ],
  };
}

/** The `AbortSignal` of the SDK from the one of FlawDot, which has only `aborted` and a listener. */
function nativeSignal(signal: AbortSignalLike): { signal: AbortSignal; stop: () => void } {
  const controller = new AbortController();
  if (signal.aborted) controller.abort();
  const onAbort = (): void => controller.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  return { signal: controller.signal, stop: () => signal.removeEventListener("abort", onAbort) };
}

/**
 * The transport that asks Anthropic through the official SDK. The SDK does not try again by itself (`maxRetries: 0`):
 * the fulfiller does, with its own pauses and its own count. This is the one file that imports the SDK.
 */
export function createAnthropicTransport(options: AnthropicTransportOptions): ClaudeTransport {
  const client = new Anthropic({
    apiKey: options.apiKey,
    maxRetries: 0,
    timeout: REQUEST_TIMEOUT_MS,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.baseURL === undefined ? {} : { baseURL: options.baseURL }),
  });

  return {
    async send(call, signal): Promise<ClaudeReply> {
      const { signal: native, stop } = nativeSignal(signal);
      try {
        const message = await client.messages.create(
          {
            ...paramsOf(call),
            max_tokens: call.maxTokens,
            output_config: {
              effort: "medium",
              format: { type: "json_schema", schema: { ...call.schema } },
            },
          },
          { signal: native },
        );
        return {
          stopReason: message.stop_reason,
          text: message.content
            .flatMap((block) => (block.type === "text" ? [block.text] : []))
            .join(""),
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
          },
        };
      } catch (error) {
        throw classifyFailure(error);
      } finally {
        stop();
      }
    },

    async countInputTokens(call, signal): Promise<number> {
      const { signal: native, stop } = nativeSignal(signal);
      try {
        const counted = await client.messages.countTokens(paramsOf(call), { signal: native });
        return counted.input_tokens;
      } catch (error) {
        throw classifyFailure(error);
      } finally {
        stop();
      }
    },
  };
}
