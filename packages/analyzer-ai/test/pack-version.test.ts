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
//
// Version 4 (2026-12-29, Task 35), ui-visual and ux-usability, and version 3 for conversion: the three packs were rewritten shorter
// (the instructions that go with every tile went from about 1,000 words to about 700; the same sections, the same rule
// keys and the same limits, with the owner of each overlap kept). The schema of the answer did not change.
//
// Version 3 (2026-12-03, review of the checkpoint M2), ui-visual and ux-usability only: the first measures on a real page
// showed one cause reported by two analyzers (the main action: visual hierarchy and call to action; a tiny note: too small
// and buried). The "Do not report" of the two packs now say who owns each. conversion stays at 2.
const RELEASED: Record<string, { version: string; sourceSha256: string; schemaSha256: string }> = {
  conversion: {
    version: "3",
    sourceSha256: "120de7261675321ff04d724e4326dfe97c0fd8fb5d7a5ded41d4805316c81e25",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ui-visual": {
    version: "4",
    sourceSha256: "20f64f34e2a5197e87786867a20791be7145b5290186846ca8f29393c7244f36",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ux-usability": {
    version: "4",
    sourceSha256: "ef420ceaf288ce9dd088ccd14ff54c604a38b4e182f2c7ee3cc60812f5c025b6",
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
