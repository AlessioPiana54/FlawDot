import { createHash } from "node:crypto";
import { AI_RESPONSE_JSON_SCHEMA } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { GENERATED_PACKS } from "../src/pack.generated.js";

// The version of a pack goes into the key of every saved answer (a fixture), so a text that changes under the same
// version breaks them without a word. This table is the version that went out and what it was made of. A test cannot
// tell a typo from a change of meaning, so it only asks that a change is a decision: raise `version` in the pack
// (or say in the commit why not) and then write the new hashes here.
//
// Version 2 (2026-12-03, checkpoint M2): the answer has an optional `applicable` (the check does not apply to the page),
// and only the conversion pack tells the AI when to use it. The schema is shared, so all three packs moved to 2.
const RELEASED: Record<string, { version: string; sourceSha256: string; schemaSha256: string }> = {
  conversion: {
    version: "2",
    sourceSha256: "268735f59e21958faea1af61b564e844cc97d8725e7371c45fc65e4903f1a693",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ui-visual": {
    version: "2",
    sourceSha256: "9d1682d84dc4b88e42e1bcee04d4bcc461bc4275e32b38c71401e320c5600aa4",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ux-usability": {
    version: "2",
    sourceSha256: "c9bf4cd3f26febf2e6703b87e58839a0078c444f16cf613641b5e54866fc3caa",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
};

const schemaSha256 = createHash("sha256")
  .update(JSON.stringify(AI_RESPONSE_JSON_SCHEMA))
  .digest("hex");
const HOW =
  "Raise `version` in the pack if the meaning changed, then update RELEASED in this test.";

describe("the packs that went out", () => {
  it("are all in the table, and the table has no pack that is gone", () => {
    expect(Object.keys(RELEASED).sort()).toEqual(
      GENERATED_PACKS.map((entry) => entry.pack.id).sort(),
    );
  });

  it.each(GENERATED_PACKS)(
    "did not change their text or the schema of the answer under the same version: $pack.id",
    (entry) => {
      const released = RELEASED[entry.pack.id];

      if (released?.version === entry.pack.version) {
        expect(
          entry.sourceSha256,
          `The text of ${entry.pack.id} changed with version ${entry.pack.version}. ${HOW}`,
        ).toBe(released.sourceSha256);
        expect(
          schemaSha256,
          `The schema of the answer changed with version ${entry.pack.version}. ${HOW}`,
        ).toBe(released.schemaSha256);
      } else {
        expect(
          Number(entry.pack.version),
          `${entry.pack.id}: a new version must be higher. ${HOW}`,
        ).toBeGreaterThan(Number(released?.version ?? 0));
      }
    },
  );
});
