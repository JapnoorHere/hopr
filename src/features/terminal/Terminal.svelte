<script lang="ts">
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";
import { FitAddon } from "@xterm/addon-fit";
import type { ImageAddon } from "@xterm/addon-image";
import { SerializeAddon } from "@xterm/addon-serialize";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { type ITerminalOptions, Terminal } from "@xterm/xterm";
import { untrack } from "svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import HistoryPicker from "$features/history/HistoryPicker.svelte";
import { history } from "$features/history/history.svelte";
import { shell as chrome } from "$features/shell/shell.state.svelte";
import SnippetPicker from "$features/snippets/SnippetPicker.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { searchHighlight } from "$lib/design/highlight";
import { INVISIBLE, terminalTheme } from "$lib/design/palettes";
import { isDark, terminalColors } from "$lib/design/themes";
import { motionLevel } from "$lib/platform";
import Kbd from "$lib/ui/Kbd.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { Assist } from "./assist.svelte";
import { beep } from "./bell";
import { lastLines } from "./buffer";
import { attachColorNews, type ColorNews } from "./colornews";
import { sessionSpec } from "./colors";
import { watchWindowsConsole } from "./conpty";
import DangerAsk from "./DangerAsk.svelte";
import FixBar from "./FixBar.svelte";
import { FastSearch } from "./fast-search";
import { attachGlideCursor, type GlideCursor } from "./glidecursor";
import { drawNow, GPU_RELEASE_MS, GpuRenderer } from "./gpu";
import { attachShellIntegration, type ShellIntegration } from "./integration";
import { attachKeys } from "./keys";
import LatestButton from "./LatestButton.svelte";
import LinkTip from "./LinkTip.svelte";
import { followLink, Links } from "./links.svelte";
import { MarkMode } from "./markmode.svelte";
import { clearKeys } from "./offers";
import { OutputColors } from "./outputcolors";
import PasteAsk from "./PasteAsk.svelte";
import { Pasting } from "./pasting.svelte";
import { Picking } from "./picking.svelte";
import type { TerminalPrefs } from "./prefs";
import { prefs } from "./prefs.svelte";
import SearchBar from "./SearchBar.svelte";
import SelectionBar from "./SelectionBar.svelte";
import SuggestList from "./SuggestList.svelte";
import { steady } from "./steady.svelte";
import { Suggesting } from "./suggesting.svelte";
import TerminalDrop from "./TerminalDrop.svelte";
import TerminalMenu from "./TerminalMenu.svelte";
import type { TerminalSession } from "./terminal-session.svelte";
import { cleanTitle } from "./title";
import { wheelZoom } from "./wheelzoom";

let {
  session,
  active,
  shown = true,
}: {
  session: TerminalSession;
  active: boolean;
  /** On screen (its tab in front, not behind a zoomed pane). */
  shown?: boolean;
} = $props();

/** This terminal's theme: the app's, or the one set for its shell. */
const spec = $derived(sessionSpec(session.target));

let host = $state() as HTMLDivElement;
let term = $state.raw<Terminal | null>(null);
let fitter = $state.raw<FitAddon | null>(null);
let search = $state.raw<FastSearch | null>(null);
let searching = $state(false);
let searchKey = $state(0);
let searchInitial = $state("");
/** The last search in this terminal, offered again on the next open. */
let lastQuery = "";
/** Most matches highlighted at once (the count still covers the whole scrollback). */
const HIGHLIGHT_LIMIT = 2000;
let shellMarks = $state.raw<ShellIntegration | null>(null);
let assist = $state.raw<Assist | null>(null);
let flash = $state(false);
let mark = $state.raw<MarkMode | null>(null);
/** The right-click menu, and what was under the pointer. */
let menu = $state<{ x: number; y: number; hasSelection: boolean; link: string | null } | null>(
  null,
);
/** The gliding cursor layer, while it is on (terminal revamp T3). */
let glide: GlideCursor | null = null;
/** Tells programs that ask when the colours change. */
let news = $state.raw<ColorNews | null>(null);
const encoder = new TextEncoder();
const links = new Links(() => host);
const pasting = new Pasting(
  () => term,
  () => session,
);
const picking = new Picking(
  () => term,
  () => host,
  () => session,
);
/** Put a command on the line instead of what is typed there, and run it if asked. False: no
 *  shell waits for one. */
