<script lang="ts">
import "@xterm/xterm/css/xterm.css";
import "./terminal.css";
import { openUrl } from "@tauri-apps/plugin-opener";
import { FitAddon } from "@xterm/addon-fit";
import type { ImageAddon } from "@xterm/addon-image";
import { SerializeAddon } from "@xterm/addon-serialize";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { type ITerminalOptions, Terminal } from "@xterm/xterm";
import { untrack } from "svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import HistoryPicker from "$features/history/HistoryPicker.svelte";
import { shell as chrome } from "$features/shell/shell.state.svelte";
import SnippetPicker from "$features/snippets/SnippetPicker.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { SnippetTrigger } from "$features/snippets/trigger";
import { readClipboard } from "$lib/clipboard";
import { appearance } from "$lib/design/appearance.svelte";
import { searchHighlight } from "$lib/design/highlight";
import { INVISIBLE, terminalTheme } from "$lib/design/palettes";
import { isDark, terminalColors } from "$lib/design/themes";
import { inTauri, type Snippet } from "$lib/ipc";
import { isMac, motionLevel } from "$lib/platform";
import { shortcuts } from "$lib/shortcuts";
import Kbd from "$lib/ui/Kbd.svelte";
import { toast } from "$lib/ui/toast.svelte";
import AskStrip from "./AskStrip.svelte";
import { Assist } from "./assist.svelte";
import { lastLines } from "./buffer";
import { sessionSpec } from "./colors";
import { watchWindowsConsole } from "./conpty";
import DangerAsk from "./DangerAsk.svelte";
import { danger } from "./danger";
import FixBar from "./FixBar.svelte";
import { FastSearch } from "./fast-search";
import { attachGlideCursor, type GlideCursor } from "./glidecursor";
import { attachShellIntegration, type ShellIntegration } from "./integration";
import { attachKittyKeys, encodeKey } from "./kittykeys";
import LatestButton from "./LatestButton.svelte";
import type { Place } from "./LinePicker.svelte";
import { MarkMode } from "./markmode.svelte";
import { checkPaste, smartKey } from "./paste";
import { decodeOsc52, type TerminalPrefs } from "./prefs";
import { prefs } from "./prefs.svelte";
import SearchBar from "./SearchBar.svelte";
import SelectionBar from "./SelectionBar.svelte";
import TerminalDrop from "./TerminalDrop.svelte";
import TerminalMenu from "./TerminalMenu.svelte";
import type { TerminalSession } from "./terminal-session.svelte";
import { cleanTitle } from "./title";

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
const spec = $derived(sessionSpec(session.target, appearance.spec));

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
let shellMarks: ShellIntegration | null = null;
let assist = $state.raw<Assist | null>(null);
let pendingPaste = $state<{ text: string; lines: number } | null>(null);
let pendingClipboard = $state<string | null>(null);
let flash = $state(false);
let mark = $state.raw<MarkMode | null>(null);
/** The right-click menu, and what was under the pointer. */
let menu = $state<{ x: number; y: number; hasSelection: boolean; link: string | null } | null>(
  null,
);
/** The gliding cursor layer, while it is on (terminal revamp T3). */
let glide: GlideCursor | null = null;
const encoder = new TextEncoder();

function options(p: TerminalPrefs): ITerminalOptions {
  return {
    fontFamily: `"${p.fontFamily}", "Commit Mono", ui-monospace, monospace`,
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
  };
}

/** xterm theme: the app theme's colours, with the terminal background lifted if asked. */
function xtermTheme(p: TerminalPrefs) {
  return terminalTheme(terminalColors(spec, p.bgLift));
}

/** The GPU renderer, while this terminal has one. Each costs graphics memory (a WebGL
 *  context and its glyph atlas), so a terminal hidden for a while gives it back. */
let webgl: WebglAddon | null = null;
/** How long a terminal stays hidden before it drops the GPU renderer. */
const GPU_RELEASE_MS = 15_000;

