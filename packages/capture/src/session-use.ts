import {
  hasSessionContent,
  isFlawDotError,
  sessionForOrigin,
  type ArtifactStore,
  type ProjectId,
  type SessionState,
} from "@flawdot/core-model";

/**
 * What a saved login gives to a page of one site: only what belongs to that site, or nothing. A login that is not there,
 * or that has nothing for the site, is no login; a file that cannot be read as a login is no login either (the capture
 * goes on as a visitor who is not logged in, and if the page then asks for a login the message says to log in again).
 * Any other failure of the store is not hidden: the page would be seen as the wrong visitor.
 */
export async function loginForSite(
  artifacts: Pick<ArtifactStore, "loadSession">,
  projectId: ProjectId,
  origin: string,
): Promise<SessionState | undefined> {
  let saved: SessionState | null;
  try {
    saved = await artifacts.loadSession(projectId);
  } catch (error) {
    if (isFlawDotError(error) && error.code === "INVALID_INPUT") return undefined;
    throw error;
  }
  if (saved === null) return undefined;
  const own = sessionForOrigin(saved, origin);
  return hasSessionContent(own) ? own : undefined;
}
