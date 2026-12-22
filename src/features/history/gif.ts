/** A recording as an animated picture, drawn from a terminal nobody sees. */
import { type IBufferCell, type ITheme, Terminal } from "@xterm/xterm";
import { contrast } from "$lib/design/palettes";
import type { CastEvent } from "./cast";

const FONT_SIZE = 14;
const PAD = 10;
const MIN_CONTRAST = 2;
/** Pictures per second at most; browsers slow down anything much faster. */
const FPS = 12;
/** Longer recordings would take minutes and hundreds of megabytes. */
export const MAX_FRAMES = 1200;
/** How long the end stays before it starts over. */
const HOLD_MS = 2500;
const RESIZE = /^(\d+)x(\d+)$/;

const ANSI = [
  "black",
  "red",
  "green",
  "yellow",
  "blue",
  "magenta",
  "cyan",
  "white",
  "brightBlack",
  "brightRed",
  "brightGreen",
  "brightYellow",
  "brightBlue",
  "brightMagenta",
  "brightCyan",
  "brightWhite",
] as const satisfies readonly (keyof ITheme)[];

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

/** Colour `n` of the 256: the theme's sixteen, the 6×6×6 cube, then greys. */
export function paletteColor(n: number, theme: ITheme): string {
  const name = ANSI[n];
  if (name) return theme[name] ?? theme.foreground ?? "";
  if (n >= 232) return hex((8 + (n - 232) * 10) * 0x010101);
  const step = (v: number) => (v ? 55 + v * 40 : 0);
  const i = n - 16;
  return hex((step(Math.floor(i / 36)) << 16) | (step(Math.floor(i / 6) % 6) << 8) | step(i % 6));
}

/** The moments to draw: each change, no closer together than `1 / FPS` at `speed`. */
export function frameTimes(events: CastEvent[], speed: number): number[] {
  const gap = speed / FPS;
  const out: number[] = [];
  for (const [t, kind] of events) {
    if (kind !== "o" && kind !== "r") continue;
    const last = out.at(-1);
    if (last === undefined || t > last) out.push(last === undefined ? t : Math.max(t, last + gap));
  }
  return out;
}

interface Options {
  size: { cols: number; rows: number };
  theme: ITheme;
  fontFamily: string;
  speed: number;
  /** Hears how far it is (0 to 1); return false to stop. */
  onprogress: (done: number) => boolean;
}

/** The picture's bytes, or null when stopped. */
export async function toGif(events: CastEvent[], o: Options): Promise<Uint8Array | null> {
  const { GIFEncoder, applyPalette, quantize } = await import("gifenc");
  const { cols, rows } = o.size;
  const t = new Terminal({ cols, rows, scrollback: 0, allowProposedApi: true });
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This computer can't draw the picture");
  const font = (bold: boolean, italic: boolean) =>
    `${italic ? "italic " : ""}${bold ? "600 " : ""}${FONT_SIZE}px ${o.fontFamily}`;
  ctx.font = font(false, false);
  const w = Math.round(ctx.measureText("M").width);
  const h = Math.round(FONT_SIZE * 1.3);
  canvas.width = cols * w + PAD * 2;
  canvas.height = rows * h + PAD * 2;

  const color = (c: IBufferCell, fg: boolean): string | undefined => {
    if (fg ? c.isFgDefault() : c.isBgDefault()) return fg ? o.theme.foreground : o.theme.background;
    const n = fg ? c.getFgColor() : c.getBgColor();
    return (fg ? c.isFgRGB() : c.isBgRGB()) ? hex(n) : paletteColor(n, o.theme);
  };
  const draw = () => {
    ctx.textBaseline = "middle";
    ctx.fillStyle = o.theme.background ?? "";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const buf = t.buffer.active;
    for (let y = 0; y < Math.min(rows, t.rows); y++) {
      const line = buf.getLine(buf.baseY + y);
      for (let x = 0; line && x < Math.min(cols, t.cols); x++) {
        const c = line.getCell(x);
        const wide = c?.getWidth() ?? 0;
        if (!c || !wide) continue;
        const swap = !!c.isInverse();
        const back = color(c, swap);
        const [px, py] = [PAD + x * w, PAD + y * h];
        if (swap || !c.isBgDefault()) {
          ctx.fillStyle = back ?? "";
          ctx.fillRect(px, py, w * wide, h);
        }
        const text = c.getChars();
        if (!text.trim() || c.isInvisible()) continue;
        const ink = color(c, !swap);
        // Recorded in another theme, a colour can vanish in this one.
        const seen = ink && contrast(ink, back ?? o.theme.background ?? ink) >= MIN_CONTRAST;
        ctx.fillStyle = (seen ? ink : o.theme.foreground) ?? "";
        ctx.globalAlpha = c.isDim() ? 0.6 : 1;
        ctx.font = font(!!c.isBold(), !!c.isItalic());
        ctx.fillText(text, px, py + h / 2);
        if (c.isUnderline()) ctx.fillRect(px, py + h - 2, w * wide, 1);
        ctx.globalAlpha = 1;
      }
    }
    ctx.fillStyle = o.theme.foreground ?? "";
    ctx.globalAlpha = 0.6;
    ctx.fillRect(PAD + buf.cursorX * w, PAD + buf.cursorY * h, 2, h);
    ctx.globalAlpha = 1;
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  };

  const times = frameTimes(events, o.speed).slice(0, MAX_FRAMES);
  const gif = GIFEncoder();
  let next = 0;
  try {
    for (const [i, at] of times.entries()) {
      let chunk = "";
      for (; next < events.length; next++) {
        const e = events[next];
        if (!e || e[0] > at) break;
        const m = e[1] === "r" ? RESIZE.exec(e[2]) : null;
        if (m) {
          await new Promise<void>((r) => t.write(chunk, r));
          chunk = "";
          t.resize(Number(m[1]), Number(m[2]));
        } else if (e[1] === "o") chunk += e[2];
      }
      await new Promise<void>((r) => t.write(chunk, r));
      const pixels = draw();
      const palette = quantize(pixels, 64, { format: "rgb444" });
      const until = times[i + 1];
      gif.writeFrame(applyPalette(pixels, palette, "rgb444"), canvas.width, canvas.height, {
        palette,
        delay: until === undefined ? HOLD_MS : Math.max(20, ((until - at) / o.speed) * 1000),
      });
      if (!o.onprogress((i + 1) / times.length)) return null;
      // Keep the window alive between pictures.
      if (i % 4 === 3) await new Promise((r) => setTimeout(r));
    }
    gif.finish();
    return gif.bytes();
  } finally {
    t.dispose();
  }
}
