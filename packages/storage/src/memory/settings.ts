import { defaultSettings, type Settings, type SettingsRepository } from "@flawdot/core-model";
import { mergeSettings } from "../settings-merge.js";

/** The settings are `null` until the user changes one, and then the defaults are what is returned. */
export interface SettingsStorage {
  value: Settings | null;
}

export function createSettingsRepository(storage: SettingsStorage): SettingsRepository {
  const inForce = (): Settings => storage.value ?? defaultSettings();
  return {
    get: async () => structuredClone(inForce()),
    update: async (patch) => {
      const next = mergeSettings(inForce(), patch);
      storage.value = next;
      return structuredClone(next);
    },
  };
}
