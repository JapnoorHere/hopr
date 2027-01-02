/** Which Hopsh window this web view is: every window loads the same app. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inTauri } from "./ipc";

export const windowLabel: string = inTauri ? getCurrentWindow().label : "main";

/** The first window of its profile (owns workspaces, tray hooks, startup unlock). Each open
 *  profile has one: `main`, and `main-*` for the next ones. */
export const isHomeLabel = (label: string) => label === "main" || label.startsWith("main-");
export const isMainWindow = isHomeLabel(windowLabel);
/** A quick terminal (one per virtual desktop: `quick`, then `quick-*`). */
export const isQuickWindow = windowLabel === "quick" || windowLabel.startsWith("quick-");
/** A window holding tabs torn off another window: it closes with its last tab. */
export const isTornOffWindow =
  windowLabel.startsWith("tab-") || windowLabel.startsWith("quick-tab-");
