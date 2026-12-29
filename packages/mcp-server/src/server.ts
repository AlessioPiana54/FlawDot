import { McpServer, type Transport } from "@modelcontextprotocol/server";
import type { McpServerDeps } from "./ports.js";
import { errorResult, logError, toToolError, type ToolResult } from "./result.js";
import type { ToolContext } from "./tool.js";
import { createConfirm } from "./confirm.js";
import { createDiscoveryMemory } from "./discoveries.js";
import { INSTRUCTIONS } from "./instructions.js";
import { createLoginRegistry } from "./logins.js";
import { createRunRegistry } from "./runs.js";
import { createTools } from "./tools/index.js";
import { waitUntilSettled } from "./wait.js";

const NEXT_WAIT_MS = 20_000;
/** The longest `stop` waits for the calls that were going to end. */
const STOP_WAIT_MS = 5_000;

// The SDK wants arrays it may change; ours are read-only.
const toSdk = (result: ToolResult) => ({ ...result, content: [...result.content] });

export interface McpServerHandle {
  /** Starts serving on `transport` (the cli gives stdio, a test gives one end of an in-memory pair). */
  start(transport: Transport): Promise<void>;
  /** Cancels the run that is going (what it captured stays saved), then closes the connection. */
  stop(): Promise<void>;
  /** Settles when the connection is closed, by the client or by `stop`. The cli ends the process on it. */
  readonly closed: Promise<void>;
}

export function createMcpServer(deps: McpServerDeps): McpServerHandle {
  const runs = createRunRegistry();
  const logins = createLoginRegistry();
  // Aborts when the server is stopped: every call that is going gets it, so a search or a wait ends and is waited for.
  const stopping = new AbortController();
  const inflight = new Set<Promise<unknown>>();
  const track = <T>(work: () => Promise<T>): Promise<T> => {
    const call = work();
    inflight.add(call);
    void call.finally(() => inflight.delete(call));
    return call;
  };
  const tools = createTools({
    flawdot: deps.flawdot,
    settings: deps.settings,
    images: deps.images,
    ai: deps.ai,
    inbox: deps.inbox,
    log: deps.log,
    ...(deps.exporters === undefined ? {} : { exporters: deps.exporters }),
    runs,
    discoveries: createDiscoveryMemory({
      ...(deps.discoveryStore === undefined ? {} : { store: deps.discoveryStore }),
      log: deps.log,
    }),
    logins,
    waitMs: deps.nextWaitMs ?? NEXT_WAIT_MS,
  });

  const server = new McpServer(
    { name: "flawdot", version: deps.version },
    { instructions: INSTRUCTIONS },
  );
  for (const tool of tools) {
    // The one place where an error becomes a result: a tool throws, and the client gets `isError` and never a crash.
    server.registerTool(tool.name, tool.config, (args, context) =>
      track(async () => {
        if (stopping.signal.aborted) {
          return toSdk(errorResult("FlawDot is closing: no new call is served."));
        }
        try {
          const signal = AbortSignal.any([context.mcpReq.signal, stopping.signal]);
          const token = context.mcpReq._meta?.progressToken;
          const progress: ToolContext["progress"] | undefined =
            token === undefined
              ? undefined
              : (update) => {
                  context.mcpReq
                    .notify({
                      method: "notifications/progress",
                      params: { progressToken: token, ...update },
                    })
                    .catch((error: unknown) => {
                      logError(error, deps.log); // a notification that is lost is not a failure of the call
                    });
                };
          const confirm = createConfirm({
            capabilities: server.server.getClientCapabilities(),
            elicit: (request) => context.mcpReq.elicitInput(request, { signal }),
            signal,
            log: deps.log,
          });
          return toSdk(
            await tool.run(args, {
              signal,
              ...(progress === undefined ? {} : { progress }),
              ...(confirm === undefined ? {} : { confirm }),
            }),
          );
        } catch (error) {
          return toSdk(toToolError(error, deps.log));
        }
      }),
    );
  }

  let markClosed: () => void = () => undefined;
  const closed = new Promise<void>((resolve) => {
    markClosed = resolve;
  });
  server.server.onclose = () => {
    markClosed();
  };

  return {
    start: (transport) => server.connect(transport),
    async stop() {
      // Every call that is going is ended and waited for before the connection closes, and before whoever built the
      // server closes what the calls use (the database): a search or a login window never outlives the server.
      stopping.abort();
      const ended = (async () => {
        await logins.shutdown();
        await runs.shutdown();
        await Promise.allSettled([...inflight]);
      })();
      // A call that does not end when it is told to must not keep the server from closing.
      await waitUntilSettled(ended, STOP_WAIT_MS, new AbortController().signal);
      await server.close();
    },
    closed,
  };
}
