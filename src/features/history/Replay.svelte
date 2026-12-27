<script lang="ts">
import Leave from "$lib/ui/Leave.svelte";
import { toast } from "$lib/ui/toast.svelte";
import "@xterm/xterm/css/xterm.css";
import { Terminal } from "@xterm/xterm";
import { drawNow } from "$features/terminal/gpu";
import { prefs } from "$features/terminal/prefs.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { terminalTheme } from "$lib/design/palettes";
import { terminalColors } from "$lib/design/themes";
import { DownloadSimple, MagnifyingGlass, Pause, Play } from "$lib/icons";
import { commands, type ExportAs } from "$lib/ipc";
import { sink, springIn } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { type Cast, type CastEvent, findText, outputUntil, parseCast, squeezeIdle } from "./cast";
import { toGif } from "./gif";
import { history } from "./history.svelte";
import { type CommandMark, commandMarks } from "./marks";
import Timeline from "./Timeline.svelte";

let { name }: { name: string } = $props();

const SPEEDS = [0.5, 1, 2, 4, 8];
/** "Skip idle" caps pauses at this many seconds. */
const MAX_IDLE = 1;
/** Text stays readable in a theme other than the one it was recorded in. */
const MIN_CONTRAST = 4.5;
const FONT = { min: 7, max: 20 };
const [SHOW_LATER, SHOW_NOW] = ["\x1b[?2026h", "\x1b[?2026l"];
/** Back to an empty screen: main screen, modes, then the text and what scrolled away. A full
 *  reset (ESC c) would empty the picture at once, before the new one is there. */
const EMPTY = "\x1b[?1049l\x1b[!p\x1b[m\x1b[H\x1b[2J\x1b[3J";

let host: HTMLDivElement;
let stage: HTMLDivElement;
let marks = $state.raw<CommandMark[]>([]);
let exportOpen = $state(false);
/** How far making the picture is, while it is being made. */
let making = $state<number | null>(null);
let root: HTMLElement;
let cast = $state.raw<Cast | null>(null);
let error = $state<string | null>(null);
let notice = $state<string | null>(null);
let playing = $state(false);
let speed = $state(1);
let skipIdle = $state(true);
let pos = $state(0);
let query = $state("");
let term: Terminal | null = null;
let next = 0;
let frame = 0;
let last = 0;

const events = $derived<CastEvent[]>(
  cast ? (skipIdle ? squeezeIdle(cast.events, MAX_IDLE) : cast.events) : [],
);
const duration = $derived(events.at(-1)?.[0] ?? 0);
const ticks = $derived(
  marks.map((m) => ({ at: events[m.event]?.[0] ?? 0, command: m.command, exit: m.exit })),
);
const theme = $derived(terminalTheme(terminalColors(appearance.terminal)));
const fontFamily = `"${prefs.current.fontFamily}", "Google Sans Code Variable", ui-monospace, monospace`;

