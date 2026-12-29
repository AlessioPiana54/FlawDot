import { spawn } from "node:child_process";
import { homedir } from "node:os";
import type { Readable, Writable } from "node:stream";

/**
 * What the command line needs of the process it runs in. `systemIo()` is the one place that reads `process`, so a test
 * gives pipes and a fake environment and runs `main` inside the test process.
 */
export interface Io {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly nodeVersion: string;
  homedir(): string;
  /** The channel of the protocol in `flawdot mcp`: Claude Code writes to stdin and reads stdout. */
  readonly stdin: Readable;
  readonly stdout: Writable;
  /** A line for the user (the log, and the errors). It goes to stderr: stdout is for the protocol. */
  err(text: string): void;
  /** Calls `callback` at the first Ctrl+C or termination signal. Gives back what stops listening. */
  onSignal(callback: () => void): () => void;
  /** Opens an address in the browser of the system. A failure is not an error: the address is also in the terminal. */
  openUrl(url: string): void;
}

/**
 * The command that each system has for an address, run without a shell so that the address is one argument and nothing in
 * it is read as a command. The program is the one of the system folder where there is a fixed one, so a file of the same
 * name in the working folder is not run in its place.
 */
export function openCommand(
  platform: string,
  url: string,
  env: Readonly<Record<string, string | undefined>> = {},
): [string, string[]] {
  if (platform === "win32") {
    const root = env["SystemRoot"] ?? "C:\\Windows";
    return [`${root}\\System32\\rundll32.exe`, ["url.dll,FileProtocolHandler", url]];
  }
  if (platform === "darwin") return ["/usr/bin/open", [url]];
  return ["xdg-open", [url]];
}

export function systemIo(start: typeof spawn = spawn): Io {
  return {
    env: process.env,
    nodeVersion: process.versions.node,
    homedir,
    stdin: process.stdin,
    stdout: process.stdout,
    err: (text) => {
      process.stderr.write(text);
    },
    openUrl(url) {
      try {
        const [command, args] = openCommand(process.platform, url, process.env);
        const child = start(command, args, { stdio: "ignore", detached: true, shell: false });
        child.on("error", () => undefined);
        child.unref();
      } catch {
        // The address is in the terminal.
      }
    },
    onSignal(callback) {
      process.once("SIGINT", callback);
      process.once("SIGTERM", callback);
      return () => {
        process.off("SIGINT", callback);
        process.off("SIGTERM", callback);
      };
    },
  };
}
