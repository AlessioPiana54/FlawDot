// jsdom draws no page, so it cannot scroll: its `scrollTo` only prints "Not implemented" every time a screen opens.
// The tests of a screen that goes back to its top get a `scrollTo` that does nothing.
if (typeof window !== "undefined") {
  window.scrollTo = (): void => undefined;
}
