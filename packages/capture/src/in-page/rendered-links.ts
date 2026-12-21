/// <reference lib="dom" />

// This function runs INSIDE the page: Playwright sends its source text to the browser. It must not use an import (except
// types) or a name from outside its own body. It reports facts (the addresses that the links of the drawn page lead to,
// and the page as HTML); which of them are worth following is decided in Node, by discovery.

export interface RenderedPageLimits {
  /** The most links reported. */
  readonly maxLinks: number;
  /** A link whose address is longer than this is left out. */
  readonly maxLength: number;
  /** The most elements looked at, in the page and in its shadow roots together. */
  readonly maxElements: number;
  /** The page as HTML is left out when it is longer than this. */
  readonly maxHtml: number;
}

export interface RenderedPageReport {
  links: string[];
  html: string | null;
}

/**
 * The `href` of every `<a>` and `<area>` of the page as it is drawn, resolved by the browser (so a `<base>` counts, and so
 * does the address that a script moved the page to), the light DOM first and then the open shadow roots (a closed one
 * cannot be read). Like the reader of the text of a page it leaves out an empty link, one to a place in the page (`#top`,
 * but not the path of a router with a hash, `#/page`) and one with `download`. The `<a>` of an `<svg>` is a link too: its
 * address is its `href`, or else its `xlink:href`, resolved against the base of the element.
 */
export function readRenderedPage(limits: RenderedPageLimits): RenderedPageReport {
  // A page can replace methods of `document` and of its elements by naming an element after them, so everything
  // comes from the prototypes.
  const attributeOf = (element: Element, name: string): string | null =>
    Element.prototype.getAttribute.call(element, name);
  const hasAttributeOf = (element: Element, name: string): boolean =>
    Element.prototype.hasAttribute.call(element, name);
  const SVG = "http://www.w3.org/2000/svg";
  const XLINK = "http://www.w3.org/1999/xlink";
  const propertyOf = (prototype: object, key: string, target: unknown): unknown =>
    Object.getOwnPropertyDescriptor(prototype, key)?.get?.call(target);

  const links: string[] = [];
  const roots: (Document | ShadowRoot)[] = [document];
  let visited = 0;
  for (let index = 0; index < roots.length; index += 1) {
    const root = roots[index];
    if (root === undefined) break;
    const elements =
      index === 0
        ? Document.prototype.querySelectorAll.call(document, "*")
        : DocumentFragment.prototype.querySelectorAll.call(root as ShadowRoot, "*");
    for (const element of Array.from(elements)) {
      visited += 1;
      if (visited > limits.maxElements || links.length >= limits.maxLinks) {
        return { links, html: null };
      }
      const shadow = propertyOf(Element.prototype, "shadowRoot", element);
      if (shadow) roots.push(shadow as ShadowRoot);
      const name = propertyOf(Element.prototype, "localName", element);
      if (name !== "a" && name !== "area") continue;
      const inSvg = propertyOf(Element.prototype, "namespaceURI", element) === SVG;
      if (inSvg && name !== "a") continue;
      if (hasAttributeOf(element, "download")) continue;
      // `href` wins over `xlink:href`, as in SVG 2; an HTML link has only `href`.
      const written = (
        attributeOf(element, "href") ??
        (inSvg ? Element.prototype.getAttributeNS.call(element, XLINK, "href") : null)
      )?.trim();
      if (written === undefined) continue;
      // A place in the page (`#top`) is no link to a page; the path of a router with a hash (`#/page`, `#!/page`) is.
      if (written === "" || (written.startsWith("#") && !/^#!?\//.test(written))) continue;
      let resolved: unknown;
      try {
        resolved = inSvg
          ? new URL(written, String(propertyOf(Node.prototype, "baseURI", element))).href
          : propertyOf(
              name === "a" ? HTMLAnchorElement.prototype : HTMLAreaElement.prototype,
              "href",
              element,
            );
      } catch {
        continue; // an address that does not resolve
      }
      if (typeof resolved === "string" && resolved !== "" && resolved.length <= limits.maxLength) {
        links.push(resolved);
      }
    }
  }

  const rootElement = propertyOf(Document.prototype, "documentElement", document);
  const html = rootElement ? propertyOf(Element.prototype, "outerHTML", rootElement) : undefined;
  return { links, html: typeof html === "string" && html.length <= limits.maxHtml ? html : null };
}

/**
 * Opens the closed `<details>` of the page (the light DOM; a shadow root is not entered), at most `max` of them, by
 * setting `open`: no click, and no script of the page has to run for it. Reports how many it opened.
 */
export function openClosedDetails(max: number): number {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLDetailsElement.prototype, "open");
  if (descriptor?.set === undefined) return 0;
  const closed = Document.prototype.querySelectorAll.call(document, "details:not([open])");
  let opened = 0;
  for (const element of Array.from(closed).slice(0, max)) {
    descriptor.set.call(element, true);
    opened += 1;
  }
  return opened;
}
