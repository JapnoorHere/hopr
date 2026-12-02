/** Window-level UI state: which section or panel is open, and whether it fills the page. */

export type DrawerId =
  | "settings"
  | "keys"
  | "import"
  | "files"
  | "history"
  | "tunnels"
  | "snippets";

/** Sections that can fill the page; the others are always a panel or a dialog. */
const PAGES: ReadonlySet<DrawerId> = new Set([
  "files",
  "tunnels",
  "snippets",
  "history",
  "keys",
  "settings",
]);

class ShellState {
  #drawer = $state<DrawerId | null>(null);
  /** The open section fills the page instead of docking beside the content. */
  wide = $state(false);
  /** Something is on screen that a section should open beside, not over: a terminal it works
   *  with, or a form being filled in. The app keeps this up to date. */
  beside = $state(false);
  /** The open drawer was opened over the host editor, so it sits on top and Esc closes it first. */
  overEditor = $state(false);
  /** Which Keys panel to show the next time the Keys drawer opens. */
  keysIntent = $state<"list" | "generate" | "import">("list");

  /** The panel about the terminal in front is open. */
  details = $state(false);

  /** Settings opens on this section (then it is cleared). */
  settingsSection = $state<string | null>(null);

  get drawer(): DrawerId | null {
    return this.#drawer;
  }

  /** Opening a section picks its place: beside a terminal or a form, else the whole page. */
  set drawer(id: DrawerId | null) {
    if (id !== this.#drawer)
      this.wide = id !== null && PAGES.has(id) && (id === "settings" || !this.beside);
    this.#drawer = id;
  }

  /** The section filling the page, if any. */
  get page(): DrawerId | null {
    return this.wide ? this.#drawer : null;
  }

  /** The sidebar: a section always opens as a page. */
  openPage(id: DrawerId) {
    this.#drawer = id;
    this.wide = PAGES.has(id);
  }

  /** Back to the tabs: a page closes, a docked panel stays. */
  leavePage() {
    if (this.wide) this.drawer = null;
  }

  openSettings(section: string | null = null) {
    this.settingsSection = section;
    this.drawer = "settings";
  }

  toggle(id: DrawerId) {
    this.drawer = this.drawer === id ? null : id;
  }

  /** Open the Keys drawer straight on its list, Generate or Import panel. */
  openKeys(mode: "list" | "generate" | "import" = "list") {
    this.keysIntent = mode;
    this.drawer = "keys";
  }

  close() {
    this.drawer = null;
  }

  /** Esc handler: closes the open drawer. */
  closeTop(): boolean {
    if (this.drawer) {
      this.drawer = null;
      return true;
    }
    return false;
  }
}

export const shell = new ShellState();
