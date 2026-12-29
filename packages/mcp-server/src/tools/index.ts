import type { ToolDefinition, ToolDeps } from "../tool.js";
import { createAnalyzeTool } from "./analyze.js";
import { createCancelTool } from "./cancel.js";
import { createDiscoverTool } from "./discover.js";
import { createExportTool } from "./export.js";
import { createHistoryTool } from "./history.js";
import { createLoginTool } from "./login.js";
import { createNextTool } from "./next.js";
import { createSetFindingStateTool } from "./set-finding-state.js";
import { createRecordFindingsTool } from "./record-findings.js";

/**
 * The tools of the server, in the order they are listed. A new tool is a file and a line here. The tool that takes the
 * answers of Claude Code is there only when Claude Code is the one that answers the AI: without it no task is ever
 * handed out, and a tool that nothing can call would only confuse.
 */
export const createTools = (deps: ToolDeps): ToolDefinition[] => [
  createAnalyzeTool(deps),
  createNextTool(deps),
  ...(deps.ai.kind === "subscription" ? [createRecordFindingsTool(deps)] : []),
  createDiscoverTool(deps),
  createHistoryTool(deps),
  createSetFindingStateTool(deps),
  createCancelTool(deps),
  createLoginTool(deps),
  ...(deps.exporters === undefined ? [] : [createExportTool(deps)]),
];