function place(command: string, run: boolean): boolean {
  const [t, shell] = [term, shellMarks];
  if (!t || !shell?.waiting()) return false;
  const typing = shell.typing();
  // Several lines are being typed: they can't be put aside.
  if (!typing && session.integrated) return false;
  const typed = typing?.text ?? "";
  const after = shell.after();
  const lines = command.includes("\n");
  if (!lines && !after && command.startsWith(typed)) {
    if (command.length > typed.length) t.input(command.slice(typed.length));
  } else {
    const keys = clearKeys([...typed].length, [...after].length);
    if (keys) t.input(keys);
    if (lines) t.paste(command);
    else t.input(command);
  }
  const go = () => setTimeout(() => term?.input("\r"), 60);
  if (run && !assist?.asks(command, go)) go();
  return true;
}
const suggesting = new Suggesting({
  term: () => term,
  shell: () => shellMarks,
  session: () => session,
  spot: picking.spot,
  take: (command) => place(command, false),
});
const onZoomWheel = wheelZoom(
  () => prefs.current.wheelZoom,
  (step) => prefs.zoom(step),
);

function options(p: TerminalPrefs): ITerminalOptions {
  return {
    fontFamily: `"${p.fontFamily}", "Google Sans Code Variable", ui-monospace, monospace`,
    fontSize: p.fontSize,
    lineHeight: p.lineHeight,
    cursorStyle: p.cursorStyle,
    cursorBlink: p.cursorBlink,
    scrollback: p.scrollback,
    // Programs pick colours for a black or a white screen; on light themes most need more help.
    minimumContrastRatio: p.minContrast || (isDark(spec) ? 3 : 4.5),
    // Matte look: bold stays its colour, an unfocused pane shows a hollow cursor.
    drawBoldTextInBrightColors: false,
    cursorInactiveStyle: "outline",
    // Room beside the text for marks: search matches and failed commands.
    overviewRuler: { width: 12 },
    screenReaderMode: p.screenReader,
    macOptionIsMeta: p.optionIsAlt,
  };
}

/** xterm theme: the app theme's colours, with the terminal background lifted if asked. */
function xtermTheme(p: TerminalPrefs) {
  return terminalTheme(terminalColors(spec, p.bgLift));
}

let gpu: GpuRenderer | null = null;

/** A page lies over the terminals. The room behind it is not the one they come back to. */
const covered = $derived(!!chrome.page || grouprun.open || history.replaying !== null);
/** Not the moment for a new size: nobody sees this terminal, or the room for it still changes. */
const keeps = $derived(!shown || covered || steady.on);

/** Fit the grid to the pane, once it is the pane's real size. */
function fitNow() {
  const t = term;
  if (!t || keeps || !host || host.clientWidth === 0 || host.clientHeight === 0) return;
  const { cols, rows } = t;
  fitter?.fit();
  if (t.cols !== cols || t.rows !== rows) drawNow(t);
}

/** Fit the grid to the pane and repaint every row. Whatever went stale (a resize missed
 *  while minimized or hidden, a renderer swapped, a GPU context lost) is put right here,
 *  as a minimize and restore would. */
function redraw() {
  const t = term;
  if (!t || !host || host.clientWidth === 0 || host.clientHeight === 0) return;
  fitNow();
  drawNow(t);
}

/** One repaint on the next frame, however many asks come in before it. */
let redrawFrame = 0;
function redrawSoon() {
  if (redrawFrame) return;
  redrawFrame = requestAnimationFrame(() => {
    redrawFrame = 0;
    redraw();
  });
}

// Hidden (another tab in front): after a while, give the GPU renderer back; shown again,
// take it back at once.
$effect(() => {
  const t = term;
  if (!t) return;
  if (shown) {
    const off = prefs.current.gpu === "off";
    untrack(() => {
      if (off) gpu?.drop();
      else gpu?.use();
      redrawSoon();
    });
    return;
  }
  const timer = setTimeout(() => gpu?.drop(), GPU_RELEASE_MS);
  return () => clearTimeout(timer);
});

// Back in front, uncovered, or done sliding: catch up on the size, in this same frame.
$effect(() => {
  if (term && !keeps) untrack(redraw);
});

function bell() {
  session.bellAt = Date.now();
  const mode = prefs.current.bell;
  if (mode === "visual") {
    flash = true;
    setTimeout(() => (flash = false), 150);
  } else if (mode === "sound") {
    beep();
  }
}

