const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;

export type System = "windows" | "mac" | "linux";

export const system: System = /Mac|iPhone|iPad/.test(agent)
  ? "mac"
  : /Linux|X11/.test(agent)
    ? "linux"
    : "windows";
export const isMac = system === "mac";
export const isWindows = system === "windows";

/** What this system calls its own things. */
export const words = {
  windows: { name: "Windows", files: "Explorer", hello: "Windows Hello", tray: "the tray" },
  mac: { name: "macOS", files: "Finder", hello: "Touch ID", tray: "the menu bar" },
  linux: { name: "the system", files: "the file manager", hello: "Fingerprint", tray: "the tray" },
}[system];

/**
 * Shortcuts are written once, the way Windows has them ("Ctrl" is ⌘ on a Mac, "Control" its own
 * ⌃ key). Those that belong to the system, or that everyone knows differently there, get others.
 */
const OWN_KEYS: Record<System, Record<string, string>> = {
  windows: {},
  mac: {
    "Ctrl+Shift+T": "Ctrl+T",
    "Ctrl+Shift+Alt+T": "Ctrl+Shift+T",
    "Ctrl+Shift+W": "Ctrl+W",
    "Ctrl+Shift+K": "Ctrl+K",
    "Ctrl+Shift+F": "Ctrl+F",
    "Ctrl+Shift+C": "Ctrl+C",
    "Ctrl+Shift+V": "Ctrl+V",
    "Ctrl+Shift+A": "Ctrl+A",
    "Ctrl+Shift+D": "Ctrl+D",
    "Ctrl+Shift+E": "Ctrl+Shift+D",
    "Ctrl+Tab": "Control+Tab",
    "Ctrl+Shift+Tab": "Control+Shift+Tab",
    "Ctrl+Shift+`": "Control+Shift+`",
    "Ctrl+Space": "Ctrl+;",
    "Ctrl+.": "Control+.",
    "Ctrl+R": "Control+R",
    F11: "Control+Ctrl+F",
    // Mission Control has ⌃↑, ⌃→ and the like.
    "Ctrl+ArrowRight": "Alt+ArrowRight",
  },
  // GNOME and others switch workspaces with Ctrl+Alt+arrows, and take a window along with Shift.
  linux: {
    "Ctrl+Alt+ArrowLeft": "Alt+Shift+ArrowLeft",
    "Ctrl+Alt+ArrowRight": "Alt+Shift+ArrowRight",
    "Ctrl+Alt+ArrowUp": "Alt+Shift+ArrowUp",
    "Ctrl+Alt+ArrowDown": "Alt+Shift+ArrowDown",
    "Ctrl+Shift+Alt+ArrowLeft": "Alt+Shift+Home",
    "Ctrl+Shift+Alt+ArrowRight": "Alt+Shift+End",
    "Ctrl+Shift+Alt+ArrowUp": "Alt+Shift+PageUp",
    "Ctrl+Shift+Alt+ArrowDown": "Alt+Shift+PageDown",
  },
};

/** The keys a built-in shortcut has on this system. */
export const ownKeys = (keys: string, on: System = system): string => OWN_KEYS[on][keys] ?? keys;

/** Keys as they are written on this system's keyboards: "Ctrl+Shift+K", or ⇧⌘K. */
export function formatShortcut(keys: string, mac: boolean = isMac): string {
  if (!mac) return keys;
  const parts = keys.split("+");
  const key = parts.pop() || "+";
  const has = (m: string) => parts.includes(m);
  // Apple's order.
  return `${has("Control") ? "⌃" : ""}${has("Alt") ? "⌥" : ""}${has("Shift") ? "⇧" : ""}${has("Ctrl") ? "⌘" : ""}${ARROWS[key] ?? key}`;
}
const ARROWS: Record<string, string> = {
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
};

/** A built-in shortcut (its Windows keys) as text for this system. */
export const shortcutText = (keys: string): string => formatShortcut(ownKeys(keys));

/** The motion level in effect: Settings > Motion, which by default follows the system. */
export function motionLevel(): "full" | "reduced" | "off" {
  const set = globalThis.document?.documentElement.dataset.motion;
  if (set === "full" || set === "reduced" || set === "off") return set;
  try {
    return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "reduced" : "full";
  } catch {
    return "full";
  }
}

/** Transition duration: 0 when motion is reduced or off (those fades are not essential). */
export function motion(ms: number): number {
  return motionLevel() === "full" ? ms : 0;
}
