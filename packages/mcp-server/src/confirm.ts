import { logError, type Log } from "./result.js";
import type { ToolContext } from "./tool.js";

/** The form that asks for a yes: one box to tick. A client draws it as it likes. */
export interface ElicitRequest {
  readonly mode: "form";
  readonly message: string;
  readonly requestedSchema: {
    readonly type: "object";
    readonly properties: {
      readonly confirm: { readonly type: "boolean"; readonly title: string };
    };
    readonly required: string[]; // mutable: the SDK types it so
  };
}

/** What the user did: `accept` carries what was typed, `decline` and `cancel` carry nothing. */
export interface ElicitResponse {
  readonly action: "accept" | "decline" | "cancel";
  readonly content?: Readonly<Record<string, unknown>> | undefined;
}

export interface ConfirmDeps {
  /** What the client said it can do when it connected. */
  readonly capabilities:
    { readonly elicitation?: Readonly<Record<string, unknown>> | undefined } | undefined;
  /** Sends the form to the client and waits for the user. The server gives the one of the SDK. */
  readonly elicit: (request: ElicitRequest) => Promise<ElicitResponse>;
  /** Aborts when the client cancels the call. */
  readonly signal: AbortSignal;
  readonly log: Log;
}

/**
 * The yes or no that a tool asks of the user, or `undefined` when the client cannot be asked: a tool does not know the
 * protocol. A client that says it can elicit and nothing more can show a form. One that can only open an address cannot.
 *
 * The answer is `true` for a ticked box and `false` for anything else the user does. A client that fails to show the
 * question is not a no: the answer is `undefined` and the tool does what it does without one. A call that was cancelled
 * is not hidden: the error goes on, as it does for every wait.
 */
export function createConfirm(deps: ConfirmDeps): ToolContext["confirm"] | undefined {
  const { elicitation } = deps.capabilities ?? {};
  if (elicitation === undefined) return undefined;
  if (elicitation["form"] === undefined && elicitation["url"] !== undefined) return undefined;

  return async (message) => {
    try {
      const response = await deps.elicit({
        mode: "form",
        message,
        requestedSchema: {
          type: "object",
          properties: { confirm: { type: "boolean", title: "Start the analysis" } },
          required: ["confirm"],
        },
      });
      return response.action === "accept" && response.content?.["confirm"] === true;
    } catch (error) {
      if (deps.signal.aborted) throw error;
      logError(error, deps.log);
      return undefined;
    }
  };
}
