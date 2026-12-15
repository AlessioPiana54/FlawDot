import { parseOrThrow, settingsSchema, type Settings } from "@flawdot/core-model";

/**
 * The settings after a patch: `undefined` fields are dropped, each field that is given replaces the old one as a
 * whole (no deep merge of `weights` or `captureLimits`), and the whole result is checked, so a patch that is not
 * valid changes nothing. Shared by every adapter: they differ in where the settings are kept, not in this.
 */
export function mergeSettings(current: Settings, patch: Partial<Settings>): Settings {
  const changes = Object.entries(patch).filter(([, value]) => value !== undefined);
  return parseOrThrow(
    settingsSchema,
    { ...current, ...Object.fromEntries(changes) },
    { what: "settings" },
  );
}
