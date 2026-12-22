import { originOf, pageTargetSchema, type Clock, type PageTarget } from "@flawdot/core-model";
import type { DiscoveryStore } from "@flawdot/mcp-server";
import { projectFromOrigin, type PrivateTextFiles } from "@flawdot/storage";

// What a discovery found, kept in a folder so that the server of Claude Code can analyze the pages after it was
// stopped and started again. The templates are in the identity of a problem, so what is read back is exactly what was
// saved, or nothing: a record that cannot be trusted is not repaired, and the person is told to search again.

/** The most pages kept for a site, and the largest file that is read back. */
export const DISCOVERY_MAX_PAGES = 5000;
export const DISCOVERY_MAX_BYTES = 8 * 1024 * 1024;
/** How long a record is used: after that the site has probably changed, and its templates with it. */
export const DISCOVERY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** A record dated later than this from now was written by a clock that was wrong: it is not trusted. */
const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000;
const VERSION = 1;

export interface DiscoveryStoreOptions {
  readonly files: PrivateTextFiles;
  readonly clock: Clock;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** One file for each project. The `project-` in front of the name is why no host can make the name of a device of Windows. */
const nameOf = (origin: string): { name: string; origin: string } => {
  const project = projectFromOrigin(origin);
  return { name: `project-${project.id}.json`, origin: project.origin };
};

export function createDiscoveryStore(options: DiscoveryStoreOptions): DiscoveryStore {
  const { files, clock } = options;

  return {
    save(origin, pages) {
      // A failure is a rejection with a fixed message: the memory that asked says it in the log, and goes on.
      return new Promise<void>((resolve, reject) => {
        try {
          const target = nameOf(origin);
          const text = JSON.stringify({
            version: VERSION,
            origin: target.origin,
            savedAt: clock.now().toISOString(),
            pages: pages.slice(0, DISCOVERY_MAX_PAGES),
          });
          if (Buffer.byteLength(text) > DISCOVERY_MAX_BYTES) {
            throw new RangeError("The pages of the discovery are too many to be kept");
          }
          files.save(target.name, text);
          resolve();
        } catch (error) {
          reject(error instanceof Error ? error : new Error("The pages could not be kept"));
        }
      });
    },

    load(origin) {
      try {
        const target = nameOf(origin);
        const text = files.load(target.name, DISCOVERY_MAX_BYTES);
        if (text === null) return Promise.resolve(undefined);
        const record: unknown = JSON.parse(text);
        if (!isRecord(record) || record["version"] !== VERSION) return Promise.resolve(undefined);
        if (record["origin"] !== target.origin) return Promise.resolve(undefined);
        const savedAt =
          typeof record["savedAt"] === "string" ? Date.parse(record["savedAt"]) : Number.NaN;
        if (!Number.isFinite(savedAt)) return Promise.resolve(undefined);
        const age = clock.now().getTime() - savedAt;
        if (age > DISCOVERY_MAX_AGE_MS || age < -FUTURE_SLACK_MS) return Promise.resolve(undefined);
        const listed: unknown = record["pages"];
        if (!Array.isArray(listed)) return Promise.resolve(undefined);

        const pages: PageTarget[] = [];
        for (const candidate of listed.slice(0, DISCOVERY_MAX_PAGES)) {
          const parsed = pageTargetSchema.safeParse(candidate);
          if (parsed.success && originOf(parsed.data.url) === target.origin)
            pages.push(parsed.data);
        }
        return Promise.resolve(pages.length === 0 ? undefined : pages);
      } catch {
        // Not JSON, too large, not readable, an origin that is not a site: nothing to use, and nothing to say about it.
        return Promise.resolve(undefined);
      }
    },
  };
}
