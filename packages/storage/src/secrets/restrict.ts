import { execFileSync } from "node:child_process";
import { chmodSync } from "node:fs";
import { join, win32 } from "node:path";
import { secretError } from "./errors.js";

/**
 * Makes a file, or a folder, accessible to its owner only. A failure throws: no secret is ever written into a place that
 * is not private.
 */
export interface Restrict {
  file(path: string): void;
  /** A folder that files are made in afterwards: they inherit its access list, so they are private from their first byte. */
  folder(path: string): void;
}

type Exec = (
  file: string,
  args: readonly string[],
  options: { windowsHide: true; encoding: "utf8"; timeout: number },
) => string;

export interface RestrictEnvironment {
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  /** For tests: a stand-in for `execFileSync`. */
  readonly exec?: Exec;
}

const SID = /"(S-1-\d+(?:-\d+)+)"/;
// Starting `whoami` or `icacls` took 6-7 s when every core of the machine was busy (measured in a full `check:task`), and
// at 5 s the database or the key failed to open for a reason that was only the load. A tool that hangs still fails.
const EXEC_OPTIONS = { windowsHide: true, encoding: "utf8", timeout: 30_000 } as const;

/**
 * POSIX: mode 0600 for a file, 0700 for a folder. Windows has no modes, and a folder outside the profile (`FLAWDOT_HOME`
 * on another drive) can give read access to every user of the machine, so the inheritance is removed and the user is the
 * only one with access: `icacls` of the system folder (found through `SystemRoot`, never through the `PATH`), no shell,
 * the user given by SID (the one language-neutral thing `whoami` prints, and checked before it is used). A folder gets
 * the right for what is made in it too, `(OI)(CI)`.
 * Verified on Windows 11: the file is then `<user>:(F)` alone, and a rename over another file keeps that.
 */
/** SYSTEM and the Administrators group: an elevated process creates its files with both, and `/grant:r` leaves them. */
const OTHERS = ["*S-1-5-18", "*S-1-5-32-544"] as const;

export function createRestrict(options: RestrictEnvironment = {}): Restrict {
  const platform = options.platform ?? process.platform;
  if (platform !== "win32") {
    return {
      file: (path) => orNotPrivate(() => chmodSync(path, 0o600)),
      folder: (path) => orNotPrivate(() => chmodSync(path, 0o700)),
    };
  }
  const env = options.env ?? process.env;
  const exec: Exec = options.exec ?? ((file, args, opts) => execFileSync(file, [...args], opts));
  let sid: string | undefined;
  const grant = (path: string, rights: string): void =>
    orNotPrivate(() => {
      const root = env["SystemRoot"];
      if (root === undefined || !win32.isAbsolute(root)) {
        throw new Error("no system folder");
      }
      const system32 = join(root, "System32");
      if (sid === undefined) {
        const found = SID.exec(
          exec(join(system32, "whoami.exe"), ["/user", "/fo", "csv", "/nh"], EXEC_OPTIONS),
        );
        if (found?.[1] === undefined) {
          throw new Error("no SID");
        }
        sid = found[1];
      }
      exec(
        join(system32, "icacls.exe"),
        [path, "/inheritance:r", "/grant:r", `*${sid}:${rights}`, "/remove:g", ...OTHERS],
        EXEC_OPTIONS,
      );
    });
  return { file: (path) => grant(path, "(F)"), folder: (path) => grant(path, "(OI)(CI)(F)") };
}

function orNotPrivate(work: () => void): void {
  try {
    work();
  } catch {
    throw secretError("The key file could not be made private");
  }
}

export const platformRestrict: Restrict = createRestrict();
