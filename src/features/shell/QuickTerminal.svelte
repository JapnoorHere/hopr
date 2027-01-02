<script lang="ts">
/** A terminal at hand from any app: Hopsh's side menu and sheet, small. */
import { getCurrentWindow } from "@tauri-apps/api/window";
import { untrack } from "svelte";
import CloseGuard from "$features/terminal/CloseGuard.svelte";
import { closing } from "$features/terminal/closing.svelte";
import SplitMenu from "$features/terminal/SplitMenu.svelte";
import { sessions } from "$features/terminal/session.svelte";
import TabStrip from "$features/terminal/TabStrip.svelte";
import TabSwitcher from "$features/terminal/TabSwitcher.svelte";
import { vault } from "$features/vault/vault.svelte";
import {
  localShells,
  openLocalShell,
  quickShell,
  registerAppCommands,
  setQuickShell,
} from "$features/workspace/commands";
import Workspace from "$features/workspace/Workspace.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { CaretDown, GearSix, LockSimple, Plus } from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import { commands, events, inTauri, type ShellProfile } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { shortcuts } from "$lib/shortcuts";
import IconButton from "$lib/ui/IconButton.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Toaster from "$lib/ui/Toaster.svelte";
import { isTornOffWindow } from "$lib/window";
import FullscreenHeader from "./FullscreenHeader.svelte";
import { layout } from "./layout.svelte";
import { settingsPage } from "./pages";
import QuickRail from "./QuickRail.svelte";
import { keepQuickTabs, restoreQuickTabs, slides } from "./quickdrop.svelte";
import { shell } from "./shell.state.svelte";
import WindowControls from "./WindowControls.svelte";

let error = $state<string | null>(null);
let hotkey = $state("Ctrl+`");
let shells = $state<ShellProfile[]>([]);
let picking = $state(false);
/** The shell new tabs open: the one picked last. */
let chosen = $state(quickShell());
/** A tab has been open: closing the last one then closes the window. */
let started = $state(false);
let handoffReady = $state(!isTornOffWindow);

// Tabs, panes and terminal keys, as in the main window (with the user's own bindings).
$effect(() => registerAppCommands());

// The vault lives in the backend; re-read it whenever this window is shown.
$effect(() => {
  if (!inTauri) return;
  void commands.desktopPrefs().then((r) => {
    if (r.quickHotkey) hotkey = r.quickHotkey;
  });
  void localShells().then((list) => {
    shells = list;
  });
  const win = getCurrentWindow();
  const unlisten: (() => void)[] = [];
  void win
    .onFocusChanged(({ payload: focused }) => {
      if (focused) void vault.refresh();
    })
    .then((u) => unlisten.push(u));
  void win
    .onCloseRequested(async (event) => {
      event.preventDefault();
      if (sessions.tabs.some((tab) => tab.moving)) return;
      if (await closing.allowed(sessions.list)) await win.destroy();
    })
    .then((u) => unlisten.push(u));
  let disposed = false;
  void events
    .tabsArrivedEvent(getCurrentWindow())
    .listen(() => void sessions.takeHandoffs())
    .then((stop) => {
      if (disposed) stop();
      else {
        unlisten.push(stop);
        if (isTornOffWindow) void sessions.takeHandoffs().finally(() => (handoffReady = true));
      }
    });
  return () => {
    disposed = true;
    for (const u of unlisten) u();
  };
});

$effect(() => {
  if (!inTauri) return;
  return follow(events.tabJoinEvent(getCurrentWindow()), ({ to }) => sessions.joinTo(to));
});

// Settings closes when Hopsh locks (and can't open while it's locked).
$effect(() => {
  if (!vault.unlocked && shell.drawer === "settings") shell.closeTop();
});

