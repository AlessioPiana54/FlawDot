import { runSecretStoreContract } from "@flawdot/test-support";
import {
  createSecretStore,
  type SecretBackend,
  type SecretStoreInternals,
} from "../src/secrets/create.js";
import { createFileSecretStore } from "../src/secrets/file.js";
import { createKeyringSecretStore } from "../src/secrets/keyring.js";
import {
  fakeKeyring,
  keyringModule,
  makeFolder,
  noRestrict,
  removeFolder,
} from "./secrets.support.js";

// The same suite as the store in memory, on each of the others. Each call makes a store of its own (a folder, a fake
// keyring), so two instances share nothing, as the contract asks.

runSecretStoreContract(() => {
  const folder = makeFolder();
  return {
    subject: createFileSecretStore(`${folder}/secret`, noRestrict),
    dispose: () => removeFolder(folder),
  };
});

runSecretStoreContract(() => ({ subject: createKeyringSecretStore(fakeKeyring()) }));

// What `createSecretStore` gives for each backend is a store too.
function viaFactory(internals: () => SecretStoreInternals, expected: SecretBackend): void {
  runSecretStoreContract(async () => {
    const folder = makeFolder();
    const { store, backend } = await createSecretStore(
      { home: folder },
      { restrict: noRestrict, ...internals() },
    );
    if (backend !== expected) {
      throw new Error(`the ${expected} must be chosen`);
    }
    return { subject: store, dispose: () => removeFolder(folder) };
  });
}

viaFactory(() => ({ loadKeyring: keyringModule(fakeKeyring()) }), "keyring");
viaFactory(
  () => ({ loadKeyring: () => Promise.reject(new Error("no binary for this system")) }),
  "file",
);
