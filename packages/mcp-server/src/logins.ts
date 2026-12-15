import { FlawDotError, type ProjectId } from "@flawdot/core-model";

export interface LoginOutcome {
  readonly saved: boolean;
  readonly projectId: ProjectId;
}

/** A window that is open for the user to log in. `done` settles when the window is closed, or the login fails. */
export interface PendingLogin {
  readonly done: Promise<LoginOutcome>;
}

/**
 * The logins that are open, one for each site. A login waits for a person, so it can take longer than a client waits for
 * a tool: the tool waits a while, says that the window is still open, and is called again. The window belongs to the
 * server and not to the call, so a call that ends or is cancelled leaves it open, and the next call for the same site finds
 * it here instead of opening a second one (the kernel refuses a second window for a site).
 */
export interface LoginRegistry {
  /** The login that is open for the site, going or over and not yet told, or a new one begun with `begin`. */
  open(site: string, begin: (signal: AbortSignal) => Promise<LoginOutcome>): PendingLogin;
  /** Forgets a login whose end was told, so the next call opens a new window. */
  release(site: string, login: PendingLogin): void;
  /** Closes every window that is open and waits for the logins to end. Never throws. */
  shutdown(): Promise<void>;
}

export function createLoginRegistry(): LoginRegistry {
  const logins = new Map<string, PendingLogin>();
  const stopping = new AbortController();

  return {
    open(site, begin) {
      const known = logins.get(site);
      if (known !== undefined) return known;
      if (stopping.signal.aborted) {
        throw new FlawDotError("INVALID_INPUT", "FlawDot is closing: no new login window opens.");
      }
      const login: PendingLogin = { done: begin(stopping.signal) };
      // Its end is told by the next call: until then a failure is not an unhandled rejection.
      login.done.catch(() => undefined);
      logins.set(site, login);
      return login;
    },

    release(site, login) {
      if (logins.get(site) === login) logins.delete(site);
    },

    async shutdown() {
      stopping.abort();
      await Promise.allSettled([...logins.values()].map((login) => login.done));
    },
  };
}
