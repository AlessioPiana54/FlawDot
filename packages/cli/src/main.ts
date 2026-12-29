import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { CoreGraph } from "./compose-core.js";
import { checkNode, resolveHome } from "./env.js";
import { CHROMIUM_MISSING, chromiumInstalled } from "./env-checks.js";
import type { Io } from "./io.js";

const USAGE = [
  "Usage:",
  "  flawdot             Open the web app in your browser (the server listens on 127.0.0.1 only)",
  "  flawdot mcp         Serve Claude Code over MCP, on stdin and stdout",
  "  flawdot --no-open   Start the web app and only print its address",
  "  flawdot --port <n>  Look for a free port from n (default 4317)",
  "  flawdot --version   Print the version",
  "  flawdot --help      Print this help",
  "",
].join("\n");

/**
 * The command line. Gives the exit code and never calls `process.exit`: whoever runs it decides. Everything heavy (the
 * browser, the image library, the MCP SDK) is loaded only when a command needs it, so `--help` is quick and a Node that is
 * too old gets its message before anything is loaded that it could not run.
 */
/** What a test replaces: the pieces of the machine that the web command uses. */
export interface MainDeps {
  readonly composeCore?: (home: string) => CoreGraph | Promise<CoreGraph>;
  /** The folder with the built interface. Default: `ui` next to this program, or `FLAWDOT_UI_DIR`. */
  readonly uiDir?: string;
  readonly chromiumInstalled?: () => Promise<boolean>;
}

const PORT_PATTERN = /^[1-9]\d{0,4}$/;

export async function main(
  argv: readonly string[],
  io: Io,
  version: string,
  deps: MainDeps = {},
): Promise<number> {
  const tooOld = checkNode(io.nodeVersion);
  if (tooOld !== null) {
    io.err(`${tooOld}\n`);
    return 1;
  }

  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (error) {
    io.err(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 1;
  }
  const { values, positionals } = parsed;

  if (values.version) {
    io.stdout.write(`${version}\n`);
    return 0;
  }
  if (values.help) {
    io.stdout.write(USAGE);
    return 0;
  }

  const [command, ...rest] = positionals;
  if (command === undefined) {
    const port = values.port === undefined ? undefined : Number(values.port);
    if (values.port !== undefined && (!PORT_PATTERN.test(values.port) || (port ?? 0) > 65535)) {
      io.err(`The port must be a number from 1 to 65535.\n\n${USAGE}`);
      return 1;
    }
    const uiDir =
      deps.uiDir ?? io.env["FLAWDOT_UI_DIR"] ?? fileURLToPath(new URL("./ui/", import.meta.url));
    if (!existsSync(join(uiDir, "index.html"))) {
      io.err(
        `The web app is not available yet: this installation has no interface files. Use \`flawdot mcp\`.\n\n${USAGE}`,
      );
      return 1;
    }
    const installed = await (deps.chromiumInstalled ?? chromiumInstalled)();
    if (!installed) {
      io.err(`${CHROMIUM_MISSING}\n`);
      return 1;
    }
    const home = resolveHome(io.env, io.homedir());
    const core =
      deps.composeCore === undefined
        ? (await import("./compose-core.js")).composeCore({ home })
        : await deps.composeCore(home);
    const { runWeb } = await import("./run-web.js");
    return runWeb({
      core,
      version,
      io,
      home,
      uiDir,
      open: values.open !== false,
      openUrl: (url) => {
        io.openUrl(url);
      },
      browserInstalled: deps.chromiumInstalled ?? chromiumInstalled,
      ...(port === undefined ? {} : { port }),
    });
  }
  if (command !== "mcp" || rest.length > 0) {
    io.err(`Unknown command: ${[command, ...rest].join(" ")}\n\n${USAGE}`);
    return 1;
  }

  const { composeCore } = await import("./compose-core.js");
  const { runMcp } = await import("./run-mcp.js");
  return runMcp({
    core: composeCore({ home: resolveHome(io.env, io.homedir()) }),
    version,
    io,
  });
}

function parse(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
      port: { type: "string" },
      open: { type: "boolean" },
    },
    allowNegative: true,
  });
}
