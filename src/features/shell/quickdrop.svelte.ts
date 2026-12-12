/**
 * How the quick terminal comes and goes: in the middle of the screen its content rises into place,
 * at the top edge it slides down (the window itself never moves, so the terminal keeps its size).
 * Its tabs are there again next time.
 */
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Attachment } from "svelte/attachments";
import { sessions } from "$features/terminal/session.svelte";
import type { TabTarget } from "$features/terminal/terminal-session.svelte";
import { parseWorkspace } from "$features/workspace/snapshot";
import { events, inTauri } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { motion } from "$lib/platform";
import { readText, removeKey, scoped, writeText } from "$lib/storage";
import { windowLabel } from "$lib/window";

const TABS_KEY = "hopsh.quick.tabs";
const IN_MS = 160;
/** The window goes 110 ms after this starts (platform.rs, SLIDE_OUT). */
const OUT_MS = 100;

/** Only the first quick terminal keeps its tabs: two would overwrite each other. */
const keeps = windowLabel === "quick";

/** Move this in when the window shows and out before it hides. */
export const slides: Attachment<HTMLElement> = (node) => {
  let last: Animation | undefined;
  const slide = (show: boolean, drop: boolean) => {
    last?.cancel();
    last = undefined;
    const duration = motion(show ? IN_MS : OUT_MS);
    if (!duration) return;
    const away = drop
      ? { transform: "translateY(-100%)", opacity: 1 }
      : { transform: "translateY(10px) scale(0.985)", opacity: 0 };
    const here = { transform: "none", opacity: 1 };
    last = node.animate(show ? [away, here] : [here, away], {
      duration,
      easing: show ? "cubic-bezier(0.16, 1, 0.3, 1)" : "cubic-bezier(0.4, 0, 1, 1)",
      // Stay out of sight until the window is gone; the next show starts again.
      fill: show ? "none" : "forwards",
    });
  };
  if (!inTauri) return;
  // The first time the window is up before this page can hear about it.
  slide(true, false);
  return follow(events.quickSlideEvent(getCurrentWindow()), (e) => slide(e.show, e.drop));
};

/** Open the tabs of last time. True when there were some. */
export function restoreQuickTabs(): boolean {
  if (!keeps) return false;
  const saved = parseWorkspace(readText(scoped(TABS_KEY)) ?? "");
  if (!saved) return false;
  // Servers need the vault, which may be locked: only this computer's shells come back.
  return sessions.restore(saved, (t: TabTarget) => (t.kind === "local" ? t : null)) > 0;
}

/** Remember the open tabs; none are remembered once the last one is closed. */
export function keepQuickTabs() {
  if (!keeps) return;
  const now = sessions.snapshot();
  if (now.tabs.length > 0) writeText(scoped(TABS_KEY), JSON.stringify(now));
  else removeKey(scoped(TABS_KEY));
}
