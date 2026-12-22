/// <reference lib="dom" />
import type { RawElement, RawFrame, RawKind } from "../set-of-marks.js";

// This function runs INSIDE the page: Playwright sends its source text to the browser. So it must not use an import
// (except of types, which disappear), a name from outside its body, or a syntax that the compiler rewrites into a
// helper. Everything it needs is declared inside it. It only reports facts: which elements are on the page and
// where. Every decision about them (what is kept, in what order, with what number) is taken on the Node side, in
// set-of-marks.ts, where it can be tested without a browser.

export interface CollectArgument {
  /** Stop after this many elements. */
  max: number;
  /** A selector longer than this is of no use; the Node side drops it, so there is no point in finishing it. */
  selectorMax: number;
  /** Look at no more than this many elements (the rest of a budget that the iframes of a page share). */
  visitMax?: number;
}

export interface CollectResult {
  elements: RawElement[];
  title: string;
  /** CSS pixels: the size of the whole document, which is the size of the full-page picture. */
  pageWidth: number;
  pageHeight: number;
  /** True when the scan stopped at `max` before it had looked at every element of the page. */
  reachedMax: boolean;
  /** How many elements were looked at, which is the share of the budget that this document used. */
  visited: number;
  /** The iframes of this document that can be opened, in the order of the document. */
  frames: RawFrame[];
  /** How many iframes this document shows, also the ones that are not listed or cannot be opened. */
  framesTotal: number;
}

