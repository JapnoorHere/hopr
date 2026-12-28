<script lang="ts">
/** Hopsh on this computer: language, sidebar, tray, quick terminal, ways in from outside. */

import { layout, type RailSide } from "$features/shell/layout.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { takeFocus } from "$lib/focus";
import { i18n, LOCALES, type LocalePref, t } from "$lib/i18n/i18n.svelte";
import { commands, inTauri, type Outside } from "$lib/ipc";
import { isWindows, words } from "$lib/platform";
import { chordOf } from "$lib/shortcuts";
import Kbd from "$lib/ui/Kbd.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Choice from "./ui/Choice.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Switch from "./ui/Switch.svelte";

let closeToTray = $state(true);
let hotkey = $state("");
let quickDrop = $state(false);
let quickAutoHide = $state(false);
let recording = $state(false);
let outside = $state<Outside | null>(null);
/** This desktop has a tray to wait in. */
let tray = $state(true);
/** Why the hotkey doesn't work here, and what to bind in the system's settings instead. */
let trouble = $state<string | null>(null);
let quickCommand = $state("");

$effect(() => {
  if (!inTauri) return;
  void readPrefs();
  void readOutside();
});

async function readPrefs() {
  const r = await commands.desktopPrefs();
  closeToTray = r.closeToTray;
  hotkey = r.quickHotkey;
  quickDrop = r.quickDrop;
  quickAutoHide = r.quickAutoHide;
  tray = r.tray;
  trouble = r.hotkeyTrouble;
  quickCommand = r.quickCommand;
}

async function copyCommand() {
  await navigator.clipboard.writeText(quickCommand);
  toast.success("Copied");
}

const languages = $derived<{ value: LocalePref; label: string }[]>([
  {
    value: "system",
    label: t("settings.languageSystem", { name: LOCALES[i18n.systemLocale].name }),
  },
  ...Object.entries(LOCALES).map(([code, l]) => ({
    value: code as LocalePref,
    label: l.partial ? `${l.name} (partly translated)` : l.name,
  })),
]);

async function readOutside() {
  outside = await commands.outsideGet();
}

async function setOutside(what: "explorer" | "command", on: boolean) {
  const change = what === "explorer" ? commands.outsideSetExplorer : commands.outsideSetCommand;
  const r = wrap(await change(on));
  if (!r.ok) toast.error(r.error.message);
  await readOutside();
}

async function setTray(on: boolean) {
  const r = wrap(await commands.desktopSetCloseToTray(on));
  if (r.ok) closeToTray = on;
  else toast.error(r.error.message);
}

async function setHotkey(chord: string) {
  recording = false;
  const r = wrap(await commands.desktopSetQuickHotkey(chord));
  if (!r.ok) toast.error(r.error.message);
  await readPrefs();
}

async function setQuick(drop: boolean, autoHide: boolean) {
  const r = wrap(await commands.desktopSetQuick(drop, autoHide));
  if (!r.ok) return void toast.error(r.error.message);
  quickDrop = drop;
  quickAutoHide = autoHide;
}

function record(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "Escape") {
    recording = false;
    return;
  }
  const chord = chordOf(e);
  if (chord) void setHotkey(chord);
}
</script>

<Group>
  <Choice label={t("settings.language")} help={t("settings.languageHint")} name="Language" value={i18n.pref} options={languages} onchange={(v) => i18n.set(v)} />
  <Row label="Open terminals" help="Where you switch between them.">
    <Segmented compact label="Open terminals" options={[{ id: "menu", label: "In the side menu" }, { id: "top", label: "Tabs on top" }] as const} value={layout.current.tabsOnTop ? "top" : "menu"} onchange={(v) => layout.update({ tabsOnTop: v === "top" })} />
  </Row>
  <Row label="Side menu">
    <Segmented compact label="Side of the menu" options={[{ id: "left", label: "Left" }, { id: "right", label: "Right" }] as const} value={layout.current.railSide} onchange={(v: RailSide) => layout.update({ railSide: v })} />
  </Row>
  <Switch label="Hide the side menu" help="It slides in when the pointer reaches the edge of the window." checked={layout.current.railAutoHide} onchange={(on) => layout.update({ railAutoHide: on })} />
</Group>

<Group title="Servers">
  <Switch label="One click connects" help="Otherwise one click shows a server's details and two connect." checked={layout.current.connectOnClick} onchange={(on) => layout.update({ connectOnClick: on })} />
  <Switch label={t("settings.showRecentHosts")} checked={layout.current.showRecentHosts} onchange={(on) => layout.update({ showRecentHosts: on })} />
  <Switch label="Show the servers of my SSH config" help="Those in ~/.ssh/config that you haven't saved here." checked={layout.current.showConfigHosts} onchange={(on) => layout.update({ showConfigHosts: on })} />
</Group>

{#if inTauri}
  <Group title="This computer" help="The same in every profile.">
    {#if tray}
      <Switch label="Keep running when the window closes" help="Sessions, tunnels and transfers go on. Hopsh waits in {words.tray}." checked={closeToTray} onchange={setTray} />
    {:else}
      <Row label="Keep running when the window closes" help="This desktop shows no tray to wait in, so closing the window ends Hopsh. On GNOME the extension “AppIndicator Support” adds one."><span class="off">Off</span></Row>
    {/if}
    <Row label="Quick terminal" help="This shortcut opens a terminal from any app, and hides it again.">
      {#if recording}
        <button type="button" class="btn-secondary" {@attach takeFocus} data-shortcut-recorder onkeydown={record} onblur={() => (recording = false)}>Press the keys, Esc to cancel</button>
      {:else}
        {#if hotkey}<Kbd exact keys={hotkey} />{:else}<span class="off">Off</span>{/if}
        <button type="button" class="btn-ghost" aria-label="Change the quick terminal shortcut" onclick={() => (recording = true)}>Change</button>
        {#if hotkey}<button type="button" class="btn-ghost" onclick={() => setHotkey("")}>Turn off</button>{/if}
      {/if}
    </Row>
    {#if trouble}
      <Row sub label="The shortcut doesn't work here" help="{trouble}. You can add one in your system's keyboard settings that runs: {quickCommand}">
        <button type="button" class="btn-secondary" onclick={copyCommand}>Copy the command</button>
      </Row>
    {/if}
    <Switch sub label="Drops down from the top of the screen" help="As wide as the screen. Off: a small window in the middle, in the size you last gave it." checked={quickDrop} onchange={(on) => setQuick(on, quickAutoHide)} />
    <Switch sub label="Hides when you click another app" checked={quickAutoHide} onchange={(on) => setQuick(quickDrop, on)} />
    {#if outside?.supported}
      <Switch label="“Open in Hopsh” in {words.files}" help="Right-click a folder.{isWindows ? ' On Windows 11 it is under “Show more options”.' : ''}" checked={outside.explorer} onchange={(on) => setOutside("explorer", on)} />
      <Switch label="The hopsh command" help="In any terminal: “hopsh .” opens this folder, “hopsh ssh web-01” connects to a saved server." checked={outside.command} onchange={(on) => setOutside("command", on)} />
    {/if}
  </Group>
{/if}

<style>
  .off {
    font-size: 14px;
    color: var(--text-muted);
  }
</style>
