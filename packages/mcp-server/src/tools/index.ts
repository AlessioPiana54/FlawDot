import type { ToolDefinition, ToolDeps } from "../tool.js";
import { createAnalyzeTool } from "./analyze.js";
import { createNextTool } from "./next.js";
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
];