function useGpu(t: Terminal) {
  if (webgl) return;
  try {
    const addon = new WebglAddon();
    addon.onContextLoss(() => {
      // Falls back to the DOM renderer, which starts blank: paint it.
      dropGpu();
      redraw();
    });
    t.loadAddon(addon);
    webgl = addon;
  } catch {
    // No WebGL2: the DOM renderer keeps working.
  }
}

function dropGpu() {
  const addon = webgl;
  webgl = null;
  addon?.dispose();
}

/** Fit the grid to the pane and repaint every row. Whatever went stale (a resize missed
 *  while minimized or hidden, a renderer swapped, a GPU context lost) is put right here,
 *  as a minimize and restore would. */
function redraw() {
  const t = term;
  if (!t || !host || host.clientWidth === 0 || host.clientHeight === 0) return;
  fitter?.fit();
  t.refresh(0, t.rows - 1);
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
    untrack(() => {
      useGpu(t);
      // Back in front: catch up on a size missed while hidden, and paint a new renderer.
      redrawSoon();
    });
    return;
  }
  const timer = setTimeout(dropGpu, GPU_RELEASE_MS);
  return () => clearTimeout(timer);
});

/** Whether pasting this needs a yes: several lines would each run, unless the program said it
 *  tells pasted text from typed text (bracketed paste). */
function pasteNeedsOk(text: string): { lines: number } | null {
  const check = checkPaste(text);
  const safe = term?.modes.bracketedPasteMode && session.environment !== "prod";
  return check.confirm && prefs.current.confirmPaste && !safe ? check : null;
}

/** Capture-phase paste guard: runs before xterm's own textarea handler. */
function onPaste(e: ClipboardEvent) {
  const text = e.clipboardData?.getData("text/plain") ?? "";
  const check = pasteNeedsOk(text);
  if (!check) return;
  e.preventDefault();
  e.stopPropagation();
  pendingPaste = { text, lines: check.lines };
}

async function pasteFromClipboard() {
  const text = await readClipboard();
  if (!text) return;
  const check = pasteNeedsOk(text);
  if (check) pendingPaste = { text, lines: check.lines };
  else term?.paste(text);
}

function confirmPaste(ok: boolean) {
  const p = pendingPaste;
  pendingPaste = null;
  if (ok && p) term?.paste(p.text);
  term?.focus();
}

function confirmClipboard(ok: boolean) {
  const text = pendingClipboard;
  pendingClipboard = null;
  if (ok && text) void navigator.clipboard.writeText(text);
  term?.focus();
}

/** The first lines about to be pasted, so you can see what would run. */
function preview(text: string): string {
  const lines = text.trimEnd().split(/\r\n|\r|\n/);
  // One line more is as short as saying so.
  const shown = lines.length <= 5 ? 5 : 4;
  const more = lines.length - shown;
  return lines.slice(0, shown).join("\n") + (more > 0 ? `\n… and ${more} more` : "");
}

/** A mouse wheel notch is one font step. A touchpad pinch sends many small deltas: they
 *  add up, one step per this much travel, so a pinch moves a few steps, not dozens. */
const PINCH_STEP_DELTA = 40;
/** Deltas this big come from a wheel notch, not a pinch. */
const NOTCH_DELTA = 50;
let zoomAcc = 0;
let zoomAt = 0;
function onZoomWheel(e: WheelEvent) {
  if (!e.ctrlKey || !prefs.current.wheelZoom) return;
  e.preventDefault();
  e.stopPropagation();
  // A pause starts a fresh gesture: leftovers from the last one don't carry over.
  if (e.timeStamp - zoomAt > 300) zoomAcc = 0;
  zoomAt = e.timeStamp;
  const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
  if (Math.abs(px) >= NOTCH_DELTA) {
    zoomAcc = 0;
    prefs.zoom(px < 0 ? 1 : -1);
    return;
  }
  zoomAcc += px;
  while (Math.abs(zoomAcc) >= PINCH_STEP_DELTA) {
    const dir = zoomAcc < 0 ? 1 : -1;
    prefs.zoom(dir);
    zoomAcc += dir * PINCH_STEP_DELTA;
  }
}