// The first tab opens straight away (local shells don't need Hopsh unlocked); closing the last
// one closes the window.
$effect(() => {
  if (!handoffReady) return;
  if (sessions.tabs.length > 0) {
    started = true;
    return;
  }
  if (started || isTornOffWindow) {
    if (inTauri) void getCurrentWindow().close();
    return;
  }
  if (restoreQuickTabs()) return;
  void openLocalShell(quickShell()).then((ok) => {
    if (!ok) error = "No local shell found";
  });
});

// Going to another terminal leaves Settings.
$effect(() => {
  void sessions.activeKey;
  untrack(() => shell.leavePage());
});

// Its tabs come back the next time it opens.
$effect(() => {
  if (started) keepQuickTabs();
});

// A shell that exits closes its pane (and its tab with its last pane).
$effect(() => {
  for (const tab of sessions.tabs) {
    for (const s of sessions.panesOf(tab)) {
      if (s.state.kind === "closed") void sessions.close(s);
    }
  }
});

/** A new terminal, in this shell or the one picked last. */
function open(picked?: ShellProfile) {
  picking = false;
  shell.leavePage();
  if (picked) {
    setQuickShell(picked.id);
    chosen = picked.id;
  }
  void openLocalShell(chosen);
}

function onkeydown(e: KeyboardEvent) {
  const cmd = shortcuts.find(e);
  if (cmd) {
    e.preventDefault();
    cmd.run();
  }
}

const preferred = $derived(shells.find((s) => s.id === chosen) ?? shells[0]);
/** As in Hopsh: the menu at the side, unless tabs were asked for on top. Full screen has only the bar. */
const onTop = $derived(layout.current.tabsOnTop || fullscreen.on);
const front = $derived(sessions.activeTab);
const terminalFullscreen = $derived(
  fullscreen.on && !!sessions.activeTab && !shell.drawer && !error,
);
</script>

<svelte:window {onkeydown} />
<Toaster />
<CloseGuard />
<TabSwitcher />

