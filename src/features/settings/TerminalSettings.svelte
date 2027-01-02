<script lang="ts">
/** Everything about terminals, with a small live terminal on top that shows each change. */
import {
  FONT_SIZE,
  FONTS,
  MIN_CONTRASTS,
  SCROLLBACK,
  type TerminalPrefs,
} from "$features/terminal/prefs";
import { prefs } from "$features/terminal/prefs.svelte";
import { dropText } from "$features/workspace/keeptext";
import { commands, inTauri } from "$lib/ipc";
import { isMac, shortcutText } from "$lib/platform";
import ShellsSettings from "./ShellsSettings.svelte";
import TerminalSample from "./TerminalSample.svelte";
import Choice from "./ui/Choice.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Slider from "./ui/Slider.svelte";
import Switch from "./ui/Switch.svelte";

const p = $derived(prefs.current);
const set = (patch: Partial<TerminalPrefs>) => prefs.update(patch);

/** Monospaced fonts of this computer; the chosen one stays listed even if it was removed. */
let found = $state<string[]>([]);
const installed = $derived(
  [...new Set([...found, p.fontFamily])].filter((f) => !(FONTS as readonly string[]).includes(f)),
);
$effect(() => {
  if (inTauri) void commands.fontsList().then((names) => (found = names));
});

const CONTRAST_NAMES: Record<(typeof MIN_CONTRASTS)[number], string> = {
  0: "Automatic (recommended)",
  1: "Off, exact colours",
  3: "Readable (3:1)",
  4.5: "Clear (4.5:1)",
  7: "High (7:1)",
};

function restoreText(on: boolean) {
  set({ restoreText: on });
  if (!on) void dropText(true);
}
</script>

<TerminalSample />

