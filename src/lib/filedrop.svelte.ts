/**
 * Files dragged in from the system. The web view reports one drop for the whole window; this
 * hands it to the element under the pointer, so files only go where they were dropped.
 */
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { inTauri } from "./ipc";
import { elementUnder } from "./under";

export interface DropZone {
  /** `x` and `y` are in the window (CSS pixels). */
  ondrop: (paths: string[], x: number, y: number) => void;
  /** Whether it takes files right now. */
  accepts?: () => boolean;
}

class FileDrop {
  /** The zone under the pointer while files are dragged over the window. */
  over = $state.raw<HTMLElement | null>(null);
  count = $state(0);
  x = $state(0);
  y = $state(0);
  #zones = new Map<HTMLElement, () => DropZone>();
  #listening = false;

  /** Svelte action: `<div use:fileDrop.zone={() => ({ ondrop })}>`. */
  zone = (node: HTMLElement, options: () => DropZone) => {
    this.#zones.set(node, options);
    void this.#listen();
    return {
      destroy: () => {
        this.#zones.delete(node);
        if (this.over === node) this.over = null;
      },
    };
  };

  #at(x: number, y: number): HTMLElement | null {
    // The innermost zone wins (a file list inside a panel).
    for (let el = elementUnder(x, y); el; el = el.parentElement) {
      const zone = el instanceof HTMLElement ? this.#zones.get(el) : undefined;
      if (zone && (zone().accepts?.() ?? true)) return el as HTMLElement;
    }
    return null;
  }

  async #listen() {
    if (this.#listening || !inTauri) return;
    this.#listening = true;
    await getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      if (p.type === "leave") {
        this.over = null;
        return;
      }
      this.x = p.position.x / devicePixelRatio;
      this.y = p.position.y / devicePixelRatio;
      if (p.type === "enter") this.count = p.paths.length;
      const target = this.#at(this.x, this.y);
      if (p.type !== "drop") {
        this.over = target;
        return;
      }
      this.over = null;
      if (target) this.#zones.get(target)?.().ondrop(p.paths, this.x, this.y);
    });
  }
}

export const fileDrop = new FileDrop();
