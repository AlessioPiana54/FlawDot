import { createHash } from "node:crypto";
import { AI_RESPONSE_JSON_SCHEMA } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { GENERATED_PACKS } from "../src/pack.generated.js";

// The version of a pack goes into the key of every saved answer (a fixture), so a text that changes under the same
// version breaks them without a word. This table is the version that went out and what it was made of. A test cannot
// tell a typo from a change of meaning, so it only asks that a change is a decision: raise `version` in the pack
// (or say in the commit why not) and then write the new hashes here.
const RELEASED: Record<string, { version: string; sourceSha256: string; schemaSha256: string }> = {
  "ui-visual": {
    version: "1",
    sourceSha256: "5d9df281082393809943cb948a853473deb6ea9da79bc279988941770321f4eb",
    schemaSha256: "c5d85ad32e4f8693ffb112c3ce743b5798f4b14453f732529a76d9489dafe100",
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
