/** App windows open hidden and are shown with their first picture, never as an empty frame. Once
 *  per window: a reload while it sits in the tray must not bring it back. */
import { commands, inTauri } from "./ipc";
import { readText, safeSessionStorage, writeText } from "./storage";

const SHOWN_KEY = "hopsh.shown";

export function present() {
  if (import.meta.env.DEV) performance.mark("present");
  if (!inTauri || readText(SHOWN_KEY, safeSessionStorage())) return;
  writeText(SHOWN_KEY, "1", safeSessionStorage());
  void commands.windowPresent();
}

/** After the next picture is on screen. */
export const painted = (then: () => void) =>
  requestAnimationFrame(() => requestAnimationFrame(then));
