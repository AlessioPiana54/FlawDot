/**
 * The second secret of the page. The server writes it in the `index.html` that it serves, and asks for it on every `/api`
 * request in addition to the cookie, which the browser also gives to other servers of 127.0.0.1. Without the tag (a test, or
 * a page that the server did not serve) there is no secret and nothing is added.
 */
export function pageSecret(): string {
  if (typeof document === "undefined") return "";
  return document.querySelector('meta[name="flawdot-page"]')?.getAttribute("content") ?? "";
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
