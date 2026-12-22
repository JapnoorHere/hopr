/**
 * Put the focus on an element as it appears: `{@attach takeFocus}`. The `autofocus` attribute
 * only does that while nothing else has it, so not after a click on the button that opened it.
 */
export function takeFocus(el: HTMLElement) {
  el.focus();
}

/** The same for a question a connection asks by itself: never out of a box someone types in. */
export function offerFocus(el: HTMLElement) {
  const at = document.activeElement;
  const typing = at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement;
  if (!typing || at.closest(".xterm")) el.focus();
}