{#snippet newTab()}
  <div class="flex shrink-0 items-center">
    <IconButton
      label={preferred ? `New ${preferred.name} tab` : "New tab"}
      shortcut="Ctrl+Shift+T"
      size={36}
      tip="bottom-start"
      onclick={() => void openLocalShell(chosen)}
    >
      <Plus size={20} />
    </IconButton>
    {#if shells.length > 1}
      <Menu open={picking} onopenchange={(o) => (picking = o)} label="Open a shell" align="start" width="220px">
        {#snippet trigger(props)}
          <button type="button" class="round caret" aria-label="Choose a shell" title="Choose a shell" {...props}>
            <CaretDown size={18} />
          </button>
        {/snippet}
        {#each shells as shell (shell.id)}
          <button type="button" role="menuitem" class="menu-item" onclick={() => open(shell)}>
            <span class="flex-1 truncate">{shell.name}</span>
            {#if shell.id === preferred?.id}<span class="text-sm text-faint">default</span>{/if}
          </button>
        {/each}
      </Menu>
    {/if}
  </div>
{/snippet}

<div class="quick" class:top={onTop} class:right={layout.current.railSide === "right"} {@attach isTornOffWindow ? undefined : slides}>
  {#if onTop}
    <FullscreenHeader tucked={terminalFullscreen}>
      <header
        class="bar"
        data-tauri-drag-region={fullscreen.on ? undefined : ""}
      >
        <div class="grid w-12 shrink-0 place-items-center" data-tauri-drag-region={fullscreen.on ? undefined : ""} title="Hopsh quick terminal">
          <HopshMark size={20} />
        </div>
        <TabStrip {newTab} />
        <div class="min-w-0 flex-1" data-tauri-drag-region={fullscreen.on ? undefined : ""}></div>
        {#if !fullscreen.on}<span class="hide-hint flex shrink-0 items-center gap-2 px-3" data-tauri-drag-region>
          <Kbd exact keys={hotkey} /> to hide
        </span>{/if}
        <button
          type="button"
          class="btn-ghost btn-sm my-auto"
          title={vault.unlocked ? undefined : "Hopsh is locked; these shells keep running"}
          onclick={() => commands.mainShow()}
        >
          {#if vault.unlocked}Open Hopsh{:else}<LockSimple size={18} /> Unlock Hopsh{/if}
        </button>
        <!-- Some settings need the vault: Settings is there while Hopsh is unlocked. -->
        {#if vault.unlocked}
          <div class="flex shrink-0 items-center pr-1">
            <IconButton label="Settings" shortcut="Ctrl+," size={36} tip="bottom-end" onclick={() => shell.toggle("settings")}>
              <GearSix size={20} />
            </IconButton>
          </div>
        {/if}
        <WindowControls />
      </header>
    </FullscreenHeader>
  {:else}
    <QuickRail {shells} {preferred} {hotkey} onopen={open} />
    <div class="controls"><WindowControls /></div>
  {/if}
  <!-- Locking Hopsh never touches the shells here: they stay mounted and keep running. -->
  <main class="sheet">
    {#if !onTop && front && !error}
      <header class="name-bar" data-tauri-drag-region>
        <h1 title={sessions.nameOf(front)} data-tauri-drag-region>{sessions.nameOf(front)}</h1>
        <SplitMenu />
      </header>
    {/if}
    <div class="body">
      {#if error}
        <p class="m-auto text-sm text-danger">{error}</p>
      {:else}
        <div class="contents" inert={shell.drawer === "settings"}>
          {#each sessions.tabs as tab (tab.key)}
            <Workspace {tab} visible={tab.key === sessions.activeKey} immersive={terminalFullscreen} />
          {/each}
        </div>
      {/if}
    </div>
    {#if shell.drawer === "settings"}{@const SettingsPage = settingsPage.view}<SettingsPage />{/if}
  </main>
</div>

<style>
  .quick {
    position: relative;
    display: flex;
    height: 100%;
    overflow: hidden;
    color: var(--text);
    background: var(--surface-1);
  }
  .quick.top {
    flex-direction: column;
  }
  .controls {
    position: absolute;
    top: calc(8px + (var(--head) - 38px) / 2);
    right: 16px;
    z-index: 41;
  }
  .name-bar {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 12px;
    height: var(--head);
    padding: 0 calc(var(--wc) + 10px) 0 calc(var(--wl, 0px) + 18px);
  }
  h1 {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 17px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .body {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
  }
  .bar {
    display: flex;
    flex-shrink: 0;
    align-items: stretch;
    height: 52px;
    padding-right: 10px;
    color: var(--text-muted);
    background: var(--surface-1);
  }
  .sheet {
    /* Room for the window's own buttons, at the top right. */
    --wc: 126px;

    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    margin: 8px 8px 8px 0;
    overflow: hidden;
    background: var(--bg);
    border-radius: var(--radius);
    box-shadow: var(--shadow-sheet);
  }
  .right .sheet {
    --wc: 0px;

    margin: 8px 0 8px 8px;
  }
  /* Folded, the menu has room for the close button only: the others go on the sheet, clear of
     its edge. */
  .right:not(.top):has(:global(nav.rail.folded)) {
    & .sheet {
      --wc: 88px;
    }
    & .controls :global(.close) {
      margin-left: 22px;
    }
  }
  :global([data-system="mac"]) .sheet {
    --wc: 0px !important;
  }
  :global([data-system="mac"]) .quick.right:not(.top) .sheet {
    --wl: 76px;
  }
  :global([data-system="mac"]) .bar {
    height: 60px;
    padding: 16px 10px 0 76px;
  }
  .top .sheet {
    --wc: 0px;

    margin: 0 8px 8px;
  }
  /* A narrow window keeps its room for tabs; the hotkey hint is the first thing to go. */
  @media (max-width: 760px) {
    .hide-hint {
      display: none;
    }
  }
  .caret {
    width: 28px;
    height: 36px;
  }
</style>