$effect(() => {
  let disposed = false;
  let observer: ResizeObserver | undefined;
  let stopWindowWatch: (() => void) | undefined;
  let instance: Terminal | undefined;

  (async () => {
    // xterm measures glyphs on open; measuring before the font loads gives a wrong grid.
    // Read once, untracked: later setting changes apply live below and must not rebuild
    // the terminal (that would wipe its scrollback).
    const p = untrack(() => prefs.current);
    await document.fonts.load(`${p.fontSize}px "${p.fontFamily}"`).catch(() => undefined);
    if (disposed) return;

    const t = new Terminal({
      ...options(p),
      linkHandler: links,
      allowProposedApi: true,
      theme: xtermTheme(prefs.current),
    });
    instance = t;
    const fit = new FitAddon();
    const serializer = new SerializeAddon();
    t.loadAddon(fit);
    t.loadAddon(serializer);
    t.loadAddon(new Unicode11Addon());
    t.loadAddon(new WebLinksAddon(links.activate, links));
    t.unicode.activeVersion = "11";
    t.open(host);
    watchWindowsConsole(t, session);
    const marking = new MarkMode(t, () => copySelection());
    mark = marking;
    /** Copy the selection and clear it, so the next Ctrl+C interrupts as usual. */
    const copySelection = () => {
      const text = t.getSelection();
      if (!text) return false;
      void navigator.clipboard.writeText(text);
      t.clearSelection();
      toast.success(`Copied ${text.length} character${text.length === 1 ? "" : "s"}`);
      return true;
    };
    attachKeys(t, {
      session,
      marking,
      assist: () => assist,
      suggesting,
      copy: copySelection,
      paste: () => void pasting.fromClipboard(),
      history: picking.history,
    });
    host.addEventListener("wheel", onZoomWheel, { capture: true, passive: false });
    host.addEventListener("contextmenu", (e) => {
      // The program uses the mouse (vim, htop): the click is its own. Shift asks for ours.
      if (t.modes.mouseTrackingMode !== "none" && !e.shiftKey) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      // The classic Windows console way: copy the selection, or paste when there is none.
      if (prefs.current.rightClick === "paste") {
        if (!copySelection()) void pasting.fromClipboard();
        return;
      }
      menu = {
        x: e.clientX,
        y: e.clientY,
        hasSelection: t.hasSelection(),
        link: links.web,
      };
    });
    // Without the GPU the screen starts blank: paint it.
    gpu = new GpuRenderer(t, redraw);
    if (shown) gpu.use();

    if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit();

    const shell = attachShellIntegration(t, host, session);
    shellMarks = shell;
    news = attachColorNews(t, (text) => {
      if (session.state.kind === "ready") session.write(encoder.encode(text));
    });
    const helper = new Assist(t, shell, session);
    assist = helper;
    session.attach({
      write: (data, done) => t.write(data, done),
      snapshot: (maxLines) => lastLines(t, maxLines),
      find: openSearch,
      copy: () => {
        const text = t.getSelection();
        if (text) void navigator.clipboard.writeText(text);
      },
      paste: () => void pasting.fromClipboard(),
      selectAll: () => t.selectAll(),
      cursor: () => ({
        col: t.buffer.active.cursorX,
        cols: t.cols,
        row: t.buffer.active.cursorY,
        rows: t.rows,
      }),
      mark: () => marking.start(),
      // Capped so a huge scrollback can't stall the move to a new window.
      clearBuffer: () => {
        search?.clearDecorations();
        t.clearSelection();
        t.clear();
        shell.cleared();
      },
      serialize: () => serializer.serialize({ scrollback: 5000 }) + (news?.carry() ?? ""),
      keepable: () =>
        serializer.serialize({ scrollback: 1000, excludeAltBuffer: true, excludeModes: true }),
      picture: () => {
        // The cursor is put back too: a blank after the prompt is not kept.
        const { cursorX, cursorY } = t.buffer.active;
        const text = serializer.serialize({ scrollback: 0, excludeModes: true });
        return `${text}\x1b[${cursorY + 1};${cursorX + 1}H`;
      },
      jumpPrompt: shell.jumpPrompt,
      hasPrompts: shell.hasPrompts,
      viewportY: () => t.buffer.active.viewportY,
      scrollToLine: (line) => t.scrollToLine(line),
      waiting: shell.waiting,
      place,
    });
    t.onWriteParsed(() => suggesting.follow());
    t.buffer.onBufferChange(() => suggesting.close());
    // Clicked elsewhere, or in the text: the list was for the line before that.
    t.textarea?.addEventListener("blur", () => setTimeout(suggesting.close));
    host.addEventListener("mousedown", suggesting.close, true);

    const send = (s: string) => {
      const bytes = encoder.encode(s);
      session.write(bytes);
      broadcast.mirror(session, bytes);
      shell.typed(s);
    };
    t.onData((s) => {
      if (helper.holds(s)) return;
      // Typed at a prompt, `;;` picks a snippet; the second one is sent only if you don't.
      if (picking.typed(s)) return;
      send(s);
    });
    t.onBinary((s) =>
      session.write(
        Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff),
        true,
      ),
    );
    t.onResize(({ cols, rows }) => session.resize(cols, rows));
    t.onBell(bell);
    t.onTitleChange((title) => {
      session.title = cleanTitle(title);
    });
    t.onSelectionChange(() => {
      if (!prefs.current.copyOnSelect) return;
      const text = t.getSelection();
      if (text) void navigator.clipboard.writeText(text);
    });
    // OSC 52: a remote program asking to set the local clipboard (T16).
    t.parser.registerOscHandler(52, (data) => {
      pasting.offer(data);
      return true;
    });

    // Before this frame is shown, and so at most once in each.
    observer = new ResizeObserver(fitNow);
    observer.observe(host);
    // The window coming back (restored, shown again, focused) repaints: a hidden or
    // minimized window can miss frames and sizes the screen then never catches up on.
    const onBack = () => {
      if (document.visibilityState === "visible") redrawSoon();
    };
    document.addEventListener("visibilitychange", onBack);
    window.addEventListener("focus", onBack);
    stopWindowWatch = () => {
      document.removeEventListener("visibilitychange", onBack);
      window.removeEventListener("focus", onBack);
    };

    term = t;
    fitter = fit;
    search = new FastSearch(t, HIGHLIGHT_LIMIT);
    void session.start(t.cols, t.rows);
  })();

  return () => {
    disposed = true;
    assist?.dispose();
    assist = null;
    glide?.dispose();
    glide = null;
    observer?.disconnect();
    stopWindowWatch?.();
    cancelAnimationFrame(redrawFrame);
    redrawFrame = 0;
    session.detach();
    search?.dispose();
    instance?.dispose();
    gpu = null;
    news?.dispose();
    news = null;
    term = null;
    fitter = null;
    search = null;
  };
});

