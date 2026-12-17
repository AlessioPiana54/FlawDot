/// <reference lib="dom" />

// These functions run INSIDE the page: Playwright sends their source text to the browser. They must not use an import
// or a name from outside their own body. They report a fact (how many password fields of a kind are on show); what
// that means is decided in Node, in `navigation.ts`.
//
// A page can replace methods of `document` and of its elements by naming an element after them (and a form by naming
// one of its fields), so methods and getters come from the prototypes, which a name cannot reach.

/**
 * How many password fields the page shows as its login. A field that nobody can see does not count: not one with
 * `display: none`, not one with `visibility: hidden`, not one inside a hidden parent. Nor does a field in a form of a
 * page that is about something else: a landing page with a login inline, where the text outside that form (and outside
 * the header, the navigation, the footer and the side bars) is at least 600 letters, about a hundred words. A login
 * page says little more than "welcome back".
 */
export function countLoginPasswordFields(): number {
  const CONTENT_TEXT_MIN = 600;
  const ASIDE =
    'header,nav,footer,aside,[role="banner" i],[role="navigation" i],[role="contentinfo" i],[role="complementary" i]';
  const formOf = (field: Element): unknown =>
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "form")?.get?.call(field);
  const body = Object.getOwnPropertyDescriptor(Document.prototype, "body")?.get?.call(document) as
    HTMLElement | null | undefined;
  const letters = (element: Element): number =>
    String(
      Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText")?.get?.call(element) ?? "",
    ).replace(/\s+/g, "").length;

  /** The letters of the page that are not in `form` nor in a part around the content of the page. */
  const contentOutside = (form: Element): number => {
    if (body === null || body === undefined) return 0;
    const around = [form, ...Array.from(Element.prototype.querySelectorAll.call(body, ASIDE))];
    // A part inside another is already counted with it.
    const outer = around.filter(
      (part) =>
        !around.some((other) => other !== part && Node.prototype.contains.call(other, part)),
    );
    return outer.reduce((left, part) => left - letters(part), letters(body));
  };

  const fields = Document.prototype.querySelectorAll.call(document, 'input[type="password" i]');
  let login = 0;
  for (const field of Array.from(fields)) {
    if (!Element.prototype.checkVisibility.call(field, { visibilityProperty: true })) continue;
    const form = formOf(field);
    if (form instanceof HTMLFormElement && contentOutside(form) >= CONTENT_TEXT_MIN) continue;
    login += 1;
  }
  return login;
}

/**
 * How many password fields the page shows in a window over itself (a modal): in a `<dialog>` that is open, in an
 * element with the role of a dialog or `aria-modal`, or in a layer fixed over at least half of the window each way (the
 * backdrop of a home-made one). A window counts only if the page shows some text outside it: a layer that holds the
 * whole page (the frame of an app) is the page, not a window over it.
 */
export function countModalPasswordFields(): number {
  const MODAL = 'dialog[open],[role="dialog" i],[role="alertdialog" i],[aria-modal="true" i]';
  const parentOf = (node: Node): Element | null | undefined =>
    Object.getOwnPropertyDescriptor(Node.prototype, "parentElement")?.get?.call(node) as
      Element | null | undefined;
  const body = Object.getOwnPropertyDescriptor(Document.prototype, "body")?.get?.call(document) as
    HTMLElement | null | undefined;
  const letters = (element: Element): number =>
    String(
      Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText")?.get?.call(element) ?? "",
    ).replace(/\s+/g, "").length;

  /** The window that holds `field`, or null when it is on the page itself. */
  const windowOf = (field: Element): Element | null => {
    const dialog = Element.prototype.closest.call(field, MODAL);
    if (dialog !== null) return dialog;
    for (let node = parentOf(field); node !== null && node !== undefined; node = parentOf(node)) {
      if (getComputedStyle(node).position !== "fixed") continue;
      const box = Element.prototype.getBoundingClientRect.call(node);
      return box.width >= window.innerWidth / 2 && box.height >= window.innerHeight / 2
        ? node
        : null;
    }
    return null;
  };

  const fields = Document.prototype.querySelectorAll.call(document, 'input[type="password" i]');
  let inWindow = 0;
  for (const field of Array.from(fields)) {
    if (!Element.prototype.checkVisibility.call(field, { visibilityProperty: true })) continue;
    const layer = windowOf(field);
    if (layer === null || body === null || body === undefined) continue;
    if (letters(body) - letters(layer) > 0) inWindow += 1;
  }
  return inWindow;
}