/** The link under the pointer: named links (OSC 8) can hide where they go, so it is shown. */
let link = $state<{ uri: string; x: number; y: number } | null>(null);
function hoverLink(e: MouseEvent, uri: string) {
  const r = host.getBoundingClientRect();
  link = { uri, x: e.clientX - r.left, y: e.clientY - r.top };
}
const leaveLink = () => {
  link = null;
};

function openLink(event: MouseEvent, uri: string) {
  // Links open on Ctrl/Cmd+click only, so plain clicks still select text.
  if (!(isMac ? event.metaKey : event.ctrlKey)) return;
  followLink(uri);
}

function followLink(uri: string) {
  if (!/^https?:\/\//i.test(uri)) return;
  if (inTauri) void openUrl(uri);
  else window.open(uri, "_blank", "noopener");
}

function bell() {
  session.bellAt = Date.now();
  const mode = prefs.current.bell;
  if (mode === "visual") {
    flash = true;
    setTimeout(() => (flash = false), 150);
  } else if (mode === "sound") {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      osc.frequency.value = 880;
      osc.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
      osc.onended = () => void ctx.close();
    } catch {
      // No audio device: stay silent.
    }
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
      linkHandler: { activate: openLink, hover: hoverLink, leave: leaveLink },
      allowProposedApi: true,
      macOptionIsMeta: true,
      theme: xtermTheme(prefs.current),
    });
    instance = t;
    const fit = new FitAddon();
    const serializer = new SerializeAddon();
    t.loadAddon(fit);
    t.loadAddon(serializer);
    t.loadAddon(new Unicode11Addon());
    t.loadAddon(new WebLinksAddon(openLink, { hover: hoverLink, leave: leaveLink }));
    t.unicode.activeVersion = "11";
    t.open(host);
    // App shortcuts (registry) go to the app, not the shell.
    // A shortcut that moves focus (split, new tab) leaves its key-up to another element,
    // and xterm keeps thinking a key is held: it then drops text that arrives without key
    // events (IME, emoji panel, dictation, paste-as-typing). Release it on blur with a
    // key-up the handler below refuses: xterm clears the flag before asking, and a refused
    // key-up doesn't pull focus back to the terminal.
    let releasing = false;
    watchWindowsConsole(t, session);
    const kitty = attachKittyKeys(t);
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
    t.attachCustomKeyEventHandler((e) => {
      if (releasing && e.type === "keyup") return false;
      if (marking.on) {
        marking.key(e);
        return false;
      }
      // Ctrl+Up / Ctrl+Down: jump between commands (with shell integration).
      if (
        e.type === "keydown" &&
        e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        (e.key === "ArrowUp" || e.key === "ArrowDown") &&
        session.hasPrompts
      ) {
        e.preventDefault();
        session.jumpPrompt(e.key === "ArrowUp" ? -1 : 1);
        return false;
      }
      // xterm sends nothing for Ctrl+/ (undo in readline, comment in vim).
      if (e.type === "keydown" && e.ctrlKey && !e.altKey && !e.shiftKey && e.key === "/") {
        e.preventDefault();
        t.input("\x1f");
        return false;
      }
      if (
        e.type === "keydown" &&
        e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "r" &&
        prefs.current.historySearch &&
        !session.running &&
        t.buffer.active.type === "normal"
      ) {
        const place = cursorSpot(t);
        if (place) {
          e.preventDefault();
          setTimeout(() => (picking = { list: "history", place }));
          return false;
        }
      }
      if (assist?.key(e)) {
        e.preventDefault();
        return false;
      }
      if (
        session.fix &&
        e.type === "keydown" &&
        e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        e.key === "."
      ) {
        e.preventDefault();
        session.useFix();
        return false;
      }
      const smart = smartKey(e, prefs.current.smartCopyPaste, t.hasSelection());
      if (smart) {
        e.preventDefault();
        if (smart === "copy") copySelection();
        else void pasteFromClipboard();
        return false;
      }
      if (e.type !== "keydown") return true;
      if (shortcuts.find(e)) return false;
      // AltGr is Ctrl+Alt to Windows, but it types a character.
      const code = kitty.on && !e.isComposing && !e.getModifierState("AltGraph") && encodeKey(e);
      if (!code) return true;
      e.preventDefault();
      t.input(code);
      return false;
    });
    // Ctrl + wheel, and a touchpad pinch (which arrives as Ctrl + wheel), zoom this text.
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
        if (!copySelection()) void pasteFromClipboard();
        return;
      }
      menu = {
        x: e.clientX,
        y: e.clientY,
        hasSelection: t.hasSelection(),
        link: link && /^https?:/i.test(link.uri) ? link.uri : null,
      };
    });
    t.textarea?.addEventListener("blur", () => {
      releasing = true;
      t.textarea?.dispatchEvent(new KeyboardEvent("keyup"));
      releasing = false;
    });
    if (shown) useGpu(t);

    const fitIfVisible = () => {
      if (host && host.clientWidth > 0 && host.clientHeight > 0) fit.fit();
    };
    fitIfVisible();

    const shell = attachShellIntegration(t, host, session);
    shellMarks = shell;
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
      paste: () => void pasteFromClipboard(),
      selectAll: () => t.selectAll(),
      cursor: () => ({ col: t.buffer.active.cursorX, cols: t.cols }),
      mark: () => marking.start(),
      // Capped so a huge scrollback can't stall the move to a new window.
      clearBuffer: () => {
        search?.clearDecorations();
        t.clearSelection();
        t.clear();
      },
      serialize: () => serializer.serialize({ scrollback: 5000 }),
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
    });

    t.onData((s) => {
      if (helper.holds(s)) return;
      // Typed at a prompt, `;;` picks a snippet; the second one is sent only if you don't.
      const asked = snippetKeys.typed(s);
      if (asked && prefs.current.snippetKeys && t.buffer.active.type === "normal") {
        const spot = cursorSpot(t);
        // After this key is done with: the browser would put the focus back here otherwise.
        if (spot) return void setTimeout(() => (picking = { list: "snippets", place: spot }));
      }
      const bytes = encoder.encode(s);
      session.write(bytes);
      broadcast.mirror(session, bytes);
      shell.typed(s);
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
      const text = decodeOsc52(data);
      const policy = prefs.current.osc52;
      if (text === null || policy === "deny") return true;
      if (policy === "allow") void navigator.clipboard.writeText(text);
      else pendingClipboard = text;
      return true;
    });

    observer = new ResizeObserver(() => requestAnimationFrame(fitIfVisible));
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
  const fit = fitter;
  requestAnimationFrame(() => {
    if (host && host.clientWidth > 0) fit?.fit();
  });
});