// Font, cursor and scrollback apply live (T10); a new cell size needs a refit.
$effect(() => {
  const o = options(prefs.current);
  if (!term) return;
  Object.assign(term.options, o);
  redrawSoon();
});

$effect(() => {
  void prefs.current.suggest;
  assist?.refresh();
});
$effect(() => {
  void prefs.current.blocks;
  shellMarks?.redraw();
});
// Dropped, or another connection: whatever comes next is a new shell.
$effect(() => {
  if (session.state.kind !== "ready") untrack(() => shellMarks?.reset());
});

// Quiet colours for output that has none.
$effect(() => {
  const [t, shell] = [term, shellMarks];
  if (!t || !shell || !prefs.current.colorOutput) return;
  const { ansi } = terminalColors(spec, prefs.current.bgLift);
  const colors = {
    link: ansi.blue,
    address: ansi.cyan,
    path: ansi.blue,
    error: ansi.red,
    warning: ansi.yellow,
    good: ansi.green,
  };
  const paint = new OutputColors(t, () => colors, shell.isPrompt);
  return () => {
    if (term) paint.dispose();
  };
});

// Pictures (Sixel, iTerm2): the decoder is loaded apart, so it costs nothing at start.
$effect(() => {
  const t = term;
  if (!t || !prefs.current.images) return;
  let addon: ImageAddon | null = null;
  let gone = false;
  void import("@xterm/addon-image").then(({ ImageAddon }) => {
    if (gone) return;
    addon = new ImageAddon({ storageLimit: 48, pixelLimit: 16_777_216 });
    t.loadAddon(addon);
  });
  return () => {
    gone = true;
    // The terminal disposes its add-ons itself when it goes.
    if (term) addon?.dispose();
  };
});

