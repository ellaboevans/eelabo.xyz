import type { FormEvent, SyntheticEvent } from "react";

/** How long a dialog takes to leave; matches lab-dialog-out in globals.css. */
const CLOSE_MS = 150;

const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Closes a modal dialog after its card and backdrop have faded out (they fade in on
 * their own when it opens; see dialog.lab-shortcuts in globals.css). With Reduce
 * Motion it closes at once. If the browser closes it first (a second Esc in a row),
 * the dialog's onClose should call clearClosing so the timer here does nothing.
 */
export function closeWithMotion(el: HTMLDialogElement | null) {
  if (!el?.open || el.dataset.closing) return;
  if (reduced()) {
    el.close();
    return;
  }
  el.dataset.closing = "true";
  window.setTimeout(() => {
    if (!el.dataset.closing) return;
    delete el.dataset.closing;
    el.close();
  }, CLOSE_MS);
}

export function clearClosing(el: HTMLDialogElement | null) {
  if (el) delete el.dataset.closing;
}

/** onCancel for a dialog: Esc fades it out like every other way of closing it. */
export function cancelWithMotion(e: SyntheticEvent<HTMLDialogElement>) {
  // React passes a nested dialog's cancel up; only handle this dialog's own.
  if (e.target !== e.currentTarget) return;
  e.preventDefault();
  closeWithMotion(e.currentTarget);
}

/** onSubmit for a dialog's form method="dialog" (its Done button): fade out, then close. */
export function submitWithMotion(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  closeWithMotion(e.currentTarget.closest("dialog"));
}