export function collectCandidates(argument: CollectArgument): CollectResult {
  const INTERACTIVE = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "summary",
    "[role=button]",
    "[role=link]",
    "[role=checkbox]",
    "[role=radio]",
    "[role=tab]",
    "[role=menuitem]",
    "[role=switch]",
    "[role=textbox]",
    "[role=combobox]",
    '[tabindex]:not([tabindex^="-"])',
    '[contenteditable=""]',
    '[contenteditable="true"]',
  ].join(",");
  const HEADING = "h1,h2,h3,h4,h5,h6,[role=heading]";
  const IMAGE = "img,canvas,video,iframe,[role=img]";
  const TEXT = "p,li,blockquote,figcaption,label,dt,dd,td,th";
  const NOT_CONTENT = "script,style,noscript,template,meta,link,head,title";
  // Nothing a page says about an element is read past this length, so a page cannot make the capture carry
  // megabytes of text for one name. The Node side cuts the name further.
  const NAME_SOURCE_MAX = 500;
  const MAX_REFERENCES = 10; // ids of aria-labelledby, and labels, that are read for one name
  // A class is a stable name when it reads like one: not a hash, not a counter that a build tool made up.
  const STABLE_CLASS = /^[a-z][a-z0-9_-]{1,30}$/i;
  const GENERATED_CLASS = /\d{3,}|[-_][0-9a-f]{6,}$/i;

  // The open shadow roots of a page are read as well, down to this many one in the other. A closed one gives nothing
  // away (neither to this script nor to axe), so it is left out.
  const SHADOW_DEPTH_MAX = 5;
  // The same text as SELECTOR_SHADOW_SEPARATOR of core-model, which this script cannot import: the test of the shadow
  // page builds the selectors it expects with that constant.
  const SHADOW_SEPARATOR = " >>> ";
  // The most elements looked at, shadow roots included: a page cannot make the scan as long as it wants.
  const VISIT_MAX = Math.min(argument.visitMax ?? 50_000, 50_000);
  // The most iframes listed by one document; the Node side reads no more than that.
  const FRAMES_LISTED_MAX = 50;

  type Root = Document | ShadowRoot;
  // A page can replace methods and properties by naming an element after them (`<img name="querySelectorAll">`) or by
  // defining them on the element or the root itself (the page `path-hostile.html` does), so everything is taken from
  // the prototype, which neither can reach.
  const protoGet = (proto: object, name: string, target: object): unknown =>
    Object.getOwnPropertyDescriptor(proto, name)?.get?.call(target);
  const shadowOf = (element: Element): ShadowRoot | null => {
    const found = protoGet(Element.prototype, "shadowRoot", element);
    return found instanceof ShadowRoot ? found : null;
  };
  const hostOf = (root: ShadowRoot): Element | null => {
    const found = protoGet(ShadowRoot.prototype, "host", root);
    return found instanceof Element ? found : null;
  };
  const rootOf = (element: Element): Node => Node.prototype.getRootNode.call(element);
  const queryIn = (root: Root, selector: string): NodeListOf<Element> =>
    root === document
      ? Document.prototype.querySelectorAll.call(document, selector)
      : DocumentFragment.prototype.querySelectorAll.call(root, selector);
  const queryAll = (selector: string): NodeListOf<Element> => queryIn(document, selector);
  const byIdIn = (root: Root, id: string): Element | null =>
    root === document
      ? Document.prototype.getElementById.call(document, id)
      : DocumentFragment.prototype.getElementById.call(root, id);

  const collapse = (text: string | null | undefined): string =>
    (text ?? "").slice(0, NAME_SOURCE_MAX).replace(/\s+/g, " ").trim();

  const hasOwnText = (element: Element): boolean =>
    Array.from(element.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && collapse(node.textContent) !== "",
    );

  const kindOf = (element: Element): RawKind | null => {
    if (element.matches(INTERACTIVE)) return "interactive";
    if (element.matches(HEADING)) return "heading";
    if (element.matches(IMAGE)) return "image";
    if (element.matches(TEXT) && hasOwnText(element)) return "text";
    return null;
  };

  // The part of a control (an image in a link, a label in a button) is not an element of its own. In a shadow root the
  // way up goes on from the host: an image in the shadow root of an element that is in a link is a part of that link.
  const isPartOfAnother = (element: Element, kind: RawKind): boolean => {
    if (kind !== "image" && kind !== "text") return false;
    let node: Element | null = element.parentElement;
    let root = rootOf(element);
    for (let climbs = 0; climbs <= SHADOW_DEPTH_MAX; climbs += 1) {
      if (node !== null && node.closest(INTERACTIVE) !== null) return true;
      const host: Element | null = root instanceof ShadowRoot ? hostOf(root) : null;
      if (host === null) return false;
      node = host; // `closest` starts at the element itself, so a host that is a control counts
      root = rootOf(host);
    }
    return false;
  };

  const inputRole = (input: HTMLInputElement): string => {
    switch (input.type) {
      case "checkbox":
        return "checkbox";
      case "radio":
        return "radio";
      case "button":
      case "submit":
      case "reset":
      case "image":
        return "button";
      case "range":
        return "slider";
      case "number":
        return "spinbutton";
      case "search":
        return "searchbox";
      default:
        return "textbox";
    }
  };

  // An approximation of the computed role: what the page says, else what the tag means. Axe does the exact work.
  const roleOf = (element: Element): string | null => {
    const explicit = collapse(element.getAttribute("role")).split(" ")[0];
    if (explicit !== undefined && explicit !== "") return explicit;
    const tag = element.localName;
    if (tag === "a") return "link";
    if (tag === "button") return "button";
    if (/^h[1-6]$/.test(tag)) return "heading";
    if (tag === "img") return element.getAttribute("alt") === "" ? "presentation" : "img";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (element instanceof HTMLInputElement) return inputRole(element);
    return null;
  };

  // An approximation of the accessible name, not the full algorithm: the first of these that says something.
  const nameOf = (element: Element, root: Root): string | null => {
    const label = collapse(element.getAttribute("aria-label"));
    if (label !== "") return label;
    const referenced = (element.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .slice(0, MAX_REFERENCES)
      .map((id) => collapse(id === "" ? "" : byIdIn(root, id)?.textContent));
    const labelled = collapse(referenced.join(" "));
    if (labelled !== "") return labelled;
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
    ) {
      const fromLabels = collapse(
        Array.from(element.labels ?? [])
          .slice(0, MAX_REFERENCES)
          .map((each) => collapse(each.textContent))
          .join(" "),
      );
      if (fromLabels !== "") return fromLabels;
    }
    const alt = collapse(element.getAttribute("alt"));
    if (alt !== "") return alt;
    if (element instanceof HTMLInputElement && /^(button|submit|reset)$/.test(element.type)) {
      const value = collapse(element.value);
      if (value !== "") return value;
    }
    const title = collapse(element.getAttribute("title"));
    if (title !== "") return title;
    const placeholder = collapse(element.getAttribute("placeholder"));
    if (placeholder !== "") return placeholder;
    const content = collapse(element.textContent);
    if (content !== "") return content;
    const imageAlt = collapse(element.querySelector("img[alt]")?.getAttribute("alt"));
    return imageAlt === "" ? null : imageAlt;
  };

  // The position of an element among the siblings with its tag, counted once for all the children of a parent:
  // counting for every element would make a long list cost the square of its length.
  const positions = new WeakMap<Element, number>();
  const positionAmongSiblings = (node: Element, parent: ParentNode): number => {
    if (!positions.has(node)) {
      const counts = new Map<string, number>();
      for (const child of Array.from(parent.children)) {
        const position = (counts.get(child.localName) ?? 0) + 1;
        counts.set(child.localName, position);
        positions.set(child, position);
      }
    }
    return positions.get(node) ?? 1;
  };

  // A selector is looked for in the root that holds the element: inside a shadow root it is only that one's.
  const isOnly = (selector: string, element: Element, root: Root): boolean => {
    try {
      const found = queryIn(root, selector);
      return found.length === 1 && found[0] === element;
    } catch {
      return false; // a selector that does not parse names nothing
    }
  };

  // The shortest selector that names exactly this element, and that does not change when the page is rebuilt:
  // a unique id, then a test id, then stable classes, then a path of positions. Everything is escaped.
  const selectorFor = (element: Element, root: Root): string => {
    const tag = element.localName;
    if (element.id !== "") {
      const idSelector = `#${CSS.escape(element.id)}`;
      if (isOnly(idSelector, element, root)) return idSelector;
    }
    const testId = element.getAttribute("data-testid");
    if (testId !== null && testId !== "") {
      const byTestId = `${tag}[data-testid=${CSS.escape(testId)}]`;
      if (isOnly(byTestId, element, root)) return byTestId;
    }
    const stable = Array.from(element.classList)
      .filter((name) => STABLE_CLASS.test(name) && !GENERATED_CLASS.test(name))
      .slice(0, 3);
    if (stable.length > 0) {
      const byClasses = tag + stable.map((name) => `.${CSS.escape(name)}`).join("");
      if (isOnly(byClasses, element, root)) return byClasses;
    }
    const parts: string[] = [];
    let length = 0;
    let atTop = false;
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      if (node !== element && node.id !== "" && isOnly(`#${CSS.escape(node.id)}`, node, root)) {
        parts.push(`#${CSS.escape(node.id)}`);
        break;
      }
      const parent: Element | null = node.parentElement;
      // The top of a document is `html`. The top of a shadow root is a child of the root: it has no parent element,
      // and its position among the children of the root tells it from the others.
      if (parent === null && root === document) {
        parts.push(node.localName);
        break;
      }
      const part = `${node.localName}:nth-of-type(${String(positionAmongSiblings(node, parent ?? root))})`;
      parts.push(part);
      length += part.length;
      if (length > argument.selectorMax) break; // too long to be kept: no point in finishing it
      if (parent === null) {
        atTop = true; // the top of a shadow root
        break;
      }
    }
    const path = parts.reverse().join(" > ");
    if (length > argument.selectorMax || isOnly(path, element, root)) return path;
    if (!atTop) return "";
    // A path that starts at `html` fits one place only, but one that starts at the top of a shadow root can fit lower
    // down as well (`div:nth-of-type(1) > button` is also the first button of the first div inside it). The top is the
    // child of the root, the one element that has no parent element.
    parts[0] = `${parts[0] ?? ""}:not(* > *)`;
    const anchored = parts.join(" > ");
    return isOnly(anchored, element, root) ? anchored : "";
  };

  // One element to look at, where it is (the page or a shadow root) and the selector of the hosts that lead to it.
  interface Entry {
    element: Element;
    root: Root;
    prefix: string;
  }

  // One element, as the page shows it, or null when it is not an element to number.
  const describe = (entry: Entry, domIndex: number): RawElement | null => {
    const { element, root, prefix } = entry;
    if (element.matches(NOT_CONTENT)) return null;
    if (element.localName !== "svg" && element.closest("svg") !== null) return null;
    const kind = kindOf(element);
    if (kind === null || isPartOfAnother(element, kind)) return null;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const rect = element.getBoundingClientRect();
    // Under 2 px is a hairline or a clipped screen-reader label, not something a visitor sees.
    if (rect.width < 2 || rect.height < 2) return null;
    const x = rect.left + window.scrollX;
    const y = rect.top + window.scrollY;
    // Entirely before the start of the page: a skip link parked far to the left, for example.
    if (x + rect.width <= 0 || y + rect.height <= 0) return null;
    const inside = selectorFor(element, root);
    return {
      domIndex,
      kind,
      selector: inside === "" ? "" : prefix + inside,
      tag: element.localName,
      role: roleOf(element),
      name: nameOf(element, root),
      box: { x, y, width: rect.width, height: rect.height },
    };
  };

  // Every element to look at, in the order of the document: a host, then what is in its shadow root, then what comes
  // after it. A host that has no selector of its own is not entered, because what is inside could not be named.
  const entries: Entry[] = [];
  let cut = false;
  const gather = (root: Root, list: ArrayLike<Element>, prefix: string, depth: number): void => {
    for (const element of Array.from(list)) {
      if (entries.length >= VISIT_MAX) {
        cut = true;
        return;
      }
      entries.push({ element, root, prefix });
      if (depth >= SHADOW_DEPTH_MAX) continue;
      try {
        const shadow = shadowOf(element);
        if (shadow === null) continue;
        const hostSelector = selectorFor(element, root);
        if (hostSelector === "") continue;
        const next = prefix + hostSelector + SHADOW_SEPARATOR;
        if (next.length > argument.selectorMax) continue; // too long to name anything inside
        gather(shadow, Array.from(queryIn(shadow, "*")), next, depth + 1);
      } catch {
        continue; // a page that breaks what is called here: the host is left as it is
      }
      if (cut) return;
    }
  };
  // `body *`, and not `document.body`, which a page can replace with `<img name="body">`.
  gather(document, Array.from(queryAll("body *")), "", 0);

  const elements: RawElement[] = [];
  let reachedMax = cut;
  for (let domIndex = 0; domIndex < entries.length; domIndex += 1) {
    if (elements.length >= argument.max) {
      reachedMax = true; // there is at least one more element that was not looked at
      break;
    }
    const entry = entries[domIndex];
    if (entry === undefined) continue;
    try {
      const described = describe(entry, domIndex);
      if (described !== null) elements.push(described);
    } catch {
      // The page can break the methods this script calls (a form with an input named "matches" replaces
      // `form.matches`). An element that cannot be read is left out; it must not fail the whole page.
      continue;
    }
  }
  // The iframes that the Node side may open: visible, at least 2 px, with a selector of their own. They are looked for
  // among everything that was looked at, whether or not the element is numbered (an iframe in a link has no circle
  // but its content has). One that a transform scales is listed with its scale; one that is rotated or skewed is counted
  // and not listed: its content cannot be put in the page by a scale and a shift.
  const frames: RawFrame[] = [];
  let framesTotal = 0;
  const numberOf = (element: Element, name: string): number => {
    const value =
      protoGet(Element.prototype, name, element) ?? protoGet(HTMLElement.prototype, name, element);
    return typeof value === "number" ? value : Number.NaN;
  };
  const isTurned = (element: Element): boolean => {
    // The transforms of the iframe and of everything around it, from the inside out (through the host of a shadow root
    // too): the product tells if the drawing turns, skews or flips what is in the iframe. A scale that is not
    // negative is not a problem: the size that is drawn says it. The shifts do not matter (the rectangle says where
    // the iframe is). The individual properties `rotate` and `scale` are not part of `transform`, so they are asked.
    let total = new DOMMatrix();
    let node: Element | null = element;
    while (node !== null) {
      const style = window.getComputedStyle(node);
      if (style.transform !== "none" && style.transform !== "") {
        total = new DOMMatrix(style.transform).multiply(total);
      }
      if (style.rotate !== "none" && style.rotate !== "") return true;
      if (style.scale.includes("-")) return true;
      const root = rootOf(node);
      node = node.parentElement ?? (root instanceof ShadowRoot ? hostOf(root) : null);
    }
    return (
      !total.is2D ||
      total.a <= 0 ||
      total.d <= 0 ||
      Math.abs(total.b) > 0.001 ||
      Math.abs(total.c) > 0.001
    );
  };
  for (const { element, root: holder, prefix } of entries) {
    if (element.localName !== "iframe") continue;
    try {
      if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) continue;
      framesTotal += 1;
      if (frames.length >= FRAMES_LISTED_MAX) continue;
      const inside = selectorFor(element, holder);
      if (inside === "" || (prefix + inside).length > argument.selectorMax) continue;
      // The size that the iframe has, and the size it is drawn at: the document inside is drawn at the same scale.
      // A size that the layout rounds to a whole number is not a scale: 1 when the two are within one percent.
      const snap = (value: number): number => (Math.abs(value - 1) < 0.01 ? 1 : value);
      const scaleX = snap(rect.width / numberOf(element, "offsetWidth"));
      const scaleY = snap(rect.height / numberOf(element, "offsetHeight"));
      if (!(scaleX > 0 && scaleY > 0 && Number.isFinite(scaleX) && Number.isFinite(scaleY)))
        continue;
      if (isTurned(element)) continue;
      const style = window.getComputedStyle(element);
      const left = Number.parseFloat(style.paddingLeft) || 0;
      const top = Number.parseFloat(style.paddingTop) || 0;
      const right = Number.parseFloat(style.paddingRight) || 0;
      const bottom = Number.parseFloat(style.paddingBottom) || 0;
      // `clientWidth` is the inside of the border, padding included: the document is drawn inside the padding.
      const width = (numberOf(element, "clientWidth") - left - right) * scaleX;
      const height = (numberOf(element, "clientHeight") - top - bottom) * scaleY;
      if (!(width >= 2 && height >= 2)) continue;
      frames.push({
        selector: prefix + inside,
        content: {
          x: rect.left + window.scrollX + (numberOf(element, "clientLeft") + left) * scaleX,
          y: rect.top + window.scrollY + (numberOf(element, "clientTop") + top) * scaleY,
          width,
          height,
        },
        scale: { x: scaleX, y: scaleY },
      });
    } catch {
      continue; // a page that breaks what is called here: the iframe is not opened
    }
  }
  // `document.title` can be covered by an element named "title", so the getter comes from the prototype.
  const titleOf = (): string => {
    const value = protoGet(Document.prototype, "title", document);
    return typeof value === "string" ? value : "";
  };
  // The size of the whole document is the size of the full-page picture. It is read from the root element through
  // the prototype route, so a page cannot replace it.
  const root = queryAll(":root")[0];
  return {
    elements,
    title: titleOf(),
    pageWidth: root?.scrollWidth ?? 0,
    pageHeight: root?.scrollHeight ?? 0,
    reachedMax,
    visited: entries.length,
    frames,
    framesTotal,
  };
}
