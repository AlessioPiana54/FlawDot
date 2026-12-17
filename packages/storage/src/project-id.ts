import {
  httpUrlSchema,
  parseOrThrow,
  projectIdSchema,
  type ProjectId,
  type SessionState,
} from "@flawdot/core-model";

/**
 * The project of a site: its canonical origin and its id. The id is the host name, and "~<port>" when the port
 * is not the default one of the scheme ("localhost~3000", "example.com~8443"), so http and https of the same
 * host are one project, and two ports are two. A host name never holds "~", so a host called "localhost-3000" is
 * another project than port 3000 of localhost. Path, query, credentials and letter case play no part.
 * Throws `INVALID_INPUT` for anything that is not an http(s) URL with a host name (an IPv6 address has none).
 */
export function projectFromOrigin(origin: string): { id: ProjectId; origin: string } {
  const valid = parseOrThrow(httpUrlSchema, origin, { what: "origin" });
  const url = new URL(valid);
  const host = url.hostname.replace(/\.+$/, "");
  const id = parseOrThrow(projectIdSchema, url.port === "" ? host : `${host}~${url.port}`, {
    what: "project id",
  });
  return { id, origin: url.origin };
}

/**
 * Up to the Task 24a of 2026-12 the port of a project was written after "-": port 3000 of localhost and a host called
 * "localhost-3000" had one id, "localhost-3000", and one folder for their saved login. Now they are two projects
 * ("localhost~3000" and "localhost-3000"), and both can find that folder. `null` for an id that no other project shared.
 */
export interface SharedLegacyId {
  /** The old id, which is also the id of the project of the host called that way ("localhost-3000"). */
  readonly legacy: string;
  /** The project of the port ("localhost~3000"). */
  readonly withPort: ProjectId;
  /** Its host name and its port ("localhost", "3000"). */
  readonly host: string;
  readonly port: string;
}

// A port as the URL parser writes it: 1 to 65535, no zero in front.
const ENDS_WITH_PORT =
  /^(.+)-([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5])$/;

export function sharedLegacyId(id: ProjectId): SharedLegacyId | null {
  const [host, port] = id.includes("~") ? id.split("~") : (ENDS_WITH_PORT.exec(id)?.slice(1) ?? []);
  if (host === undefined || port === undefined) {
    return null;
  }
  const withPort = projectIdSchema.safeParse(`${host}~${port}`);
  return withPort.success
    ? { legacy: `${host}-${port}`, withPort: withPort.data, host, port }
    : null;
}

/**
 * Whose a saved login is, of the two projects that shared `shared.legacy`, read from what is in it and never guessed: each
 * origin says its host and its port, and each cookie its domain (a cookie has no port, but the two host names differ).
 * "port" or "host" when everything that names one of the two names that one only; "none" when nothing names either (an
 * empty login, or only other sites); "both" when the login names both.
 */
export type LoginOwner = "port" | "host" | "none" | "both";

export function ownerOfLogin(state: SessionState, shared: SharedLegacyId): LoginOwner {
  let port = false;
  let host = false;
  for (const { origin } of state.origins) {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      continue;
    }
    port ||= url.hostname === shared.host && url.port === shared.port;
    host ||= url.hostname === shared.legacy && url.port === "";
  }
  for (const cookie of state.cookies) {
    const domain = cookie.domain.replace(/^\./, "").toLowerCase();
    const covers = (name: string): boolean => name === domain || name.endsWith(`.${domain}`);
    port ||= covers(shared.host) && !covers(shared.legacy);
    host ||= covers(shared.legacy) && !covers(shared.host);
  }
  return port ? (host ? "both" : "port") : host ? "host" : "none";
}
