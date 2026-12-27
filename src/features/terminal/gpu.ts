/**
 * The GPU renderer of one terminal. Each costs graphics memory (a WebGL context and its glyph
 * atlas), so a terminal hidden for a while gives it back and takes it again when shown.
 */
import { WebglAddon } from "@xterm/addon-webgl";
import type { Terminal } from "@xterm/xterm";
import { system } from "$lib/platform";
import { prefs } from "./prefs.svelte";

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

/** How long a real graphics card may take for the picture below; a processor needs far longer. */
const SLOW_MS = 40;

/** Whether drawing with WebGL is really done by a graphics card. On Linux without a driver for it
 *  the processor pretends to be one, many times slower than drawing plain text. The engine hides
 *  which one it is, so a small heavy picture is timed. Asked once per window. */
let real: boolean | null = null;
export function hasGraphicsCard(): boolean {
  real ??= system !== "linux" || fastEnough();
  return real;
}

function fastEnough(): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const gl = canvas.getContext("webgl2");
  if (!gl) return false;
  try {
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    if (/llvmpipe|softpipe|swrast|swiftshader|software/i.test(name)) return false;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return false;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const pixel = new Uint8Array(4);
    // Reading a pixel back waits until the picture is really done.
    const draw = () => {
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    };
    draw(); // The first one also compiles.
    const start = performance.now();
    draw();
    return performance.now() - start < SLOW_MS;
  } finally {
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** One triangle over everything. */
const VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
out vec4 color;
void main() {
  float v = gl_FragCoord.x * 0.001;
  for (int i = 0; i < 100; i++) v = fract(sin(v * 12.9898 + gl_FragCoord.y) * 43758.5453);
  color = vec4(v);
}`;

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
    const want = prefs.current.gpu;
    if (this.#addon || want === "off" || (want === "auto" && !hasGraphicsCard())) return;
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