<Group title="Text">
  <Row label="Font" whole>
    <select class="input font" value={p.fontFamily} aria-label="Font" onchange={(e) => set({ fontFamily: e.currentTarget.value })}>
      <optgroup label="Included with Hopsh">
        {#each FONTS as f (f)}<option value={f}>{f.replace(" Variable", "")}</option>{/each}
      </optgroup>
      {#if installed.length}
        <optgroup label="Installed on this computer">
          {#each installed as f (f)}<option value={f}>{f}</option>{/each}
        </optgroup>
      {/if}
    </select>
  </Row>
  <Slider label="Size" value={p.fontSize} min={FONT_SIZE.min} max={FONT_SIZE.max} shown="{p.fontSize} px" onchange={(fontSize) => set({ fontSize })} />
  <Slider label="Line height" value={p.lineHeight} min={1} max={2} step={0.05} shown={p.lineHeight.toFixed(2)} onchange={(lineHeight) => set({ lineHeight })} />
  <Slider label="Background" help="Lifts a very dark background towards charcoal, or deepens a light one." value={p.bgLift} min={0} max={100} step={5} shown={p.bgLift ? `+${p.bgLift}%` : "Theme"} onchange={(bgLift) => set({ bgLift })} />
  <Choice label="Minimum contrast" help="Text too faint to read, like grey timestamps, gets lighter or darker." value={p.minContrast} options={MIN_CONTRASTS.map((value) => ({ value, label: CONTRAST_NAMES[value] }))} onchange={(minContrast) => set({ minContrast })} />
  <Switch label="Colour plain output" help="Links, addresses, paths, errors and warnings stand out where a program left them without colour." checked={p.colorOutput} onchange={(colorOutput) => set({ colorOutput })} />
</Group>

<Group title="Cursor">
  <Choice label="Shape" name="Cursor shape" value={p.cursorStyle} options={[{ value: "bar", label: "Bar" }, { value: "block", label: "Block" }, { value: "underline", label: "Underline" }]} onchange={(cursorStyle) => set({ cursorStyle })} />
  <Switch label="Blink" checked={p.cursorBlink} onchange={(cursorBlink) => set({ cursorBlink })} />
  <Switch label="Glide" help="The cursor slides to where you type next." checked={p.cursorGlide} onchange={(cursorGlide) => set({ cursorGlide })} />
</Group>

<Group title="Shells" help="Each one can start in its own folder, with its own colours." plain><ShellsSettings /></Group>

<Group title="Sessions">
  <Switch label="Know the folder and commands of local shells" help="New splits open in the same folder and commands show their result. Your shell's own files aren't changed." checked={p.shellIntegration} onchange={(shellIntegration) => set({ shellIntegration })} />
  <Choice label="Around commands" help="How each one ended, buttons to copy or run it again, and the command you scrolled into." value={p.blocks} options={[{ value: "full", label: "Results and buttons" }, { value: "separators", label: "Only lines" }, { value: "off", label: "Nothing" }]} onchange={(blocks) => set({ blocks })} />
  <Choice label="{shortcutText('Ctrl+Tab')} goes to" help="Hold {isMac ? '⌃' : 'Ctrl'} to see them all and pick one. A short press goes straight to the next." value={p.tabOrder} options={[{ value: "recent", label: "The one used last" }, { value: "list", label: "The next in the list" }]} onchange={(tabOrder) => set({ tabOrder })} />
  <Switch label="Ask before closing a terminal that is busy" checked={p.confirmClose} onchange={(confirmClose) => set({ confirmClose })} />
  <Switch label="Bring terminals back with their text" help="After a restart. The last 1,000 lines are kept on this computer, encrypted with your vault." checked={p.restoreText} onchange={restoreText} />
  <Row label="Lines to scroll back" whole>
    <input class="input tabular lines" type="number" min={SCROLLBACK.min} max={SCROLLBACK.max} step="1000" value={p.scrollback} onchange={(e) => set({ scrollback: Number(e.currentTarget.value) })} />
  </Row>
</Group>

<Group title="While you type">
  <Switch label="Suggest the rest of a command" help="From your history, your saved commands and folders you worked in. → takes it, {shortcutText('Ctrl+ArrowRight')} takes one word, {shortcutText('Ctrl+Space')} lists more. Needs a shell that reports its prompt." checked={p.suggest} onchange={(suggest) => set({ suggest })} />
  <Switch label="Offer a fix after an error" help="A busy port, a branch the server doesn't know, a missing right. It is typed for you, never run." checked={p.quickFixes} onchange={(quickFixes) => set({ quickFixes })} />
  <Switch label="Ask before dangerous commands on production" help="Such as rm -r, DROP TABLE or reboot. It catches slips; a script can still do anything." checked={p.guardProduction} onchange={(guardProduction) => set({ guardProduction })} />
  <Switch label=";; opens the saved commands" help="Typed on an empty line." checked={p.snippetKeys} onchange={(snippetKeys) => set({ snippetKeys })} />
</Group>

<Group title="Copy and paste">
  {#if isMac}
    <Switch label="The Option key acts as Alt" help="For programs like Emacs. Off: it types characters such as | and @, as in other apps." checked={p.optionIsAlt} onchange={(optionIsAlt) => set({ optionIsAlt })} />
  {:else}
  <Switch label="Ctrl+C copies, Ctrl+V pastes" help="Ctrl+C still interrupts when nothing is selected. Ctrl+Shift+C and V always work." checked={p.smartCopyPaste} onchange={(smartCopyPaste) => set({ smartCopyPaste })} />
  {/if}
  <Switch label="Copy as soon as text is selected" checked={p.copyOnSelect} onchange={(copyOnSelect) => set({ copyOnSelect })} />
  <Choice label="Right-click" value={p.rightClick} options={[{ value: "menu", label: "Opens a menu" }, { value: "paste", label: "Copies, or pastes" }]} onchange={(rightClick) => set({ rightClick })} />
  <Switch label="Ask before pasting several lines" help="A pasted line break runs the command. Programs that can tell pasted text apart (vim, Claude Code) aren't asked about." checked={p.confirmPaste} onchange={(confirmPaste) => set({ confirmPaste })} />
  <Choice label="Servers writing to my clipboard" value={p.osc52} options={[{ value: "ask", label: "Ask" }, { value: "allow", label: "Allow" }, { value: "deny", label: "Block" }]} onchange={(osc52) => set({ osc52 })} />
  <Switch label="Buttons beside selected text" help="Copy, Find and Save as command." checked={p.selectionBar} onchange={(selectionBar) => set({ selectionBar })} />
</Group>

<Group title="More">
  <Switch label="Zoom with {isMac ? '⌘' : 'Ctrl'} and the mouse wheel" help="{isMac ? '' : 'Or a pinch. '}{shortcutText('Ctrl+=')} and {shortcutText('Ctrl+-')} always work, {shortcutText('Ctrl+0')} goes back." checked={p.wheelZoom} onchange={(wheelZoom) => set({ wheelZoom })} />
  <Switch label="Show pictures" help="For programs that draw them (Sixel, iTerm2)." checked={p.images} onchange={(images) => set({ images })} />
  <Choice label="Draw with the graphics card" help="Much faster on most computers. Turn it off if text flickers or is missing." value={p.gpu} options={[{ value: "auto", label: "When there is one" }, { value: "on", label: "Always" }, { value: "off", label: "Never" }]} onchange={(gpu) => set({ gpu })} />
  <Choice label="Bell" help="When a program asks for your attention." value={p.bell} options={[{ value: "visual", label: "Flash" }, { value: "sound", label: "Sound" }, { value: "none", label: "Nothing" }]} onchange={(bell) => set({ bell })} />
  <Switch label="Screen reader" help="Reads the terminal aloud. Slower with a lot of output." checked={p.screenReader} onchange={(screenReader) => set({ screenReader })} />
</Group>

<style>
  .font {
    width: 210px;
  }
  .lines {
    width: 110px;
    text-align: right;
  }
</style>
