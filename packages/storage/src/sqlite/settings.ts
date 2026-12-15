import type { DatabaseSync } from "node:sqlite";
import {
  defaultSettings,
  settingsSchema,
  type Settings,
  type SettingsRepository,
} from "@flawdot/core-model";
import { mergeSettings } from "../settings-merge.js";
import { readJson } from "./db.js";
import { read, tx } from "./tx.js";

/** One row, `id = 1`, until the user changes a setting: with no row the defaults are what is returned. */
export function createSettingsRepository(db: DatabaseSync): SettingsRepository {
  const inForce = (): Settings => {
    const row = db.prepare("SELECT data_json FROM settings WHERE id = 1").get();
    return row === undefined ? defaultSettings() : readJson(settingsSchema, row, "settings");
  };
  return {
    get: async () => read(inForce),
    update: async (patch) =>
      tx(db, () => {
        const next = mergeSettings(inForce(), patch);
        db.prepare(
          `INSERT INTO settings(id, data_json) VALUES (1, ?)
           ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json`,
        ).run(JSON.stringify(next));
        return next;
      }),
  };
}
