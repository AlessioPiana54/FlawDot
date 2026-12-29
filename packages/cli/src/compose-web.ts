import {
  createAnthropicTransport,
  createClaudeProvider,
  createProviderFulfiller,
  type ClaudeCall,
} from "@flawdot/ai-provider";
import { FlawDotError, type AiFulfiller, type AiMode, type SecretStore } from "@flawdot/core-model";
import { createNoAiFulfiller } from "@flawdot/kernel";
import { createSecretStore } from "@flawdot/storage";
import { createApi, createWebServer, newToken, type WebServer } from "@flawdot/web-server";
import type { CoreGraph } from "./compose-core.js";

export interface WebOptions {
  readonly version: string;
  /** Where FlawDot keeps its data: the key is in the keyring of the system, or in a file of this folder. */
  readonly home: string;
  /** The folder with the built interface. */
  readonly uiDir: string;
  readonly log: (line: string) => void;
  /** Where to start looking for a free port. Default 4317. */
  readonly port?: number;
  /** For a test: the token of the link and the place of the key, the test of a key and the check for the browser. */
  readonly token?: string;
  readonly secrets?: SecretStore;
  readonly probeKey?: (apiKey: string) => Promise<"valid" | "rejected">;
  readonly browserInstalled?: () => Promise<boolean>;
}

// One pixel: what the service is asked to count to know that a key works. It costs nothing (counting tokens is free).
const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PROBE: ClaudeCall = {
  model: "claude-haiku-5-5",
  maxTokens: 1,
  system: "Check.",
  imageBase64: PIXEL,
  userText: "Check.",
  schema: { type: "object" },
};

/** Asks Anthropic to count a few tokens: a key that is refused is `rejected`; any other failure (no network) is thrown. */
export async function probeWithAnthropic(
  apiKey: string,
  options: { fetch?: typeof fetch; baseURL?: string } = {},
): Promise<"valid" | "rejected"> {
  try {
    await createAnthropicTransport({ apiKey, ...options }).countInputTokens(
      PROBE,
      new AbortController().signal,
    );
    return "valid";
  } catch (error) {
    if (error instanceof FlawDotError && error.code === "AI_AUTH") return "rejected";
    throw error;
  }
}

/**
 * The web server on the kernel of `core`: the key of the user answers the AI (`byok`), read from the store every time it
 * is needed and never kept anywhere else; the files, the settings and the history are the ones of the core.
 */
export function composeWeb(core: CoreGraph, options: WebOptions): WebServer {
  let opened: Promise<{ store: SecretStore; backend: "keyring" | "file" | null }> | undefined;
  const opening = (): Promise<{ store: SecretStore; backend: "keyring" | "file" | null }> =>
    (opened ??=
      options.secrets === undefined
        ? createSecretStore({ home: options.home })
        : Promise.resolve({ store: options.secrets, backend: null }));
  const secrets = async (): Promise<SecretStore> => (await opening()).store;
  const probe = options.probeKey ?? probeWithAnthropic;

  // The fulfiller is made when the first request is asked, because the key is looked for then; a client is made again
  // only when the key changes.
  function keyed(mode: Extract<AiMode, { kind: "byok" }>): AiFulfiller {
    let current: { key: string; fulfiller: AiFulfiller } | undefined;
    return {
      mode: "byok",
      async fulfill(request, signal) {
        const key = await (await secrets()).getApiKey();
        if (key === null) {
          throw new FlawDotError("AI_AUTH", "There is no API key. Add one in Settings.", {
            retryable: false,
          });
        }
        if (current?.key !== key) {
          current = {
            key,
            fulfiller: createProviderFulfiller(
              createClaudeProvider({ transport: createAnthropicTransport({ apiKey: key }) }),
              { tier: mode.tier },
            ),
          };
        }
        return current.fulfiller.fulfill(request, signal);
      },
    };
  }

  const flawdot = core.createKernel("web", {
    ai: (mode) => (mode.kind === "byok" ? keyed(mode) : createNoAiFulfiller()),
  });

  return createWebServer({
    uiDir: options.uiDir,
    token: options.token ?? newToken(),
    ...(options.port === undefined ? {} : { port: options.port }),
    log: options.log,
    api: () =>
      createApi({
        flawdot,
        apiKey: {
          isSet: async () => (await (await secrets()).getApiKey()) !== null,
          async set(apiKey) {
            const verdict = await probe(apiKey);
            if (verdict === "valid") await (await secrets()).setApiKey(apiKey);
            return verdict;
          },
          clear: async () => (await secrets()).clearApiKey(),
        },
        artifacts: core.artifacts,
        exporters: core.exporters,
        system: {
          version: options.version,
          browserInstalled: options.browserInstalled ?? (async () => true),
          // A store that was given (a test) has no place to say: the page then says nothing of it.
          keyBackend: async () => (await opening()).backend ?? undefined,
        },
      }),
  });
}
