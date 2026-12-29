/**
 * The second secret of the page. The cookie of the session goes to every server of 127.0.0.1, whatever its port, so the
 * server also asks for this secret on every `/api` request. It reaches the page in the fragment of the link (`#p=...`),
 * which a browser never sends to any server; the page keeps it in `sessionStorage`, which is private to this address
 * (the port included), and takes it off the address bar. Without it (a test, a link without a fragment) nothing is added.
 */
const KEY = "flawdot-page";
let memory = "";

/** Takes the secret from the address, once, at the start of the page. */
export function takePageSecret(
  location: Location = window.location,
  history: History = window.history,
): void {
  const match = /^#p=([\w-]+)$/.exec(location.hash);
  if (match === null) return;
  const secret = match[1] ?? "";
  memory = secret;
  try {
    window.sessionStorage.setItem(KEY, secret);
  } catch {
    // A browser that refuses storage keeps the secret in memory, until the page is reloaded.
  }
  history.replaceState(history.state, "", `${location.pathname}${location.search}`);
}

export function pageSecret(): string {
  if (memory !== "") return memory;
  try {
    return window.sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

/** The header of a `fetch`, or nothing when the page has no secret. */
export function pageHeaders(): Record<string, string> {
  const secret = pageSecret();
  return secret === "" ? {} : { "x-flawdot-page": secret };
}

/** An address for what cannot send a header (the event stream, a picture): the secret goes in the query. */
export function withPageSecret(address: string): string {
  const secret = pageSecret();
  if (secret === "") return address;
  return `${address}${address.includes("?") ? "&" : "?"}p=${encodeURIComponent(secret)}`;
}

/** For the tests: forget what the page kept. */
export function forgetPageSecret(): void {
  memory = "";
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}
