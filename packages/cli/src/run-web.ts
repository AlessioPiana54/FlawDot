import { rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createPrivateTextFiles } from "@flawdot/storage";
import { composeWeb } from "./compose-web.js";
import type { CoreGraph } from "./compose-core.js";
import type { Io } from "./io.js";

/** How long the file that opens the browser is kept: the browser reads it in a moment. */
const LAUNCH_FILE_MS = 20_000;
const LAUNCH_NAME = "open-flawdot.html";

/** The file is not there, or cannot be removed: either way the stop goes on. */
const removeQuietly = (path: string): void => {
  try {
    rmSync(path, { force: true });
  } catch {
    // A file that is left is a file that only the user can read, and it is removed at the next start.
  }
};

/** A page that sends the browser to the address with the token, and says where to go if it does not. */
const launchPage = (url: string): string =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${url}"><title>FlawDot</title><a href="${url}">Open FlawDot</a>\n`;

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * `flawdot`: starts the local server, says the address (with the token: it is the way in), opens it in the browser and
 * waits for Ctrl+C. Then it stops in order: the server first, the browser and the database after it. Gives the exit code:
 * 0, or 1 if it could not start or could not close cleanly. Everything it says goes to the terminal; nothing of it is
 * ever in the files that the server serves.
 */
export async function runWeb(deps: {
  readonly core: CoreGraph;
  readonly version: string;
  readonly io: Io;
  readonly home: string;
  readonly uiDir: string;
  readonly port?: number;
  readonly open: boolean;
  readonly openUrl: (url: string) => void;
  readonly browserInstalled: () => Promise<boolean>;
}): Promise<number> {
  const { core, io } = deps;
  const log = (line: string): void => {
    io.err(`${line}\n`);
  };
  const server = composeWeb(core, {
    version: deps.version,
    home: deps.home,
    uiDir: deps.uiDir,
    log,
    browserInstalled: deps.browserInstalled,
    ...(deps.port === undefined ? {} : { port: deps.port }),
  });

  let stopListening = (): void => undefined;
  const signalled = new Promise<void>((resolve) => {
    stopListening = io.onSignal(resolve);
  });

  let code = 0;
  const launchFolder = join(deps.home, "launch");
  const launchFile = join(launchFolder, LAUNCH_NAME);
  let launchTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    const started = await server.start();
    // The second secret goes in the fragment: a browser never sends it to any server.
    const url = `${started.url}#p=${started.pageSecret}`;
    io.stdout.write(
      `FlawDot is running. Open this address in your browser:\n${url}\nPress Ctrl+C to stop.\n`,
    );
    if (deps.open) {
      // The browser is not given the address with the token: the arguments of a process can be read by the others of
      // this computer. It is given a file that only the user can read, which sends it there, and the file is removed.
      try {
        createPrivateTextFiles({ root: launchFolder }).save(LAUNCH_NAME, launchPage(url));
        deps.openUrl(pathToFileURL(launchFile).href);
        launchTimer = setTimeout(() => {
          removeQuietly(launchFile);
        }, LAUNCH_FILE_MS);
        launchTimer.unref();
      } catch (error) {
        log(
          `FlawDot could not open the browser: ${describe(error)}. Open the address above by hand.`,
        );
      }
    }
    await signalled;
  } catch (error) {
    log(`FlawDot could not start its server: ${describe(error)}`);
    code = 1;
  } finally {
    stopListening();
    if (launchTimer !== undefined) clearTimeout(launchTimer);
    removeQuietly(launchFile);
    for (const [what, close] of [
      ["the server", () => server.stop()],
      ["the browser and the database", () => core.close()],
    ] as const) {
      try {
        await close();
      } catch (error) {
        log(`FlawDot could not close ${what}: ${describe(error)}`);
        code = 1;
      }
    }
  }
  return code;
}
