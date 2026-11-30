/**
 * The GPU renderer of one terminal. Each costs graphics memory (a WebGL context and its glyph
 * atlas), so a terminal hidden for a while gives it back and takes it again when shown.
 */
import { WebglAddon } from "@xterm/addon-webgl";
import type { Terminal } from "@xterm/xterm";

/** How long a terminal stays hidden before it drops the GPU renderer. */
export const GPU_RELEASE_MS = 15_000;

export class GpuRenderer {
  #addon: WebglAddon | null = null;
  readonly #term: Terminal;
  /** Called when the GPU went away and the plain renderer, which starts blank, took over. */
  readonly #lost: () => void;

  constructor(term: Terminal, lost: () => void) {
    this.#term = term;
    this.#lost = lost;
  }

  use() {
    if (this.#addon) return;
    try {
      const addon = new WebglAddon();
      addon.onContextLoss(() => {
        this.drop();
        this.#lost();
      });
      this.#term.loadAddon(addon);
      this.#addon = addon;
    } catch {
      // No WebGL2: the DOM renderer keeps working.
    }
  }

  drop() {
    const addon = this.#addon;
    this.#addon = null;
    addon?.dispose();
  }
}
