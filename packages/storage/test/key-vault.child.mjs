// A helper process of the tests (see `secrets.key-vault.processes.test.ts`): it asks for the key of a home folder, with no
// keyring, and says the key on stdout. usage: node key-vault.child.mjs <home>
// The file of the key is made slowly (`restrict.file` waits), so that the time between "there is no key" and "the key is
// there" is long: without the lock, processes that start together would all find no key and each would make its own.
// The source imports its own files as "./x.js" and the file is "./x.ts": Node strips the types by itself, and this hook
// only maps the names.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, next) {
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.endsWith(".ts")
    ) {
      const ts = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(fileURLToPath(ts))) {
        return next(ts.href, context);
      }
    }
    return next(specifier, context);
  },
});

const { createKeyVault } = await import("../src/secrets/key-vault.ts");
const home = process.argv[2];
const vault = createKeyVault(
  { home },
  {
    loadKeyring: () => Promise.reject(new Error("no keyring here")),
    restrict: {
      file: () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200),
      folder: () => undefined,
    },
    lockTimeoutMs: 20_000,
  },
);
const key = await vault.getOrCreate();
process.stdout.write(`${Buffer.from(key).toString("base64")}\n`);
