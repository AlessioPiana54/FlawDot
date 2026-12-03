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
// Version 3 (2026-12-03, review of the checkpoint M2), ui-visual and ux-usability only: the first measures on a real page
// showed one cause reported by two analyzers (the main action: visual hierarchy and call to action; a tiny note: too small
// and buried). The "Do not report" of the two packs now say who owns each. conversion stays at 2.
const RELEASED: Record<string, { version: string; sourceSha256: string; schemaSha256: string }> = {
  conversion: {
    version: "2",
    sourceSha256: "268735f59e21958faea1af61b564e844cc97d8725e7371c45fc65e4903f1a693",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ui-visual": {
    version: "3",
    sourceSha256: "c427efd1895441f41f26e202293da2a9bae94fe8b45f97e888810ce998b62215",
    schemaSha256: "280c79d12a596cf6c3b6d264b6a436c7a106a85c762d90fe5cb37bf2b47cd2f4",
  },
  "ux-usability": {
    version: "3",
    sourceSha256: "9dbc3d852360c571fe95d04a6f9560e69e669be0e3b6fd931dedbd24e8ec99b3",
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
