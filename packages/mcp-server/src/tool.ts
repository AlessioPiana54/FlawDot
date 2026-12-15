import type { ToolAnnotations } from "@modelcontextprotocol/server";
import type * as z from "zod";
import type { DiscoveryMemory } from "./discoveries.js";
import type { LoginRegistry } from "./logins.js";
import type { McpServerDeps } from "./ports.js";
import type { RunRegistry } from "./runs.js";
import type { ToolResult } from "./result.js";

/** What every tool gets: the server's dependencies, the registry of runs, and the time to wait. */
export interface ToolDeps extends Omit<McpServerDeps, "version" | "nextWaitMs"> {
  readonly runs: RunRegistry;
  /** What the last discovery of each site found: the pages that `flawdot_analyze` is asked to analyze come from here. */
  readonly discoveries: DiscoveryMemory;
  /** The login windows that are open: a login waits for a person, longer than a call does. */
  readonly logins: LoginRegistry;
  readonly waitMs: number;
}

/** What a call brings with it. `signal` aborts when the client cancels the call or closes the connection. */
export interface ToolContext {
  readonly signal: AbortSignal;
  /**
   * Tells the client how far a long call is. It is there only when the client asked for it (it sent a progress token),
   * so a tool does not know the token: it calls this when it is set, and does nothing when it is not. It does not wait
   * and never throws.
   */
  readonly progress?: (update: { progress: number; total: number; message: string }) => void;
  /**
   * Asks the user a yes or no through the client. It is there only when the client can ask (it said so when it
   * connected), so a tool does not know the protocol: it calls this when it is set. `true` is a yes, `false` a no or a
   * dismissed question, and `undefined` means that the question could not be asked (the client failed to show it): the
   * tool then falls back on what it does without one. It throws only when the call is cancelled.
   */
  readonly confirm?: (message: string) => Promise<boolean | undefined>;
}

export interface ToolSpec<Schema extends z.ZodObject> {
  readonly name: `flawdot_${string}`;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: Schema;
  readonly annotations: ToolAnnotations;
  execute(args: z.infer<Schema>, context: ToolContext): Promise<ToolResult>;
}

/** A tool with the type of its arguments taken out, so the server can keep a list of them. */
export interface ToolDefinition {
  readonly name: string;
  readonly config: {
    readonly title: string;
    readonly description: string;
    readonly inputSchema: z.ZodObject;
    readonly annotations: ToolAnnotations;
  };
  run(args: unknown, context: ToolContext): Promise<ToolResult>;
}

/**
 * The server checks the arguments against `inputSchema` before it calls the tool, and a call with arguments that do not
 * fit never gets here. So the cast below is the type that the check has already proved.
 */
export function defineTool<Schema extends z.ZodObject>(spec: ToolSpec<Schema>): ToolDefinition {
  return {
    name: spec.name,
    config: {
      title: spec.title,
      description: spec.description,
      inputSchema: spec.inputSchema,
      annotations: spec.annotations,
    },
    run: (args, context) => spec.execute(args as z.infer<Schema>, context),
  };
}
