import { createMcpFulfiller } from "@flawdot/ai-provider";
import { shrinkPng } from "@flawdot/annotation";
import {
  createMcpServer,
  createRequestQueue,
  type Log,
  type McpServerHandle,
} from "@flawdot/mcp-server";
import { createNoAiFulfiller } from "@flawdot/kernel";
import type { CoreGraph } from "./compose-core.js";

export interface McpOptions {
  readonly version: string;
  readonly log: Log;
  /** For a test: how long `flawdot_next` waits. */
  readonly nextWaitMs?: number;
}

/**
 * The MCP server on the kernel of `core`. The AI part is done by Claude Code, with its subscription: the kernel puts
 * the questions in a queue, `flawdot_next` hands them out and `flawdot_record_findings` brings the answers back. This is
 * the one place that knows both ends of that queue, so the server and the fulfiller do not know each other.
 */
export function composeMcp(core: CoreGraph, options: McpOptions): McpServerHandle {
  const queue = createRequestQueue();
  return createMcpServer({
    flawdot: core.createKernel("mcp", {
      ai: (mode) =>
        mode.kind === "subscription" ? createMcpFulfiller(queue) : createNoAiFulfiller(),
    }),
    settings: core.settings,
    discoveryStore: core.discoveries,
    exporters: core.exporters,
    images: async (path) => ({
      data: (await shrinkPng(path)).data.toString("base64"),
      mimeType: "image/png",
    }),
    ai: { kind: "subscription" },
    inbox: queue,
    version: options.version,
    log: options.log,
    ...(options.nextWaitMs === undefined ? {} : { nextWaitMs: options.nextWaitMs }),
  });
}
