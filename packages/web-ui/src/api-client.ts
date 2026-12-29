import {
  pageTargetSchema,
  settingsPatchSchema,
  settingsSchema,
  type AiMode,
  type FlawDotErrorCode,
  type ReportLanguage,
  type Settings,
  type ViewportName,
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

/** What discovery found: the pages, the notes to tell the user, and the options to choose from (with their time and cost). */
export const discoverySchema = z.object({
  origin: z.string(),
  totalFound: z.number(),
  notes: z
    .array(z.object({ code: z.string(), message: z.string(), count: z.number().optional() }))
    .default([]),
  groups: z.array(
    z.object({
      templateKey: z.string(),
      size: z.number(),
      representative: z.string(),
      samples: z.array(z.string()),
    }),
  ),
  options: z.array(
    z.object({
      id: z.enum(["recommended", "all", "single"]),
      isRecommended: z.boolean(),
      pages: z.array(pageTargetSchema),
      captures: z.number(),
      minutes: z.number(),
      costUsd: z.number().nullable(),
    }),
  ),
});
export type Discovery = z.infer<typeof discoverySchema>;

export interface DiscoveryRequest {
  url: string;
  coverage: "page" | "site";
  viewports: ViewportName[];
  ai: AiMode;
  limit?: number;
  respectRobots?: boolean;
}

/** What a run is made of, as the server takes it. */
export interface RunPlan {
  projectOrigin: string;
  pages: Discovery["options"][number]["pages"];
  viewports: ViewportName[];
  language: ReportLanguage;
  ai: AiMode;
}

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
    key: {
      /** Tests the key with the service and keeps it when it is accepted. The key is never sent back. */
      set: (apiKey: string): Promise<"valid" | "rejected"> =>
        call("PUT", "/api/key", z.object({ status: z.enum(["valid", "rejected"]) }), {
          body: { apiKey },
        }).then((answer) => answer.status),
      clear: (): Promise<void> =>
        call("DELETE", "/api/key", z.object({ cleared: z.boolean() })).then(() => undefined),
    },
    discover: (request: DiscoveryRequest, signal?: AbortSignal): Promise<Discovery> =>
      call("POST", "/api/discovery", discoverySchema, {
        body: request,
        ...(signal === undefined ? {} : { signal }),
      }),
    startRun: (plan: RunPlan): Promise<{ runId: string }> =>
      call("POST", "/api/runs", z.object({ runId: z.string() }), { body: plan }),
    cancel: (runId: string): Promise<string> =>
      call(
        "POST",
        `/api/runs/${encodeURIComponent(runId)}/cancel`,
        z.object({ outcome: z.string() }),
        {},
      ).then((answer) => answer.outcome),
    retry: (runId: string, url: string, viewport: ViewportName): Promise<{ runId: string }> =>
      call(
        "POST",
        `/api/runs/${encodeURIComponent(runId)}/retries`,
        z.object({ runId: z.string() }),
        {
          body: { url, viewport },
        },
      ),
    login: (url: string, signal?: AbortSignal): Promise<{ saved: boolean; projectId: string }> =>
      call("POST", "/api/login-sessions", z.object({ saved: z.boolean(), projectId: z.string() }), {
        body: { url },
        ...(signal === undefined ? {} : { signal }),
      }),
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
