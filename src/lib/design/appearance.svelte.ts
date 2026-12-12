import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { inTauri } from "$lib/ipc";
import {
  type Appearance,
  activeSpec,
  applyAppearance,
  loadAppearance,
  saveAppearance,
  systemPrefersDark,
} from "./theme";
import { terminalSpec, themeTokens } from "./themes";

/** The two looks are not in the same colours. */
const differs = (a: Appearance, b: Appearance) =>
  a.theme !== b.theme ||
  a.mode !== b.mode ||
  a.black !== b.black ||
  a.safe !== b.safe ||
  a.contrast !== b.contrast;

/** How Hopsh looks: one look for every window and every profile. */
class AppearanceStore {
  current = $state<Appearance>(loadAppearance());
  /** The system is in dark mode (for looks that follow it). */
  systemDark = $state(systemPrefersDark());
  /** The theme in use, and its tokens: computed, so readers never wait on the DOM. */
  spec = $derived(activeSpec(this.current, this.systemDark));
  tokens = $derived(themeTokens(this.spec));
  /** The colours of terminals that don't have their own. */
  terminal = $derived(terminalSpec(this.current.terminal, this.spec));

  init() {
    // Read again: the open profile's storage scope is set by now.
    this.reload();
    globalThis.addEventListener?.(
      "pointerdown",
      (e) => {
        this.#press = { x: e.clientX, y: e.clientY, at: performance.now() };
      },
      { capture: true, passive: true },
    );
    // "System" motion follows Windows' animation setting live.
    try {
      globalThis
        .matchMedia?.("(prefers-reduced-motion: reduce)")
        .addEventListener("change", () => applyAppearance(this.current));
      globalThis.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
        this.systemDark = e.matches;
        if (this.current.mode === "system") this.#show(this.current, true);
      });
    } catch {
      // No matchMedia (tests): the setting is read once.
    }
  }

  /** Read the saved look and apply it (at start, and when another window changed it). */
  reload() {
    this.#show(loadAppearance());
  }

  update(patch: Partial<Appearance>) {
    const next = { ...this.current, ...patch };
    saveAppearance(next);
    this.#show(next);
  }

  #show(next: Appearance, themeChanged = differs(next, this.current)) {
    this.current = next;
    const apply = () => {
      const root = globalThis.document?.documentElement;
      // Colours that ease into place would arrive after the rest of the theme.
      if (themeChanged && root) root.dataset.still = "";
      applyAppearance(this.current);
      if (!themeChanged || !root) return;
      getComputedStyle(root).getPropertyValue("--bg");
      setTimeout(() => delete root.dataset.still, 60);
    };
    // A new theme cross-fades the whole window instead of flashing (View Transitions).
    const doc = globalThis.document as
      | (Document & { startViewTransition?: (cb: () => void) => { finished: Promise<unknown> } })
      | undefined;
    if (themeChanged && doc?.startViewTransition && doc.documentElement.dataset.motion !== "off") {
      this.#spread(doc.documentElement);
      const change = doc.startViewTransition(apply);
      const root = doc.documentElement;
      void change.finished.catch(() => {}).then(() => delete root.dataset.spread);
    } else {
      apply();
    }
    void this.#windowTheme();
  }

  /** Where the pointer last pressed, and when: a theme picked there spreads from it. */
  #press = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY };
  #spread(root: HTMLElement) {
    const { x, y, at } = this.#press;
    if (root.dataset.motion !== "full" || performance.now() - at > 700) return;
    root.style.setProperty("--spread-x", `${x}px`);
    root.style.setProperty("--spread-y", `${y}px`);
    root.dataset.spread = "";
  }

  /**
   * Match the window to the theme: its frame to light or dark, and the colour Windows fills
   * new room with until the page has drawn there (a window that grows would flash).
   */
  async #windowTheme() {
    if (!inTauri) return;
    try {
      const win = getCurrentWebviewWindow();
      // Following the system: hand the choice back to it, and hear when it changes.
      if (this.current.mode === "system") {
        await win.setTheme(null);
        this.systemDark = systemPrefersDark();
        applyAppearance(this.current);
      } else {
        await win.setTheme(this.tokens.scheme === "light" ? "light" : "dark");
      }
      await win.setBackgroundColor(this.spec.bg as `#${string}`);
    } catch {
      // Older Windows: the frame keeps its default.
    }
  }
}

export const appearance = new AppearanceStore();
