import { join } from "node:path";
import { FlawDotError } from "@flawdot/core-model";
import { readPrivateFile, writePrivateFileAtomic } from "./secrets/private-file.js";
import { platformRestrict, type Restrict } from "./secrets/restrict.js";

// Text files that only their owner can read, in one folder: what is written is written whole and in one step (a reader
// sees the old file or the new one, never half of one), and the folder and the file are private before anything is in
// them. This is what the saved login and the key of the keyring fallback already were, as a primitive for any other
// small file that must not be open to the other users of the machine.

export interface PrivateTextFiles {
  /** Replaces the file of `name`. */
  save(name: string, text: string): void;
  /** The file of `name`, or null when there is none. A file larger than `maxBytes` is refused without being read. */
  load(name: string, maxBytes: number): string | null;
}

export interface PrivateTextFilesOptions {
  /** The folder of the files. It is made, private, the first time a file is saved. */
  readonly root: string;
  /** For tests. */
  readonly restrict?: Restrict;
}

// A name is a file in the folder and nothing else: letters, digits, dot, dash, underscore and tilde, no separator, no
// colon, not hidden, not ending with a dot, not long. The names that a caller makes carry a prefix that no device of
// Windows has (`project-`), so `con` or `nul` cannot come out of a host.
const NAME = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,119}$/;

// What the system says holds a path or the text of the file, so it is not forwarded and not kept as the cause.
const failure = (message: string): FlawDotError => new FlawDotError("INTERNAL", message);

// Windows keeps these names for devices, with or without an extension: a file of that name cannot be made there.
const DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

function pathOf(root: string, name: string): string {
  if (!NAME.test(name) || name.endsWith(".") || DEVICE.test(name))
    throw failure("The name of a private file is not valid");
  return join(root, name);
}

export function createPrivateTextFiles(options: PrivateTextFilesOptions): PrivateTextFiles {
  const restrict = options.restrict ?? platformRestrict;
  return {
    save(name, text) {
      const path = pathOf(options.root, name);
      try {
        writePrivateFileAtomic(path, text, restrict);
      } catch {
        throw failure("A private file could not be written");
      }
    },

    load(name, maxBytes) {
      const path = pathOf(options.root, name);
      try {
        return readPrivateFile(path, maxBytes);
      } catch {
        throw failure("A private file could not be read");
      }
    },
  };
}
