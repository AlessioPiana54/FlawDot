// A helper process of `secrets.race.e2e.ts`: one start of FlawDot over a home folder and a keyring that every process sees.
// usage: node secret-store.child.mjs <home> <keyring file> <write delay ms> [key to set]
// The keyring is a file (the real one is one per user, and a test must not touch it): a write waits `write delay` first, so
// that processes that start together are inside their writes at the same moment. The process says "ready", waits for the
// file `<home>/go` (so that all of them start the race together), starts, sets the key if it was given one, and says what
// its store gives back, as JSON.
// The source imports its own files as "./x.js" and the file is "./x.ts": Node strips the types by itself, and this hook
// only maps the names (as `test/key-vault.child.mjs`).
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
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

const [home, keyringFile, delay, keyToSet] = process.argv.slice(2);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Windows refuses a rename over a file that another process is reading at that moment: the fake keyring tries again (the
// real one has no such file).
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const again = (work) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return work();
    } catch (error) {
      if (attempt === 50) {
        throw error;
      }
      pause(10);
    }
  }
};
const read = () =>
  again(() =>
    existsSync(keyringFile) ? JSON.parse(readFileSync(keyringFile, "utf8")).value : null,
  );
// A write is a rename, so a reader never sees half a file.
const write = (value) => {
  const temporary = `${keyringFile}.${String(process.pid)}.tmp`;
  writeFileSync(temporary, JSON.stringify({ value }));
  again(() => renameSync(temporary, keyringFile));
};

class FileEntry {
  getPassword() {
    return Promise.resolve(read());
  }
  async setPassword(password) {
    await wait(Number(delay));
    write(password);
  }
  deletePassword() {
    const had = read() !== null;
    write(null);
    return Promise.resolve(had);
  }
}

const { createSecretStore } = await import("../src/secrets/create.ts");

process.stdout.write("ready\n");
while (!existsSync(join(home, "go"))) {
  await wait(5);
}
const { store, backend } = await createSecretStore(
  { home },
  {
    loadKeyring: () => Promise.resolve({ AsyncEntry: FileEntry }),
    restrict: { file: () => undefined, folder: () => undefined },
    lockTimeoutMs: 20_000,
  },
);
if (keyToSet !== undefined) {
  await store.setApiKey(keyToSet);
}
process.stdout.write(`${JSON.stringify({ backend, key: await store.getApiKey() })}\n`);
