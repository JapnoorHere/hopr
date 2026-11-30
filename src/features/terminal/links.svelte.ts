/** Links in a terminal: what is under the pointer, and opening one. */
import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri } from "$lib/ipc";
import { isMac } from "$lib/platform";

export function followLink(uri: string) {
  if (!/^https?:\/\//i.test(uri)) return;
  if (inTauri) void openUrl(uri);
  else window.open(uri, "_blank", "noopener");
}

export class Links {
  /** The link under the pointer: named links (OSC 8) can hide where they go, so it is shown. */
  at = $state.raw<{ uri: string; x: number; y: number } | null>(null);
  readonly #host: () => HTMLElement;

  constructor(host: () => HTMLElement) {
    this.#host = host;
  }

  /** Links open on Ctrl/Cmd+click only, so plain clicks still select text. */
  activate = (e: MouseEvent, uri: string) => {
    if (isMac ? e.metaKey : e.ctrlKey) followLink(uri);
  };

  hover = (e: MouseEvent, uri: string) => {
    const r = this.#host().getBoundingClientRect();
    this.at = { uri, x: e.clientX - r.left, y: e.clientY - r.top };
  };

  leave = () => {
    this.at = null;
  };

  /** The web address under the pointer, for the right-click menu. */
  get web(): string | null {
    return this.at && /^https?:/i.test(this.at.uri) ? this.at.uri : null;
  }
}