function clock(s: number): string {
  const t = Math.floor(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

function size() {
  return { cols: cast?.header.width ?? 80, rows: cast?.header.height ?? 24 };
}

/** Write every event up to `t` that hasn't been written yet. */
function writeUntil(t: number) {
  if (!term || seeking) return;
  let chunk = "";
  while (next < events.length) {
    const e = events[next];
    if (!e || e[0] > t) break;
    if (e[1] === "o") chunk += e[2];
    else if (e[1] === "r") {
      const m = /^(\d+)x(\d+)$/.exec(e[2]);
      if (m) {
        if (chunk) term.write(chunk);
        chunk = "";
        term.resize(Number(m[1]), Number(m[2]));
      }
    }
    next++;
  }
  if (chunk) term.write(chunk);
}

/** The whole recorded screen fits, as large as it can be. */
function fitFont() {
  const screen = host?.querySelector<HTMLElement>(".xterm-screen");
  if (!term || !screen?.clientWidth || !stage) return;
  const room = Math.min(
    (stage.clientWidth - 40) / screen.clientWidth,
    (stage.clientHeight - 40) / screen.clientHeight,
  );
  const size = Math.floor((term.options.fontSize ?? 14) * room * 2) / 2;
  const next = Math.min(FONT.max, Math.max(FONT.min, size));
  if (next !== term.options.fontSize) term.options.fontSize = next;
}

/** To the next (1) or previous (-1) command. */
function hop(dir: -1 | 1) {
  // Just past a mark, "previous" means the one before it.
  const to =
    dir > 0 ? ticks.find((x) => x.at > pos + 0.01) : ticks.filter((x) => x.at < pos - 0.7).at(-1);
  seek(to?.at ?? (dir > 0 ? duration : 0));
}

/** A jump is being written, and where to go after it: the last place asked for while it was. */
let seeking = false;
let wanted: number | null = null;

function seek(t: number) {
  if (!term) return;
  pos = Math.min(Math.max(0, t), duration);
  if (seeking) {
    wanted = pos;
    return;
  }
  const at = outputUntil(events, t, size());
  seeking = true;
  next = at.next;
  term.resize(at.cols, at.rows);
  // Cleared and filled in one go, shown when it is done (mode 2026): dragging along the time
  // line goes from picture to picture, with no empty screen in between.
  term.write(`${SHOW_LATER}${EMPTY}${SHOW_LATER}${at.text}${SHOW_NOW}`, () => {
    seeking = false;
    if (term) drawNow(term);
    if (wanted === null) return writeUntil(pos);
    const to = wanted;
    wanted = null;
    seek(to);
  });
}

function step(now: number) {
  const dt = (now - last) / 1000;
  last = now;
  pos = Math.min(duration, pos + dt * speed);
  writeUntil(pos);
  if (pos >= duration) {
    playing = false;
    return;
  }
  frame = requestAnimationFrame(step);
}

function play() {
  if (!cast) return;
  if (pos >= duration) seek(0);
  playing = true;
  last = performance.now();
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(step);
}

function pause() {
  playing = false;
  cancelAnimationFrame(frame);
}

function toggle() {
  if (playing) pause();
  else play();
}

function scrub(e: Event) {
  seek(Number((e.currentTarget as HTMLInputElement).value));
}

function setSkipIdle(on: boolean) {
  // Keep the same place in the recording on the new timeline.
  const index = next;
  skipIdle = on;
  pos = events[index - 1]?.[0] ?? 0;
}

function search(e: SubmitEvent) {
  e.preventDefault();
  const t = findText(events, query.trim(), pos);
  if (t === null) {
    notice = `“${query.trim()}” isn't in this recording`;
    return;
  }
  notice = null;
  pause();
  seek(t);
}

/** The whole recording as plain text (what the screen and scrollback would hold). */
function plainText(): Promise<string> {
  const c = cast;
  if (!c) return Promise.resolve("");
  const all = outputUntil(c.events, Number.POSITIVE_INFINITY, size());
  const headless = new Terminal({
    cols: all.cols,
    rows: all.rows,
    scrollback: 100_000,
    allowProposedApi: true,
  });
  return new Promise((resolve) => {
    headless.write(all.text, () => {
      const buf = headless.buffer.active;
      const lines: string[] = [];
      for (let i = 0; i < buf.length; i++)
        lines.push(buf.getLine(i)?.translateToString(true) ?? "");
      headless.dispose();
      resolve(`${lines.join("\n").trimEnd()}\n`);
    });
  });
}

async function picture(): Promise<string | null> {
  making = 0;
  try {
    const bytes = await toGif(events, {
      size: size(),
      theme,
      fontFamily,
      speed,
      onprogress: (done) => {
        if (making === null || !term) return false;
        making = done;
        return true;
      },
    });
    if (!bytes) return null;
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  } finally {
    making = null;
  }
}

async function exportAs(kind: "cast" | "text" | "gif") {
  exportOpen = false;
  pause();
  let content: ExportAs = { kind: "cast" };
  if (kind === "text") content = { kind, data: await plainText() };
  if (kind === "gif") {
    const data = await picture().catch((e) => {
      toast.error(e instanceof Error ? e.message : String(e));
      return null;
    });
    if (!data) return;
    content = { kind, data };
  }
  const r = wrap(await commands.recordingExport(name, content));
  if (!r.ok) toast.error(r.error.message);
  else if (r.data) toast.success(`Saved to ${r.data}`);
}

function close() {
  pause();
  history.replaying = null;
}

function onKey(e: KeyboardEvent) {
  if ((e.target as HTMLElement).closest("input:not([type=range]), select, [role=menu]")) return;
  // Escape is handled by the app (it closes the replay before any drawer).
  if (e.key === " ") {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    toggle();
  } else if (e.key === "ArrowRight") seek(pos + 5);
  else if (e.key === "ArrowLeft") seek(pos - 5);
  else if (e.key === "]") hop(1);
  else if (e.key === "[") hop(-1);
  else if (e.key === ">" || e.key === "<") {
    const i = SPEEDS.indexOf(speed) + (e.key === ">" ? 1 : -1);
    speed = SPEEDS[i] ?? speed;
  }
}

$effect(() => {
  let disposed = false;
  const fitting = new ResizeObserver(() => fitFont());
  (async () => {
    const r = wrap(await commands.recordingRead(name));
    if (disposed) return;
    if (!r.ok) {
      error = r.error.message;
      return;
    }
    try {
      cast = parseCast(r.data);
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      return;
    }
    const p = prefs.current;
    term = new Terminal({
      cols: cast.header.width,
      rows: cast.header.height,
      fontFamily,
      fontSize: p.fontSize,
      lineHeight: p.lineHeight,
      scrollback: 10_000,
      disableStdin: true,
      cursorBlink: false,
      allowProposedApi: true,
      theme,
      minimumContrastRatio: MIN_CONTRAST,
    });
    term.open(host);
    fitFont();
    fitting.observe(stage);
    void commandMarks(cast).then((m) => {
      if (!disposed) marks = m;
    });
    // Take focus from the terminal underneath, so keys (Space, Esc) reach the player.
    root.focus();
    history.playerText = () => {
      const buf = term?.buffer.active;
      if (!buf) return "";
      const lines: string[] = [];
      for (let i = 0; i < buf.length; i++)
        lines.push(buf.getLine(i)?.translateToString(true) ?? "");
      return lines.join("\n").trimEnd();
    };
    seek(0);
    play();
  })();
  return () => {
    disposed = true;
    fitting.disconnect();
    cancelAnimationFrame(frame);
    term?.dispose();
    term = null;
    history.playerText = null;
    history.player = null;
  };
});

$effect(() => {
  const colors = theme;
  if (cast && term) term.options.theme = colors;
});

// Mirror the player for the dev E2E hooks.
$effect(() => {
  history.player = { pos, duration, playing, speed };
});
</script>

<svelte:window onkeydown={onKey} />

<section
  class="replay"
  aria-label="Replay"
  tabindex="-1"
  bind:this={root}
  in:springIn={{ y: 18, scale: 0.96 }}
  out:sink={{ y: 10, scale: 0.97, duration: 160 }}
>
  <header>
    <Leave label="Back" onclick={close} />
    <h1>{cast?.header.title ?? name}</h1>
    <form onsubmit={search}>
      <MagnifyingGlass size={18} />
      <input class="input" bind:value={query} placeholder="Find in recording" aria-label="Search recording" oninput={() => (notice = null)} />
    </form>
    <Menu label="Save a copy" open={exportOpen} onopenchange={(o) => (exportOpen = o)} width="250px" floating>
      {#snippet trigger(props)}
        <button type="button" class="btn-secondary" disabled={!cast || making !== null} {...props}><DownloadSimple size={18} /> Save as…</button>
      {/snippet}
      <button type="button" role="menuitem" class="menu-item" onclick={() => exportAs("gif")}>Animated picture (GIF)</button>
      <button type="button" role="menuitem" class="menu-item" onclick={() => exportAs("text")}>Text</button>
      <button type="button" role="menuitem" class="menu-item" onclick={() => exportAs("cast")}>Recording (asciicast)</button>
    </Menu>
  </header>
  {#if error}<p class="note bad" role="alert">{error}</p>{/if}
  {#if notice}<p class="note" role="status">{notice}</p>{/if}
  <div class="stage" bind:this={stage}><div class="frame" class:ready={!!cast} bind:this={host}></div></div>
  {#if making !== null}
    <div class="making" role="status">
      <span class="tabular">Making the picture… {Math.round(making * 100)}%</span>
      <progress max="1" value={making}></progress>
      <button type="button" class="btn-ghost" onclick={() => (making = null)}>Cancel</button>
    </div>
  {/if}
  <footer>
    <IconButton label={playing ? "Pause" : "Play"} shortcut="Space" size={36} tip="top" disabled={!cast} onclick={toggle}>
      {#if playing}<Pause size={20} weight="fill" />{:else}<Play size={20} weight="fill" />{/if}
    </IconButton>
    <span class="tabular time" aria-label="Time">{clock(pos)} / {clock(duration)}</span>
    <Timeline {pos} {duration} {ticks} onseek={seek} />
    <select class="input speed" bind:value={speed} aria-label="Speed">
      {#each SPEEDS as s (s)}<option value={s}>{s}×</option>{/each}
    </select>
    <label class="skip">
      <input type="checkbox" checked={skipIdle} onchange={(e) => setSkipIdle(e.currentTarget.checked)} />
      Skip pauses
    </label>
  </footer>
</section>

<style>
  .replay {
    position: absolute;
    inset: 0;
    z-index: 26;
    display: flex;
    flex-direction: column;
    font-size: 14px;
    color: var(--text-muted);
    background: var(--bg);
    border-radius: inherit;
    outline: none;
  }
  header,
  footer {
    display: flex;
    flex-shrink: 0;
    gap: 10px;
    align-items: center;
  }
  header {
    min-height: calc(var(--head) + 4px);
    padding: 0 calc(var(--wc, 0px) + 12px) 0 calc(var(--wl, 0px) + 16px);
  }
  /* The player's own bar floats under the picture. */
  footer {
    flex-wrap: wrap;
    padding: 10px 14px 10px 18px;
    margin: 0 20px 16px;
    background: var(--surface-2);
    border-radius: 28px;
  }
  h1 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 20px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  form {
    position: relative;
    flex: 0 1 220px;
  }
  form :global(svg) {
    position: absolute;
    top: 50%;
    left: 14px;
    translate: 0 -50%;
  }
  form input {
    width: 100%;
    padding-left: 40px;
    border-radius: 999px;
  }
  .stage {
    display: grid;
    flex: 1;
    min-height: 0;
    padding: 12px;
    overflow: auto;
    place-items: center;
  }
  .frame {
    width: max-content;
  }
  .frame.ready {
    padding: 14px;
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
  }
  .note {
    padding: 8px 28px;
  }
  .bad {
    color: var(--danger);
  }
  .making {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 6px 28px;
  }
  .making progress {
    flex: 1;
    accent-color: var(--inverse);
  }
  .time {
    min-width: 84px;
  }
  .speed {
    width: 78px;
  }
  .skip {
    display: flex;
    gap: 6px;
    align-items: center;
    cursor: pointer;
  }
</style>
