import {
  settingsPatchSchema,
  settingsSchema,
  type FlawDotErrorCode,
  type Settings,
  type SettingsPatch,
} from "@flawdot/core-model";
import * as z from "zod";

/** What the server says of itself: the answer of `GET /api/status`. */
export const statusSchema = z.object({
  version: z.string(),
  hasKey: z.boolean(),
  node: z.string(),
  browserInstalled: z.boolean(),
});
export type Status = z.infer<typeof statusSchema>;

const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string(), retryable: z.boolean() }),
});

const OFFLINE = "FlawDot stopped. Run `npx flawdot` again.";

/**
 * A failure of the API, as the screens show it: the message is the one that the server wrote for the user, and `offline`
 * says that the server did not answer at all. Nothing of a stack or of the technical side is ever in it.
 */
export class ApiError extends Error {
  readonly code: FlawDotErrorCode | "OFFLINE" | "UNKNOWN";
  readonly retryable: boolean;
  readonly status: number;
  constructor(
    code: FlawDotErrorCode | "OFFLINE" | "UNKNOWN",
    message: string,
    options: { retryable?: boolean; status?: number } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.status = options.status ?? 0;
  }
}

export interface ApiClientOptions {
  /** For a test: the `fetch` to use. */
  fetch?: typeof fetch;
}

const CODES: readonly string[] = [
  "INVALID_INPUT",
  "UNREACHABLE",
  "TIMEOUT",
  "LOGIN_REQUIRED",
  "AI_AUTH",
  "AI_RATE_LIMIT",
  "AI_BAD_RESPONSE",
  "CANCELLED",
  "INTERNAL",
];

/**
 * The one place that knows the addresses, the schemas and the errors of the API: the screens call a method and never
 * `fetch`. Every answer is checked against its schema before it is used, so a server of another version is an error
 * with a message and not a screen that breaks.
 */
export function createApiClient(options: ApiClientOptions = {}) {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));

  async function call<S extends z.ZodType>(
    method: string,
    path: string,
    schema: S,
    init: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<z.output<S>> {
    let response: Response;
    try {
      response = await fetchImpl(path, {
        method,
        credentials: "same-origin",
        headers: init.body === undefined ? {} : { "content-type": "application/json" },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        ...(init.signal === undefined ? {} : { signal: init.signal }),
      });
    } catch (error) {
      if (init.signal?.aborted === true) throw error;
      throw new ApiError("OFFLINE", OFFLINE);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new ApiError("UNKNOWN", "FlawDot gave an answer that this page cannot read.", {
        status: response.status,
      });
    }
    if (!response.ok) {
      const failure = errorBodySchema.safeParse(body);
      if (failure.success) {
        const { code, message, retryable } = failure.data.error;
        throw new ApiError(CODES.includes(code) ? (code as FlawDotErrorCode) : "UNKNOWN", message, {
          retryable,
          status: response.status,
        });
      }
      throw new ApiError("UNKNOWN", "FlawDot could not do that.", { status: response.status });
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ApiError("UNKNOWN", "FlawDot gave an answer that this page does not know.", {
        status: response.status,
      });
    }
    return parsed.data;
  }

  return {
    status: (signal?: AbortSignal): Promise<Status> =>
      call("GET", "/api/status", statusSchema, signal === undefined ? {} : { signal }),
    settings: {
      get: (signal?: AbortSignal): Promise<Settings> =>
        call("GET", "/api/settings", settingsSchema, signal === undefined ? {} : { signal }),
      update: (patch: SettingsPatch): Promise<Settings> =>
        call("PATCH", "/api/settings", settingsSchema, {
          body: settingsPatchSchema.parse(patch),
        }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
