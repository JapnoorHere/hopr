import { isMac } from "$lib/platform";

/**
 * Ctrl + wheel (⌘ on a Mac), and a touchpad pinch (which arrives as Ctrl + wheel), zoom the text. A wheel
 * notch is one font step. A pinch sends many small deltas: they add up, one step per this much
 * travel, so a pinch moves a few steps, not dozens.
 */
const PINCH_STEP_DELTA = 40;
/** Deltas this big come from a wheel notch, not a pinch. */
const NOTCH_DELTA = 50;

export function wheelZoom(enabled: () => boolean, zoom: (step: 1 | -1) => void) {
  let gathered = 0;
  let last = 0;
  return (e: WheelEvent) => {
    if (!(e.ctrlKey || (isMac && e.metaKey)) || !enabled()) return;
    e.preventDefault();
    e.stopPropagation();
    // A pause starts a fresh gesture: leftovers from the last one don't carry over.
    if (e.timeStamp - last > 300) gathered = 0;
    last = e.timeStamp;
    const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(px) >= NOTCH_DELTA) {
      gathered = 0;
      zoom(px < 0 ? 1 : -1);
      return;
    }
    gathered += px;
    while (Math.abs(gathered) >= PINCH_STEP_DELTA) {
      const step = gathered < 0 ? 1 : -1;
      zoom(step);
      gathered += step * PINCH_STEP_DELTA;
    }
  };
}
