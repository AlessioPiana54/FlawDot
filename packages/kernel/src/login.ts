import {
  FlawDotError,
  httpUrlSchema,
  originOf,
  parseOrThrow,
  type AbortSignalLike,
  type LoginSession,
  type ProjectId,
} from "@flawdot/core-model";
import type { RunRepositories } from "./run.js";

export interface LoginDeps {
  readonly login: LoginSession;
  readonly repos: Pick<RunRepositories, "projects">;
  /** The projects that have a window open now: a second login for one of them is refused. */
  readonly open: Set<ProjectId>;
}

/**
 * Lets the user log in to a site by hand and saves what the browser kept, for the project of that site. The project is the
 * one of the origin of the address (made if it is not there yet, as for an analysis), so the caller does not need to know
 * its id; the page that opens is the address as given, which may be the login page itself. Nothing of the login passes
 * through here: only `saved` and the project come back. Any failure that is not a `FlawDotError` is INTERNAL with words that
 * tell nothing of the site.
 */
export async function login(
  deps: LoginDeps,
  address: string,
  signal: AbortSignalLike,
): Promise<{ readonly saved: boolean; readonly projectId: ProjectId }> {
  const url = parseOrThrow(httpUrlSchema, address, { what: "address" });
  try {
    const project = await deps.repos.projects.getOrCreate(originOf(url));
    // Two windows for one site would save over each other: the second says so and opens nothing.
    if (deps.open.has(project.id)) {
      throw new FlawDotError(
        "INVALID_INPUT",
        "A login window for this site is already open: finish it, or close it, first.",
      );
    }
    deps.open.add(project.id);
    try {
      const { saved } = await deps.login.login({ url, projectId: project.id }, signal);
      return { saved, projectId: project.id };
    } finally {
      deps.open.delete(project.id);
    }
  } catch (error) {
    throw error instanceof FlawDotError
      ? error
      : new FlawDotError("INTERNAL", "The login could not be made.", { cause: error });
  }
}