$effect(() => {
  void prefs.current.suggest;
  assist?.refresh();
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
});

$effect(() => {
  // Again when a page that covered it closes.
  if (active && term && !searching && !chrome.page) term.focus();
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

// The snippet picker (`;;`).
const snippetKeys = new SnippetTrigger();
let picking = $state<{ list: "snippets" | "history"; place: Place } | null>(null);

function cursorSpot(t: Terminal): Place | null {
  const screen = host?.querySelector<HTMLElement>(".xterm-screen");
  const pane = host?.offsetParent;
  if (!screen || !pane) return null;
  const [s, box] = [screen.getBoundingClientRect(), pane.getBoundingClientRect()];
  const line = s.height / t.rows;
  const { cursorX, cursorY } = t.buffer.active;
  return {
    at: {
      x: s.left - box.left + (cursorX * s.width) / t.cols,
      y: s.top - box.top + cursorY * line,
      line,
    },
    box: { width: box.width, height: box.height },
  };
}

/** Closed: run the choice instead of the `;` already typed, or type the other `;`. */
function picked(choice: Snippet | null) {
  if (!picking) return;
  picking = null;
  const bytes = new TextEncoder().encode(choice ? "\x7f" : ";");
  session.write(bytes);
  broadcast.mirror(session, bytes);
  term?.focus();
  if (!choice) return;
  snippetKeys.cleared();
  void snippets.run(choice, session);
}

/** A command chosen from history goes on the line; Shift+Enter runs it too. */
function recalled(command: string | null, run = false) {
  if (!picking) return;
  picking = null;
  term?.focus();
  if (!command) return;
  term?.input(command);
  if (run) setTimeout(() => term?.input("\r"), 60);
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

<div class="relative h-full w-full" class:flash>
  <div class="h-full w-full" bind:this={host} onpastecapture={onPaste}></div>
  <TerminalDrop {session} paste={(text) => term?.paste(text)} />
  {#if link}
    <div class="link-tip" style:left="{link.x}px" style:top="{link.y}px" role="tooltip">
      <span class="truncate font-mono text-xs text-fg">{link.uri}</span>
      <span class="shrink-0 text-xs text-muted">{isMac ? "⌘" : "Ctrl"}+click to open</span>
    </div>
  {/if}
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
  {#if picking?.list === "snippets"}
    <SnippetPicker place={picking.place} onpick={picked} oncancel={() => picked(null)} />
  {:else if picking}
    <HistoryPicker
      place={picking.place}
      hostId={session.target.kind === "host" ? session.target.hostId : null}
      onpick={recalled}
      oncancel={() => recalled(null)}
    />
  {/if}
  {#if mark?.on}
    <p class="mark" role="status">
      <b>Selecting</b> <Kbd keys="Arrows" /> move <Kbd keys="Shift" /> extend <Kbd keys="Enter" /> copy <Kbd keys="Esc" /> stop
    </p>
  {/if}
  {#if menu}
    <TerminalMenu
      {session}
      {...menu}
      onlink={(uri) => followLink(uri)}
      oncopy={() => session.copy()}
      onclose={() => (menu = null)}
    />
  {/if}
  {#if assist?.held}
    <DangerAsk held={assist.held} onanswer={(run) => { assist?.answer(run); term?.focus(); }} />
  {:else}
    <FixBar {session} ondone={() => term?.focus()} />
  {/if}
  {#if pendingPaste}
    <AskStrip label="Confirm paste" yes="Paste" no="Cancel" onanswer={confirmPaste}>
      Paste {pendingPaste.lines} line{pendingPaste.lines === 1 ? "" : "s"}{session.environment === "prod"
        ? " into a production host"
        : ""}? <span class="text-muted">Each line runs as a command.</span>
      {#if session.environment === "prod" && danger(pendingPaste.text)}<span class="text-danger">One of them {danger(pendingPaste.text)}.</span>{/if}
      <pre class="lines">{preview(pendingPaste.text)}</pre>
    </AskStrip>
  {:else if pendingClipboard !== null}
    <AskStrip label="Allow clipboard write" unasked yes="Allow" no="Deny" onanswer={confirmClipboard}>
      <span class="block truncate">
        The server wants to copy {pendingClipboard.length} characters to your clipboard.
        <span class="text-muted">“{pendingClipboard.slice(0, 40)}{pendingClipboard.length > 40 ? "…" : ""}”</span>
      </span>
    </AskStrip>
  {/if}
</div>

<style>
  .link-tip {
    position: absolute;
    z-index: 8;
    display: flex;
    gap: 10px;
    max-width: min(560px, 90%);
    padding: 5px 10px;
    pointer-events: none;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-pop);
    transform: translate(min(0px, -8px), 18px);
  }
  .lines {
    max-height: 110px;
    margin-top: 6px;
    overflow: hidden;
    font: 12px/1.5 var(--font-mono);
    color: var(--text-muted);
    text-overflow: ellipsis;
  }
  .mark {
    position: absolute;
    right: 22px;
    bottom: 10px;
    z-index: 7;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    font-size: 12px;
    color: var(--text-muted);
    background: var(--surface-3);
    border: 1px solid var(--accent);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .mark b {
    font-weight: 600;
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
