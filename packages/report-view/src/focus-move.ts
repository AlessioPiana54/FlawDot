import type { KeyboardEvent } from "react";
import type { FindingId } from "@flawdot/core-model";

export type FocusStep = "next" | "previous" | "first" | "last";

/**
 * Moves the focus from the button that the key was pressed on to another button of the same list, in the order of the
 * page, and tells which problem it landed on. The buttons that are not on screen (inside a closed `<details>`) are not
 * places to go: the focus could not land there. A key that is not in the list of the caller, or a target that is not a
 * problem button, is left alone.
 */
export function moveFocus(
  event: KeyboardEvent<HTMLElement>,
  step: FocusStep,
  onSelect: ((id: FindingId) => void) | undefined,
): void {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || target.dataset["findingId"] === undefined) return;
  const buttons = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-finding-id]"),
  ].filter((button) => button.closest("details:not([open])") === null);
  const at = buttons.indexOf(target);
  const next =
    step === "first"
      ? buttons[0]
      : step === "last"
        ? buttons[buttons.length - 1]
        : buttons[at + (step === "next" ? 1 : -1)];
  if (next === undefined) return;
  event.preventDefault();
  next.focus();
  const id = next.dataset["findingId"];
  if (id !== undefined) onSelect?.(id as FindingId);
}
