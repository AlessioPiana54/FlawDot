import * as z from "zod";
import { httpUrlSchema, originOf, parseOrThrow } from "@flawdot/core-model";
import { ADDRESS_MAX, plain } from "../format.js";
import { textResult } from "../result.js";
import { defineTool, type ToolDeps } from "../tool.js";
import { waitUntilSettled } from "../wait.js";

export function createLoginTool(deps: ToolDeps) {
  return defineTool({
    name: "flawdot_login",
    title: "Log in to a site",
    description:
      "Opens a browser window on a site so that the user can log in by hand, and waits for the user to close the " +
      "window. FlawDot keeps the session (cookies and local storage) on this computer and never sees or keeps a " +
      "password. The analyses and the searches of the same site that follow use it, so pages behind a login can be " +
      "captured. It waits about 20 seconds at a time: if the window is still open it says so, and the same call with " +
      "the same url waits again for the same window (it never opens a second one). It does not fill in a form and " +
      "does not type anything itself.",
    inputSchema: z.strictObject({
      url: z
        .string()
        .min(1)
        .max(2048)
        .describe(
          "http or https address of the site, or of its login page, for example https://shop.example/login",
        ),
    }),
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    async execute(args, context) {
      // The window of a site is one. Only the origin is said back: a path or a query of the address may hold a token.
      const origin = originOf(parseOrThrow(httpUrlSchema, args.url, { what: "site address" }));
      const site = plain(origin, ADDRESS_MAX);
      const login = deps.logins.open(origin, (signal) => deps.flawdot.login(args.url, signal));

      const outcome = await waitUntilSettled(login.done, deps.waitMs, context.signal);
      if (outcome === "aborted") {
        return textResult(
          `The wait was cancelled. The login window for ${site} stays open: call flawdot_login again with the same url to wait for it.`,
        );
      }
      if (outcome === "timeout") {
        return textResult(
          `Still waiting for the user to log in at ${site}: the window is open. Ask the user to log in and close the window, then call flawdot_login again with the same url.`,
        );
      }

      // Its end is told here, once: whether it saved, or failed (the error goes out through the one translator).
      deps.logins.release(origin, login);
      const { saved, projectId } = await login.done;
      if (!saved) {
        return textResult(
          `The window was closed and nothing was saved: no login was made for ${site}. Call flawdot_login again to try again.`,
        );
      }
      return textResult(
        `Login saved for ${site} (project ${plain(projectId, ADDRESS_MAX)}). flawdot_analyze and flawdot_discover use it for this site.`,
      );
    },
  });
}
