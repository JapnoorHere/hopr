/** Native fullscreen state and keyboard handling for the current Hopr window. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { inTauri } from "./ipc";
import { matches, shortcuts } from "./shortcuts";
import { toast } from "./ui/toast.svelte";

class FullScreen {
  on = $state(false);
  #busy = false;
  #restoreMaximized = false;
  #revision = 0;

  listen() {
    if (!inTauri) return;
    const win = getCurrentWindow();
    const sync = async () => {
      if (this.#busy) return;
      const revision = ++this.#revision;
      const on = await win.isFullscreen();
      if (revision !== this.#revision) return;
      if (this.on && !on) this.#restoreMaximized = false;
      this.on = on;
    };
    const refresh = () => void sync().catch(() => undefined);
    refresh();
    void win.onResized(refresh).catch(() => undefined);
    void win.onFocusChanged(refresh).catch(() => undefined);
    window.addEventListener("keydown", this.#onKey, true);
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
    const win = getCurrentWindow();
    this.#busy = true;
    this.#revision++;
    try {
      const next = !(await win.isFullscreen());
      // On Windows, Tao reserves taskbar space for maximized frameless windows even
      // after entering fullscreen. Leave maximized mode before asking for monitor bounds.
      if (next && /Windows/.test(navigator.userAgent) && (await win.isMaximized())) {
        await win.toggleMaximize();
        this.#restoreMaximized = true;
      }
      await win.setFullscreen(next);
      this.on = await win.isFullscreen();
      if (!this.on && this.#restoreMaximized) {
        await win.toggleMaximize();
        this.#restoreMaximized = false;
      }
    } catch {
      if (this.#restoreMaximized && !(await win.isFullscreen().catch(() => true))) {
        this.#restoreMaximized = false;
        if (!(await win.isMaximized().catch(() => true))) {
          await win.toggleMaximize().catch(() => undefined);
        }
      }
      toast.error("Could not change fullscreen mode");
    } finally {
      this.#busy = false;
    }
  }
}

export const fullscreen = new FullScreen();
