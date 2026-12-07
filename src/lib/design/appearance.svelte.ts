import { getCurrentWindow } from "@tauri-apps/api/window";
import { setThemedWindowIcon } from "$lib/icons/window-icon";
import { inTauri } from "$lib/ipc";
import {
  type Appearance,
  activeSpec,
  applyAppearance,
  loadAppAppearance,
  loadAppearance,
  profileHasOwn,
  saveAppAppearance,
  saveAppearance,
  setProfileOwn,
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

/** Whose look Settings is changing: Hopr's, or the open profile's. */
export type LookTarget = "app" | "profile";

/**
 * How this window looks. Hopr has its own look (the app theme); each profile follows it unless
 * it has its own. The profile picker and the quick terminal always show Hopr's.
 */
class AppearanceStore {
  /** What this window shows. */
  current = $state<Appearance>(loadAppearance());
  /** Hopr's look. */
  app = $state<Appearance>(loadAppearance());
  /** The open profile's look: its own, or Hopr's when it follows it. */
  profile = $state<Appearance>(loadAppearance());
  /** The open profile has its own look. */
  own = $state(false);
  /** This window shows Hopr's look whatever the profile (quick terminal, profile picker). */
  appOnly = $state(false);
  /** Whose look Settings is changing (the window previews it). */
  editing = $state<LookTarget>("app");
  /** The system is in dark mode (for looks that follow it). */
  systemDark = $state(systemPrefersDark());
  /** The theme in use, and its tokens: computed, so readers never wait on the DOM. */
  spec = $derived(activeSpec(this.current, this.systemDark));
  tokens = $derived(themeTokens(this.spec));
  /** The colours of terminals that don't have their own. */
  terminal = $derived(terminalSpec(this.current.terminal, this.spec));
  /** Hopr's theme (the "Same as Hopr" card shows it). */
  appSpec = $derived(activeSpec(this.app, this.systemDark));
  /** The open profile's theme (its picker tile shows it). */
  profileSpec = $derived(activeSpec(this.profile, this.systemDark));
  /** Changes go to Hopr's look (else to this profile's own). */
  editsApp = $derived(this.appOnly || this.editing === "app");

  init(appOnly = false) {
    this.appOnly = appOnly;
    // Read again: the open profile's storage scope is set by now.
    this.reload();
    this.resetEditing();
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

  /** Read the saved looks and apply (at start, and when another window changed them). */
  reload() {
    this.own = profileHasOwn();
    this.app = loadAppAppearance();
    this.profile = this.own ? loadAppearance() : this.app;
    this.#show(this.editsApp ? this.app : this.profile);
  }

  /** Show Hopr's look in this window (the profile picker is up), or the profile's again. */
  setAppOnly(on: boolean) {
    if (on === this.appOnly) return;
    this.appOnly = on;
    this.reload();
  }

  /** Change (and preview) Hopr's look or the profile's. */
  setEditing(target: LookTarget) {
    this.editing = target;
    this.#show(this.editsApp ? this.app : this.profile);
  }

  /** Back to the profile's own look being the one shown (Settings closed). */
  resetEditing() {
    this.setEditing(this.own ? "profile" : "app");
  }

  /** The profile follows Hopr's look again ("Same as Hopr"). */
  followApp() {
    setProfileOwn(false);
    this.reload();
  }

  update(patch: Partial<Appearance>) {
    const next = { ...this.current, ...patch };
    if (this.editsApp) {
      saveAppAppearance(next);
      this.app = next;
      if (!this.own) this.profile = next;
    } else {
      // Picking a look for the profile gives it its own.
      saveAppearance(next);
      if (!this.own) setProfileOwn(true);
      this.own = true;
      this.profile = next;
    }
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
    void setThemedWindowIcon(this.spec);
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

  /** Match the window frame to the theme's light or dark. */
  async #windowTheme() {
    if (!inTauri) return;
    try {
      const win = getCurrentWindow();
      // Following the system: hand the choice back to it, and hear when it changes.
      if (this.current.mode === "system") {
        await win.setTheme(null);
        this.systemDark = systemPrefersDark();
        applyAppearance(this.current);
        return;
      }
      const dark = this.tokens.scheme !== "light";
      await win.setTheme(dark ? "dark" : "light");
    } catch {
      // Older Windows: the frame keeps its default.
    }
  }
}

export const appearance = new AppearanceStore();