// Colours and the cursor: with glide on, xterm's cursor is made invisible (the character
// under it keeps its colour) and the glide layer draws it instead.
$effect(() => {
  const t = term;
  const p = prefs.current;
  const theme = xtermTheme(p);
  // As root the cursor itself warns.
  if (session.root) theme.cursor = theme.red;
  void appearance.current.motion;
  if (!t) return;
  if (p.cursorGlide && motionLevel() === "full") {
    glide ??= attachGlideCursor(t);
    glide.set(p.cursorStyle, p.cursorBlink, theme.cursor ?? theme.foreground ?? INVISIBLE);
    t.options.theme = { ...theme, cursor: INVISIBLE, cursorAccent: theme.foreground };
    t.options.cursorBlink = false;
  } else {
    glide?.dispose();
    glide = null;
    t.options.theme = theme;
    t.options.cursorBlink = p.cursorBlink;
  }
  // Now that a program that asks back gets the new ones.
  const { red: _, cursor: __, ...rest } = theme;
  news?.colors(JSON.stringify([rest, theme.red]), isDark(spec));
  shellMarks?.recolor();
});

$effect(() => {
  // Again when a page that covered it closes.
  if (active && term && !searching && !chrome.page) term.focus();
});
// Connected: take the keyboard back from the questions on the way (password, server key), but
// never from a box someone types in elsewhere.
const ready = $derived(session.state.kind === "ready");
$effect(() => {
  if (!ready || !active || !term || chrome.page) return;
  const at = document.activeElement;
  if (!at || at === document.body || at.closest("[data-connecting]")) term.focus();
});

// Highlights worked out from this terminal's own colours, so every theme reads well.
const highlight = $derived(
  searchHighlight(terminalColors(spec, prefs.current.bgLift), spec.accent),
);

/** What the search bar starts with: the text asked for, the selection when it is a short
 *  phrase, else the last search. */
function openSearch(query?: string) {
  const selected = query ?? term?.getSelection() ?? "";
  searchInitial =
    selected && selected.length <= 200 && !selected.includes("\n") ? selected : lastQuery;
  searchKey++; // reopening (Ctrl+F again) restarts the bar with the new text
  searching = true;
}

function saveSnippet(text: string) {
  snippets.newFrom(text);
  chrome.drawer = "snippets";
}

function closeSearch() {
  searching = false;
  search?.clearDecorations();
  term?.focus();
}
</script>

<div class="relative h-full w-full" class:flash class:at-root={session.root}>
  <div class="h-full w-full" bind:this={host} onpastecapture={pasting.guard}></div>
  <TerminalDrop {session} paste={(text) => term?.paste(text)} />
  {#if links.at}<LinkTip {...links.at} />{/if}
  {#if searching && search}
    {#key searchKey}
      <SearchBar
        {session}
        addon={search}
        decorations={highlight}
        commandRows={() => shellMarks?.commandRows() ?? null}
        initial={searchInitial}
        onquery={(q) => (lastQuery = q)}
        onclose={closeSearch}
      />
    {/key}
  {/if}
  {#if term && host}<LatestButton {term} {host} />{/if}
  {#if term && host && prefs.current.selectionBar}
    <SelectionBar {term} {host} oncopy={() => session.copy()} onfind={() => openSearch()} onsave={saveSnippet} />
  {/if}
  {#if picking.open?.list === "snippets"}
    <SnippetPicker place={picking.open.place} onpick={picking.snippet} oncancel={() => picking.snippet(null)} />
  {:else if picking.open}
    <HistoryPicker
      place={picking.open.place}
      hostId={session.target.kind === "host" ? session.target.hostId : null}
      onpick={picking.command}
      oncancel={() => picking.command(null)}
    />
  {/if}
  <SuggestList {suggesting} />
  {#if mark?.on}
    <p class="mark" role="status">
      <b>Selecting</b> <Kbd keys="Arrows" /> move <Kbd keys="Shift" /> extend <Kbd keys="Enter" /> copy <Kbd keys="Esc" /> stop
    </p>
  {/if}
  {#if menu}
    <TerminalMenu
      {session}
      {...menu}
      onlink={followLink}
      oncopy={() => session.copy()}
      onclose={() => (menu = null)}
    />
  {/if}
  {#if assist?.held}
    <DangerAsk held={assist.held} onanswer={(run) => { assist?.answer(run); term?.focus(); }} />
  {:else}
    <FixBar {session} ondone={() => term?.focus()} />
  {/if}
  <PasteAsk {pasting} {session} />
</div>

<style>
  .mark {
    position: absolute;
    right: 22px;
    bottom: 10px;
    z-index: 7;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    font-size: 14px;
    color: var(--text-muted);
    background: var(--surface-3);
    border: 1px solid var(--accent);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .mark b {
    font-weight: 400;
    color: var(--text);
  }
  .flash {
    animation: bell 150ms var(--ease-out);
  }
  @keyframes bell {
    50% {
      filter: brightness(1.35);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .flash {
      animation: none;
    }
  }
</style>
