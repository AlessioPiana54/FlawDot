import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  runFindingRepositoryContract,
  runProjectRepositoryContract,
  runRunRepositoryContract,
  runSettingsRepositoryContract,
} from "@flawdot/test-support";
import type { Clock } from "@flawdot/core-model";
import { createSqliteStorage } from "../src/index.js";
import { noRestrict } from "./secrets.support.js";
import { removeFolder } from "./sqlite.support.js";

// Each call is a new folder, so two instances share nothing, as the contracts ask. The connection is closed
// before the folder goes: an open file cannot be removed on Windows.
const create = (clock: Clock) => {
  const folder = mkdtempSync(join(tmpdir(), "flawdot-sqlite-"));
  const storage = createSqliteStorage({ home: folder, clock, restrict: noRestrict });
  return {
    subject: storage,
    dispose: () => {
      storage.close();
      removeFolder(folder);
    },
  };
};

runProjectRepositoryContract(create);
runRunRepositoryContract(create);
runFindingRepositoryContract(create);
runSettingsRepositoryContract(create);
