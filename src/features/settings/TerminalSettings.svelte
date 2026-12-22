<script lang="ts">
import { FONT_SIZE, FONTS, MIN_CONTRASTS, SCROLLBACK } from "$features/terminal/prefs";
import { prefs } from "$features/terminal/prefs.svelte";
import { dropText } from "$features/workspace/keeptext";
import { appearance } from "$lib/design/appearance.svelte";
import { terminalColors } from "$lib/design/themes";
import { commands, inTauri } from "$lib/ipc";
import ShellsSettings from "./ShellsSettings.svelte";

const p = $derived(prefs.current);
/** Monospaced fonts of this computer; the chosen one stays listed even if it was removed. */
let found = $state<string[]>([]);
const installed = $derived(
  [...new Set([...found, p.fontFamily])].filter((f) => !(FONTS as readonly string[]).includes(f)),
);
$effect(() => {
  if (inTauri) void commands.fontsList().then((names) => (found = names));
});
const pv = $derived(terminalColors(appearance.spec, p.bgLift));

function num(e: Event): number {
  return Number((e.currentTarget as HTMLInputElement).value);
}
// Select values are validated by parsePrefs, so any string is safe to pass through.
function str(e: Event): never {
  return (e.currentTarget as HTMLSelectElement).value as never;
}
function setRestoreText(wanted: boolean) {
  prefs.update({ restoreText: wanted });
  if (!wanted) void dropText(true);
}
function on(e: Event): boolean {
  return (e.currentTarget as HTMLInputElement).checked;
}
</script>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Colours</h3>
  <p class="-mt-1 text-xs text-muted">The terminal uses your theme's colours. Pick or make one in Appearance.</p>
  <!-- Live preview: the theme's colours, font and cursor on a small sample session. -->
  <div
    class="preview"
    aria-hidden="true"
    style:background={pv.background}
    style:color={pv.foreground}
    style:font-family={`"${p.fontFamily}", monospace`}
    style:font-size="{Math.max(10, p.fontSize - 2)}px"
    style:line-height={p.lineHeight}
  >
    <div><span style:color={pv.ansi.green}>dev@api</span> <span style:color={pv.ansi.blue}>~/app</span> ❯ git status</div>
    <div style:color={pv.ansi.yellow}>  modified: src/server.ts</div>
    <div><span style:color={pv.ansi.red}>error</span>: tests failed (2)</div>
    <div style:color={pv.ansi.cyan}>  https://docs.example.com</div>
    <div>
      <span style:color={pv.ansi.green}>dev@api</span> <span style:color={pv.ansi.blue}>~/app</span> ❯
      <span class="pcursor" data-shape={p.cursorStyle} style:background={pv.cursor}></span>
    </div>
  </div>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Background</h3>
  <label class="field">
    <span class="text-xs text-muted">Brightness ({p.bgLift ? `+${p.bgLift}%` : "theme's own"})</span>
    <input type="range" min="0" max="100" step="5" value={p.bgLift} oninput={(e) => prefs.update({ bgLift: num(e) })} />
  </label>
  <p class="-mt-1 text-xs text-faint">Lifts a very dark background towards charcoal (or deepens a light one).</p>
  <label class="field">
    <span class="text-xs text-muted">Minimum contrast</span>
    <select class="input" value={String(p.minContrast)} onchange={(e) => prefs.update({ minContrast: MIN_CONTRASTS.find((v) => v === num(e)) ?? 0 })}>
      <option value="0">Automatic (recommended)</option>
      <option value="1">Off: programs' exact colours</option>
      <option value="3">Readable (3:1)</option>
      <option value="4.5">Clear (4.5:1)</option>
      <option value="7">High (7:1)</option>
    </select>
  </label>
  <p class="-mt-1 text-xs text-faint">Lightens or darkens text that would be too faint to read, like grey timestamps.</p>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Text</h3>
  <label class="field">
    <span class="text-xs text-muted">Font</span>
    <select class="input" value={p.fontFamily} onchange={(e) => prefs.update({ fontFamily: str(e) })}>
      <optgroup label="Included with Hopr">
        {#each FONTS as f (f)}<option value={f}>{f.replace(" Variable", "")}</option>{/each}
      </optgroup>
      {#if installed.length}
        <optgroup label="Installed on this computer">
          {#each installed as f (f)}<option value={f}>{f}</option>{/each}
        </optgroup>
      {/if}
    </select>
  </label>
  <div class="grid grid-cols-2 gap-2">
    <label class="field">
      <span class="text-xs text-muted">Size ({p.fontSize}px)</span>
      <input type="range" min={FONT_SIZE.min} max={FONT_SIZE.max} value={p.fontSize} oninput={(e) => prefs.update({ fontSize: num(e) })} />
    </label>
    <label class="field">
      <span class="text-xs text-muted">Line height ({p.lineHeight})</span>
      <input type="range" min="1" max="2" step="0.05" value={p.lineHeight} oninput={(e) => prefs.update({ lineHeight: num(e) })} />
    </label>
  </div>
  <label class="field">
    <span class="text-xs text-muted">Scrollback lines</span>
    <input class="input tabular" type="number" min={SCROLLBACK.min} max={SCROLLBACK.max} step="1000" value={p.scrollback} onchange={(e) => prefs.update({ scrollback: num(e) })} />
  </label>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Cursor</h3>
  <label class="field">
      <span class="text-xs text-muted">Shape</span>
      <select class="input" value={p.cursorStyle} onchange={(e) => prefs.update({ cursorStyle: str(e) })}>
        <option value="bar">Bar</option>
        <option value="block">Block</option>
        <option value="underline">Underline</option>
      </select>
    </label>
  <label class="check"><input type="checkbox" checked={p.cursorBlink} onchange={(e) => prefs.update({ cursorBlink: on(e) })} /> Blinking cursor</label>
  <label class="check">
    <input type="checkbox" checked={p.cursorGlide} onchange={(e) => prefs.update({ cursorGlide: on(e) })} />
    Cursor glide
  </label>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Shells</h3>
  <ShellsSettings />
  <label class="check">
    <input type="checkbox" checked={p.shellIntegration} onchange={(e) => prefs.update({ shellIntegration: on(e) })} />
    Local shells tell Hopr their folder and commands
  </label>
  <p class="-mt-1 pl-6 text-xs text-faint">
    New splits open in the same folder, and commands show their result. Applies to new terminals; your shell's own files aren't changed.
  </p>
  <label class="check">
    <input type="checkbox" checked={p.confirmClose} onchange={(e) => prefs.update({ confirmClose: on(e) })} />
    Ask before closing a terminal that is still running something
  </label>
  <label class="check">
    <input type="checkbox" checked={p.restoreText} onchange={(e) => setRestoreText(on(e))} />
    Bring terminals back with their text after a restart
  </label>
  <p class="-mt-1 pl-6 text-xs text-muted">
    The last 1,000 lines of each open terminal are kept on this computer, encrypted with your vault, until the next start.
  </p>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Command blocks</h3>
  <label class="field">
    <span class="text-xs text-muted">Separators and exit chips between commands (needs shell integration)</span>
    <select class="input" value={p.blocks} onchange={(e) => prefs.update({ blocks: str(e) })}>
      <option value="full">Full: separators, exit chips, pinned command</option>
      <option value="separators">Separators only</option>
      <option value="off">Off</option>
    </select>
  </label>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Copy &amp; paste</h3>
  <label class="check"><input type="checkbox" checked={p.copyOnSelect} onchange={(e) => prefs.update({ copyOnSelect: on(e) })} /> Copy on select</label>
  <label class="check"><input type="checkbox" checked={p.snippetKeys} onchange={(e) => prefs.update({ snippetKeys: on(e) })} /> Typing ;; on an empty line opens the snippet picker</label>
  <label class="check">
    <input type="checkbox" checked={p.smartCopyPaste} onchange={(e) => prefs.update({ smartCopyPaste: on(e) })} />
    Smart Ctrl+C / Ctrl+V
  </label>
  <p class="-mt-1 pl-6 text-xs text-faint">
    Ctrl+C copies selected text, and interrupts when nothing is selected. Ctrl+V pastes. Ctrl+Shift+C / V always work.
  </p>
  <label class="field">
    <span class="text-xs text-muted">Right-click</span>
    <select class="input" value={p.rightClick} onchange={(e) => prefs.update({ rightClick: str(e) })}>
      <option value="menu">Opens a menu</option>
      <option value="paste">Copies the selection, or pastes</option>
    </select>
  </label>
  <label class="check">
    <input type="checkbox" checked={p.selectionBar} onchange={(e) => prefs.update({ selectionBar: on(e) })} />
    Show Copy, Find and Save beside selected text
  </label>
  <label class="check">
    <input type="checkbox" checked={p.images} onchange={(e) => prefs.update({ images: on(e) })} />
    Show pictures in the terminal (Sixel, iTerm2)
  </label>
  <label class="check">
    <input type="checkbox" checked={p.screenReader} onchange={(e) => prefs.update({ screenReader: on(e) })} />
    Read the terminal aloud with a screen reader
  </label>
  <label class="check">
    <input type="checkbox" checked={p.wheelZoom} onchange={(e) => prefs.update({ wheelZoom: on(e) })} />
    Zoom with Ctrl + mouse wheel or pinch
  </label>
  <p class="-mt-1 pl-6 text-xs text-faint">
    Changes the terminal text size only. Ctrl + = and Ctrl + − (or the numpad + and −) always work; Ctrl + 0 resets.
  </p>
  <label class="check">
    <input type="checkbox" checked={p.confirmPaste} onchange={(e) => prefs.update({ confirmPaste: on(e) })} />
    Ask before pasting several lines
  </label>
  <p class="-mt-1 pl-6 text-xs text-faint">
    A pasted line break runs the command. Programs that can tell pasted text apart (vim, Claude Code) aren't asked about.
  </p>
  <label class="field">
      <span class="text-xs text-muted">Let servers copy to my clipboard</span>
      <select class="input" value={p.osc52} onchange={(e) => prefs.update({ osc52: str(e) })}>
        <option value="ask">Ask</option>
        <option value="allow">Allow</option>
        <option value="deny">Block</option>
      </select>
  </label>
</div>

<div class="group flex flex-col gap-3">
  <h3 class="section-label text-faint">Bell</h3>
    <label class="field">
      <span class="text-xs text-muted">When a program rings the bell</span>
      <select class="input" value={p.bell} onchange={(e) => prefs.update({ bell: str(e) })}>
        <option value="visual">Flash</option>
        <option value="sound">Sound</option>
        <option value="none">Off</option>
      </select>
    </label>
</div>

<style>
  .preview {
    padding: 10px 12px;
    overflow: hidden;
    white-space: pre;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition:
      background var(--dur-slow) var(--ease-out),
      color var(--dur-slow) var(--ease-out);
  }
  .pcursor {
    display: inline-block;
    width: 2px;
    height: 1.1em;
    vertical-align: text-bottom;
    border-radius: 1px;
    animation: pcursor-blink 1.1s ease-in-out infinite;
  }
  .pcursor[data-shape="block"] {
    width: 0.6em;
    opacity: 0.55;
  }
  .pcursor[data-shape="underline"] {
    width: 0.6em;
    height: 2px;
    vertical-align: baseline;
  }
  @keyframes pcursor-blink {
    50% {
      opacity: 0.15;
    }
  }
</style>
