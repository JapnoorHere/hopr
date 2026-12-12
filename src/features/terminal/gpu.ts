/**
 * The GPU renderer of one terminal. Each costs graphics memory (a WebGL context and its glyph
 * atlas), so a terminal hidden for a while gives it back and takes it again when shown.
 */
import { WebglAddon } from "@xterm/addon-webgl";
import type { Terminal } from "@xterm/xterm";

/** How long a terminal stays hidden before it drops the GPU renderer. */
export const GPU_RELEASE_MS = 15_000;

/** xterm's own way to draw, which it has no public call for (it only draws on the next frame). */
interface Drawing {
  _core?: {
    _renderService?: { _renderer?: { value?: { renderRows(start: number, end: number): void } } };
  };
}

/** Draw every row now, in this frame, instead of on the next one. */
export function drawNow(t: Terminal) {
  const renderer = (t as unknown as Drawing)._core?._renderService?._renderer?.value;
  if (renderer) renderer.renderRows(0, t.rows - 1);
  else t.refresh(0, t.rows - 1);
}

export class GpuRenderer {
  #addon: WebglAddon | null = null;
  #sized: ResizeObserver | null = null;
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
      const canvases = () => [...(this.#term.element?.querySelectorAll("canvas") ?? [])];
      const before = new Set(canvases());
      addon.onContextLoss(() => {
        this.drop();
        this.#lost();
      });
      this.#term.loadAddon(addon);
      this.#addon = addon;
      this.#watch(canvases().find((c) => !before.has(c) && !c.className));
    } catch {
      // No WebGL2: the DOM renderer keeps working.
    }
  }

  /**
   * A canvas that changes size loses its picture, and xterm draws the new one a frame later: the
   * text blinks. With a scaled screen xterm even corrects the size by a pixel right before the
   * frame is shown. This observer comes after xterm's own, so the size is final: draw here.
   */
  #watch(canvas: HTMLCanvasElement | undefined) {
    if (!canvas) return;
    this.#sized = new ResizeObserver(() => {
      if (canvas.isConnected) drawNow(this.#term);
    });
    try {
      this.#sized.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      this.#sized.observe(canvas);
    }
  }

  drop() {
    this.#sized?.disconnect();
    this.#sized = null;
    const addon = this.#addon;
    this.#addon = null;
    addon?.dispose();
  }
}
