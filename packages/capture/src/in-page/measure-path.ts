/// <reference lib="dom" />

// These functions run INSIDE the page: Playwright sends their source text to the browser. They must not use an import
// (except of types, which disappear) or a name from outside their own body. They only report facts; the walk from one
// iframe to the next, and the sum of the offsets, are done in Node, in `measure-path.ts`.
// A page can replace the methods of its document and of its elements (an element named `querySelector` does), and it
// can put its own `shadowRoot` on an element, so everything is taken from the prototypes.

/**
 * The element at the end of a walk through shadow roots in one document: the first selector is looked up in the
 * document, each next one in the open shadow root of the element found before. Null when a step finds nothing, a
 * selector is not valid, or a shadow root is closed (a page does not give those away, and neither does axe).
 */
export function findElement(selectors: readonly string[]): Element | null {
  let found: Element | null = null;
  try {
    for (const [index, selector] of selectors.entries()) {
      if (index === 0) {
        found = Document.prototype.querySelector.call(document, selector);
      } else {
        const root: ShadowRoot | null | undefined =
          found === null
            ? null
            : (Object.getOwnPropertyDescriptor(Element.prototype, "shadowRoot")?.get?.call(
                found,
              ) as ShadowRoot | null | undefined);
        found =
          root === null || root === undefined
            ? null
            : ShadowRoot.prototype.querySelector.call(root, selector);
      }
      if (found === null) return null;
    }
  } catch {
    return null; // not a valid selector, so it matches nothing
  }
  return found;
}

export interface ElementRect {
  /** In CSS pixels from the top-left of the window of the document that holds the element. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** The border of the element (an iframe's content starts inside it), and how far the window is scrolled. */
  borderLeft: number;
  borderTop: number;
  /** The padding of the element: an iframe draws its document inside its border and its padding. */
  paddingLeft?: number;
  paddingTop?: number;
  /**
   * How much bigger the element is drawn than its own size (a transform or a zoom): the width that it has on the page
   * over the width that it has in its layout. An iframe that is drawn at another size draws its document at that size.
   */
  scaleX?: number;
  scaleY?: number;
  scrollX: number;
  scrollY: number;
}

export function rectOf(element: Element): ElementRect {
  const rect = Element.prototype.getBoundingClientRect.call(element);
  const style = window.getComputedStyle(element);
  const own = (name: string): number => {
    const value: unknown = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)?.get?.call(
      element,
    );
    return typeof value === "number" ? value : 0;
  };
  // A size that the layout rounds to a whole number is not a scale: 1 when the two are within one percent.
  const ratio = (drawn: number, layout: number): number => {
    const value = layout > 0 && drawn > 0 ? drawn / layout : 1;
    return Math.abs(value - 1) < 0.01 ? 1 : value;
  };
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    borderLeft: Number(
      Object.getOwnPropertyDescriptor(Element.prototype, "clientLeft")?.get?.call(element) ?? 0,
    ),
    borderTop: Number(
      Object.getOwnPropertyDescriptor(Element.prototype, "clientTop")?.get?.call(element) ?? 0,
    ),
    paddingLeft: Number.parseFloat(style.paddingLeft) || 0,
    paddingTop: Number.parseFloat(style.paddingTop) || 0,
    scaleX: ratio(rect.width, own("offsetWidth")),
    scaleY: ratio(rect.height, own("offsetHeight")),
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  };
}
