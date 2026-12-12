/** Full screen of the current Hopsh window: its state, its key, and the switch. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { flushSync } from "svelte";
import { commands, inTauri } from "./ipc";
import { matches, shortcuts } from "./shortcuts";
import { toast } from "./ui/toast.svelte";

/** A window that already had the size of the screen never says it changed. */
const NO_RESIZE_MS = 200;

class FullScreen {
  on = $state(false);
  #busy = false;

  listen() {
    if (!inTauri) return;
    const win = getCurrentWindow();
    // Windows can end it too, for instance when the window is snapped to a side.
    const refresh = () => void this.#sync().catch(() => undefined);
    refresh();
    void win.onResized(refresh).catch(() => undefined);
    void win.onFocusChanged(refresh).catch(() => undefined);
    window.addEventListener("keydown", this.#onKey, true);
  }

  async #sync() {
    if (this.#busy) return;
    const on = await commands.windowIsFullScreen();
    if (!this.#busy) this.on = on;
  }

  #onKey = (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest("[data-shortcut-recorder]")) return;
    const command = shortcuts.get("view.fullscreen");
    const keys = command ? shortcuts.keysOf(command) : ["F11"];
    if (!keys.some((key) => matches(event, key))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) void this.toggle();
  };

  async toggle() {
    if (!inTauri || this.#busy) return;
    this.#busy = true;
    const next = !this.on;
    // The layout changes in the very frame that has the new size, so neither shows alone.
    let stop = () => {};
    const resized = new Promise<void>((done) => {
      const apply = () => {
        stop();
        flushSync(() => (this.on = next));
        done();
      };
      const timer = setTimeout(apply, NO_RESIZE_MS);
      stop = () => {
        clearTimeout(timer);
        window.removeEventListener("resize", apply, true);
      };
      window.addEventListener("resize", apply, true);
    });
    try {
      const r = await commands.windowSetFullScreen(next);
      if (r.status === "error") throw new Error(r.error.message);
      await resized;
    } catch {
      stop();
      toast.error("Could not change full screen");
    } finally {
      this.#busy = false;
      await this.#sync().catch(() => undefined);
    }
  }
}

export const fullscreen = new FullScreen();
