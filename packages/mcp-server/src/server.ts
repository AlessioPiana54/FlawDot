import { McpServer, type Transport } from "@modelcontextprotocol/server";
import type { McpServerDeps } from "./ports.js";
import { logError, toToolError, type ToolResult } from "./result.js";
import type { ToolContext } from "./tool.js";
import { INSTRUCTIONS } from "./instructions.js";
import { createRunRegistry } from "./runs.js";
import { createTools } from "./tools/index.js";

const NEXT_WAIT_MS = 20_000;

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
  const tools = createTools({
    flawdot: deps.flawdot,
    settings: deps.settings,
    images: deps.images,
    ai: deps.ai,
    inbox: deps.inbox,
    log: deps.log,
    runs,
    waitMs: deps.nextWaitMs ?? NEXT_WAIT_MS,
  });

  const server = new McpServer(
    { name: "flawdot", version: deps.version },
    { instructions: INSTRUCTIONS },
  );
  for (const tool of tools) {
    // The one place where an error becomes a result: a tool throws, and the client gets `isError` and never a crash.
    server.registerTool(tool.name, tool.config, async (args, context) => {
      try {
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
        return toSdk(
          await tool.run(args, {
            signal: context.mcpReq.signal,
            ...(progress === undefined ? {} : { progress }),
          }),
        );
      } catch (error) {
        return toSdk(toToolError(error, deps.log));
      }
    });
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
      await runs.shutdown();
      await server.close();
    },
    closed,
  };
}
