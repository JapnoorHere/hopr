<script lang="ts">
import { getCurrentWindow } from "@tauri-apps/api/window";
import { untrack } from "svelte";
import BroadcastBanner from "$features/broadcast/BroadcastBanner.svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { history } from "$features/history/history.svelte";
import { historyPrefs } from "$features/history/prefs.svelte";
import HostDetails from "$features/hosts/HostDetails.svelte";
import HostsView from "$features/hosts/HostsView.svelte";
import { hostlist } from "$features/hosts/hostlist.svelte";
import { library } from "$features/hosts/library.svelte";
import { palette } from "$features/palette/palette-state.svelte";
import PasswordDialogs from "$features/passwords/PasswordDialogs.svelte";
import ProfilePicker from "$features/profiles/ProfilePicker.svelte";
import { profiles } from "$features/profiles/profiles.svelte";
import UpdateToast from "$features/settings/UpdateToast.svelte";
import { updates } from "$features/settings/updates.svelte";
import ClashDialog from "$features/sftp/ClashDialog.svelte";
import { files } from "$features/sftp/files.svelte";
import TransferPill from "$features/sftp/TransferPill.svelte";
import { transfers } from "$features/sftp/transfers.svelte";
import FullscreenHeader from "$features/shell/FullscreenHeader.svelte";
import { layout } from "$features/shell/layout.svelte";
import { fetchPages, onboardingPage, pages } from "$features/shell/pages";
import Rail from "$features/shell/Rail.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import TitleBar from "$features/shell/TitleBar.svelte";
import WindowControls from "$features/shell/WindowControls.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { syncStore } from "$features/sync/sync.svelte";
import CloseGuard from "$features/terminal/CloseGuard.svelte";
import { closing } from "$features/terminal/closing.svelte";
import SessionDetails from "$features/terminal/SessionDetails.svelte";
import SessionHeader from "$features/terminal/SessionHeader.svelte";
import { sessions } from "$features/terminal/session.svelte";
import TabSwitcher from "$features/terminal/TabSwitcher.svelte";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import NeedVault from "$features/vault/NeedVault.svelte";
import UnlockScreen from "$features/vault/UnlockScreen.svelte";
import { vault } from "$features/vault/vault.svelte";
import { openLocalShell, registerAppCommands } from "$features/workspace/commands";
import { keepText, keepTextRunning } from "$features/workspace/keeptext";
import { openLaunches } from "$features/workspace/launch";
import Workspace from "$features/workspace/Workspace.svelte";
import { workspaces } from "$features/workspace/workspaces.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import { i18n } from "$lib/i18n/i18n.svelte";
import { commands, events, inTauri } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { present } from "$lib/present";
import { matches, shortcuts } from "$lib/shortcuts";
import SelectMenu from "$lib/ui/SelectMenu.svelte";
import Toaster from "$lib/ui/Toaster.svelte";
import { isMainWindow, isTornOffWindow } from "$lib/window";

const onboarding = $derived(
  !!vault.status && !vault.guest && (!vault.status.exists || vault.showRecovery),
);
/** The host whose details sit beside the Hosts page. */
const viewed = $derived(
  sessions.selectedTab?.isHome && hostlist.viewing ? library.host(hostlist.viewing) : undefined,
);
const protectedView = $derived(!vault.open || onboarding || profiles.picking || profiles.leaving);
/** Hopsh just started and asks which profile: nothing begins in this one yet. */
const choosing = $derived(profiles.picking && !profiles.fromMenu);
/** Without a vault, whatever would save something asks for one first. */
const needsVault = $derived(
  vault.guest &&
    ((shell.drawer !== null && shell.drawer !== "settings") ||
      library.editing !== null ||
      library.deploying !== null ||
      grouprun.open ||
      !!sessions.selectedTab?.isHome),
);
function withoutVault() {
  shell.close();
  library.editing = null;
  library.deploying = null;
  grouprun.open = false;
  const home = sessions.selectedTab;
  if (home?.isHome) void sessions.closeTab(home);
}
// The group run and a playing recording lie over everything. Going to another page or terminal
// from the menu leaves them, or that place would open unseen behind them.
let placed = { page: shell.drawer, tab: sessions.activeKey, covered: false };
$effect(() => {
  const now = {
    page: shell.drawer,
    tab: sessions.activeKey,
    covered: grouprun.open || !!history.replaying,
  };
  const moved = (now.page && now.page !== placed.page) || now.tab !== placed.tab;
  if (moved && placed.covered) {
    grouprun.open = false;
    history.replaying = null;
  }
  placed = now;
});
/** The terminal in front, when one is. */
const front = $derived(sessions.activeTab);
const onTop = $derived(layout.current.tabsOnTop);
/** The connection the details panel is about. */
const about = $derived(
  shell.details && front && !shell.drawer && !fullscreen.on ? sessions.active : null,
);
/** Something stands beside the page, so the window's buttons are over that. */
const sidePanel = $derived(
  !needsVault &&
    (library.editing !== null ||
      (!!viewed && !shell.drawer) ||
      !!about ||
      (shell.drawer !== null && !shell.page)),
);
const terminalFullscreen = $derived(
  fullscreen.on &&
    !broadcast.pending &&
    !protectedView &&
    !!sessions.activeTab &&
    !shell.drawer &&
    library.editing === null &&
    !library.deploying &&
    !grouprun.open &&
    !history.replaying,
);

// The "Opening" screen stays, or a new window unseen, until there is something to see and use.
$effect(() => {
  if (!vault.settled || (vault.unlocked && !onboarding && !library.loaded)) return;
  const frame = requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      globalThis.hopshArrived?.();
      present();
    }),
  );
  return () => cancelAnimationFrame(frame);
});

$effect(() => registerAppCommands());
// Once the app is up, get the pages that weren't needed for it.
$effect(() => void fetchPages());

// Screen readers and hyphenation follow the chosen language.
$effect(() => {
  document.documentElement.lang = i18n.locale;
});

// Transfers keep running and reporting while the drawer is closed.
$effect(() => {
  if (vault.unlocked) void transfers.init();
});
$effect(() => {
  if (vault.unlocked) void historyPrefs.load();
});
$effect(() => {
  if (isMainWindow && library.loaded) profiles.countHosts(library.hosts.length);
});
// Sync on unlock and every few minutes; stop when locked (main window only).
$effect(() => {
  if (!isMainWindow) return;
  if (vault.unlocked) void syncStore.start();
  else syncStore.stop();
});
// Tunnels marked "start when Hopsh unlocks" (main window only; they run in the backend).
$effect(() => {
  if (vault.unlocked && isMainWindow && !choosing) void tunnels.autostart();
});

$effect(() => {
  if (vault.unlocked && !onboarding && !isTornOffWindow && sessions.tabs.length === 0) {
    sessions.newTab();
  }
});
// Without a vault there is only a terminal; closing the last one goes back to the first screen.
let guestStarted = false;
$effect(() => {
  if (!vault.guest || vault.unlocked || isTornOffWindow) return;
  if (sessions.tabs.length > 0) guestStarted = true;
  else if (guestStarted) {
    guestStarted = false;
    vault.endGuest();
  } else untrack(() => void openLocalShell());
});

// Main window: open the startup workspace or offer the last session, then autosave.
$effect(() => {
  if (isMainWindow && vault.unlocked) void workspaces.startup();
});
$effect(() => {
  if (!vault.unlocked || onboarding || profiles.leaving) return;
  workspaces.changed(JSON.stringify(sessions.snapshot()), isMainWindow);
});

// Terminals' text for the next start, when that is wanted.
$effect(() => {
  if (vault.unlocked && !onboarding && workspaces.ready) return keepTextRunning();
});

// Something was opened from outside (`hopsh ssh web-01`, a folder in Explorer).
$effect(() => {
  if (!inTauri || !isMainWindow || !vault.unlocked || onboarding || !workspaces.ready) return;
  if (profiles.picking) return;
  const take = () => void openLaunches();
  return follow(events.launchEvent, take, take);
});

// Each saved workspace is a palette command.
$effect(() =>
  shortcuts.register(
    workspaces.list
      .filter((w) => !w.autosave)
      .map((w) => ({
        id: `workspace.open.${w.id}`,
        title: `Open workspace: ${w.name}`,
        group: "Workspaces",
        run: () => {
          workspaces.open(w);
        },
      })),
  ),
);

// Each snippet is a palette command that runs it in the focused terminal.
$effect(() => {
  if (vault.unlocked) void snippets.refresh();
});
$effect(() =>
  shortcuts.register(
    snippets.list.map((s) => ({
      id: `snippet.${s.id}`,
      title: `Command: ${s.folder ? `${s.folder} / ` : ""}${s.name}`,
      group: "Saved commands",
      run: () => void snippets.run(s),
    })),
  ),
);

// Main window: check for updates a little after start, then every 6 hours (never forced).
$effect(() => {
  if (!isMainWindow || !inTauri) return;
  const first = setTimeout(() => void updates.check(true), 15_000);
  const every = setInterval(() => void updates.check(true), 6 * 60 * 60 * 1000);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
});

$effect(() => {
  if (!inTauri) return;
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void getCurrentWindow()
    .onCloseRequested(async (event) => {
      if (sessions.tabs.some((tab) => tab.moving)) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      // Closing the main window may only hide it in the tray: nothing stops then.
      const stops = await commands.windowCloseStops();
      if (!stops.hides && !(await closing.allowed(sessions.list, stops.elsewhere))) return;
      if (vault.unlocked && !profiles.leaving) {
        await keepText();
        await workspaces.flush(JSON.stringify(sessions.snapshot()));
      }
      await commands.windowClose();
    })
    .then((u) => {
      if (disposed) u();
      else unlisten = u;
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
});
$effect(() => {
  if (!inTauri || !isMainWindow) return;
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void events
    .mainTabsClosedEvent(getCurrentWindow())
    .listen(() => {
      for (const tab of sessions.tabs) void sessions.closeTab(tab);
    })
    .then((u) => {
      if (disposed) u();
      else unlisten = u;
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
});

// Quit was picked in the tray, with something running somewhere.
$effect(() => {
  if (!inTauri || !isMainWindow) return;
  return follow(events.quitAskEvent, async () => {
    if (await closing.end("quit")) await commands.appQuit();
  });
});

// Main window: tray "Recent hosts" and picking one there.
$effect(() => {
  if (!isMainWindow || !inTauri || !vault.unlocked) return;
  const recent = library.hosts
    .filter((h) => h.lastConnectedAt)
    .sort((a, b) => (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? ""))
    .slice(0, 8)
    .map((h) => ({ id: h.id, label: h.label }));
  void commands.traySetRecent(recent);
});
$effect(() => {
  if (!inTauri || !vault.unlocked || onboarding || profiles.picking) return;
  let disposed = false;
  let unlisten: (() => void) | undefined;
  const connect = async () => {
    if (!library.loaded) await library.refresh();
    if (disposed) return;
    for (const id of await commands.trayHostsTake()) {
      const host = library.host(id);
      if (host && vault.unlocked) library.connect(host);
    }
  };
  void events
    .trayConnectEvent(getCurrentWindow())
    .listen(() => void connect())
    .then((u) => {
      if (disposed) u();
      else {
        unlisten = u;
        void connect();
      }
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
});

// The window's title names the tab in front (taskbar, and "Move to another window").
$effect(() => {
  if (!inTauri) return;
  const label = sessions.active?.label;
  void getCurrentWindow().setTitle(label ? `Hopsh — ${label}` : "Hopsh");
});

// Subscribe before taking queued tabs so launch and cross-window drops share one path.
let adopted = $state(false);
$effect(() => {
  if (!inTauri || !vault.open || onboarding || profiles.picking) return;
  let disposed = false;
  let unlisten: (() => void) | undefined;
  const take = async () => {
    await sessions.takeHandoffs();
    // A window kept ready for a dragged tab starts empty: it only closes after having one.
    if (!disposed && sessions.tabs.length > 0) adopted = true;
  };
  void events
    .tabsArrivedEvent(getCurrentWindow())
    .listen(() => void take())
    .then((u) => {
      if (disposed) u();
      else {
        unlisten = u;
        void take();
      }
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
});
$effect(() => {
  if (isTornOffWindow && adopted && sessions.tabs.length === 0) void getCurrentWindow().close();
});

// This window's tab was asked to join another window.
$effect(() => {
  if (!inTauri) return;
  return follow(events.tabJoinEvent(getCurrentWindow()), ({ to }) => sessions.joinTo(to));
});

// A drawer opened while the host editor is up (Manage keys) stacks on top of it.
$effect(() => {
  const open = shell.drawer !== null;
  untrack(() => {
    shell.overEditor = open && (library.editing !== null || library.deploying !== null);
  });
});

// A section opens beside a terminal or an open form, not over it.
$effect(() => {
  shell.beside = !!sessions.active || library.editing !== null || library.deploying !== null;
});
// Going to another tab leaves the page.
$effect(() => {
  void sessions.activeKey;
  untrack(() => shell.leavePage());
});

function inTerminal(e: KeyboardEvent): boolean {
  return e.target instanceof Element && e.target.closest(".xterm") !== null;
}

function onkeydown(e: KeyboardEvent) {
  if (!vault.open || onboarding) return;
  if (e.key === "Escape") {
    if (palette.open) palette.close();
    else if (history.replaying) history.replaying = null;
    else if (grouprun.open) grouprun.open = false;
    else if (shell.overEditor && shell.closeTop()) shell.overEditor = false;
    else if (library.editing !== null) library.editing = null;
    else if (library.deploying) library.deploying = null;
    else if (shell.closeTop()) shell.overEditor = false;
    else if (viewed) hostlist.viewing = null;
    else return;
    e.preventDefault();
    return;
  }
  // Ctrl+K belongs to the shell (kill line) inside a terminal; elsewhere it opens the palette.
  if (matches(e, "Ctrl+K") && !inTerminal(e)) {
    e.preventDefault();
    palette.show();
    return;
  }
  const cmd = shortcuts.find(e);
  if (cmd) {
    e.preventDefault();
    cmd.run();
  }
}
</script>

<svelte:window {onkeydown} />

{#snippet drawer()}
  {#if shell.drawer}
    {@const Page = pages[shell.drawer].view}
    <Page />
  {/if}
{/snippet}

<!-- One quiet frame: the side menu on it, and everything else on the sheet beside it. -->
<div class="app-root" class:rail-right={layout.current.railSide === "right"} class:rail-hides={layout.current.railAutoHide || (fullscreen.on && terminalFullscreen)} class:bare={fullscreen.on || onTop} class:full={fullscreen.on}>
  {#if profiles.picking}<ProfilePicker dismissible={profiles.fromMenu} />{/if}
  {#if protectedView}<div class="grab" data-tauri-drag-region></div>{/if}
  {#if fullscreen.on && protectedView}<FullscreenHeader protectedView><span></span></FullscreenHeader>{/if}
  {#if onboarding}
    {@const Onboarding = onboardingPage.view}
    <Onboarding />
  {:else if vault.status}
    {#if vault.everUnlocked || vault.guest}
      <div class="flex min-h-0 min-w-0 flex-1" class:opacity-0={fullscreen.on && protectedView} inert={protectedView}>
        {#if !fullscreen.on || (!protectedView && !terminalFullscreen)}<Rail />{/if}
        <div class="stage">
          {#if !protectedView && (fullscreen.on || onTop)}
            <FullscreenHeader tucked={terminalFullscreen} broadcasting={broadcast.active}>
              <TitleBar tabs={onTop || terminalFullscreen} />
            </FullscreenHeader>
          {/if}
          <div class="sheet" class:beside={sidePanel}>
            <main>
              {#if !shell.page && front && sessions.active && !terminalFullscreen}<SessionHeader tab={front} session={sessions.active} />{/if}
              {#if !shell.page && front}<BroadcastBanner />{/if}
              <div class="relative flex min-h-0 flex-1">
                <!-- Every session stays mounted so background tabs keep their scrollback. -->
                <!-- What a page covers can't be typed into or tabbed to. -->
                <div class="contents" inert={!!shell.page || grouprun.open}>
                  {#each sessions.sessionTabs as tab (tab.key)}
                    <Workspace {tab} visible={tab.key === sessions.activeKey} immersive={terminalFullscreen} />
                  {/each}
                </div>
              </div>
              {#if sessions.selectedTab?.isHome && !needsVault}
                <!-- Home covers the terminals, which keep their size behind it. -->
                <div class="home" inert={!!shell.page || grouprun.open}>
                  {#key sessions.selectedTab.key}<HostsView tab={sessions.selectedTab} />{/key}
                </div>
              {/if}
              {#if shell.page && !needsVault}{@render drawer()}{/if}
              {#if grouprun.open && !needsVault}{@const RunOnHosts = pages.runOnHosts.view}<RunOnHosts />{/if}
              {#if history.replaying}{@const Replay = pages.replay.view}{#key history.replaying}<Replay name={history.replaying} />{/key}{/if}
            </main>
            <!-- Side panels, on the same sheet. -->
            {#if needsVault}
              <NeedVault oncancel={withoutVault} />
            {:else if library.editing !== null}
              {@const HostEditor = pages.hostEditor.view}
              {#key library.editing}
                <HostEditor id={library.editing === "new" ? null : library.editing} />
              {/key}
            {:else if library.deploying}
              {@const InstallKey = pages.installKey.view}
              <!-- Asked for another host while it is open: start over with that one. -->
              {#key library.deploying}<InstallKey hostId={library.deploying.hostId} keyId={library.deploying.keyId} />{/key}
            {:else if viewed && !shell.drawer}
              <HostDetails host={viewed} />
            {:else if about}
              <SessionDetails session={about} />
            {/if}
            {#if !shell.page && !needsVault}{@render drawer()}{/if}
          </div>
        </div>
      </div>
    {/if}
    {#if !vault.open}<UnlockScreen />{/if}
  {/if}
  {#if !fullscreen.on && (protectedView || !onTop)}<div class="controls"><WindowControls /></div>{/if}
  <PasswordDialogs />
  {#if snippets.pending && vault.unlocked}{@const RunSnippet = pages.runSnippet.view}{#key snippets.pending.snippet}<RunSnippet run={snippets.pending} />{/key}{/if}
  {#if palette.open && vault.open}{@const Palette = pages.palette.view}<Palette />{/if}
  {#if isMainWindow && updates.available && !updates.dismissed && (updates.phase !== "idle" || !sessions.activeTab)}<UpdateToast />{/if}
  {#if vault.unlocked && !onboarding}<TransferPill />{/if}
  {#if files.clash && vault.unlocked}{#key files.clash}<ClashDialog question={files.clash} onanswer={(a) => files.answerClash(a)} />{/key}{/if}
  <Toaster />
  <CloseGuard />
  <TabSwitcher />
  <SelectMenu />
</div>

<style>
  .home {
    position: absolute;
    inset: 0;
    z-index: 1;
    display: flex;
    background: var(--bg);
    border-radius: inherit;
  }
  /* Behind another page it keeps its place, and costs nothing to lay out or recolour. */
  .home[inert] {
    content-visibility: hidden;
  }
  .app-root {
    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    color: var(--text);
    background: var(--surface-1);
  }
  .stage {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .sheet {
    /* Room for the window's own buttons, at the top right of whatever is there. */
    --wc: 126px;

    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
    margin: 8px 8px 8px 0;
    overflow: hidden;
    background: var(--bg);
    border-radius: var(--radius-sheet);
    box-shadow: var(--shadow-sheet);
  }
  main {
    border-radius: inherit;
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }
  .beside main,
  .bare .sheet {
    --wc: 0px;
  }
  .rail-right .sheet {
    --wc: 0px;

    margin: 8px 0 8px 8px;
  }
  /* Folded, the menu has room for the close button only: the others go on the sheet, clear of
     its edge. */
  .rail-right:not(.bare, .rail-hides):has(:global(nav.rail.folded)) {
    & .sheet {
      --wc: 84px;
    }
    & .controls :global(.close) {
      margin-left: 22px;
    }
  }
  /* A Mac has its buttons at the left: over the menu, or over what is there instead of it. */
  :global([data-system="mac"]) :is(.sheet, .beside main) {
    --wc: 0px !important;
  }
  :global([data-system="mac"]) .app-root:is(.rail-right, .rail-hides) .stage {
    --wl: 76px;
  }
  :global([data-system="mac"]) .app-root.bare .sheet,
  :global([data-system="mac"]) .app-root.full .stage {
    --wl: 0px;
  }
  .rail-hides .sheet {
    margin-inline: 8px;
  }
  .rail-right.rail-hides .sheet {
    --wc: 126px;
  }
  .bare .sheet {
    margin-top: 0;
  }
  .controls {
    position: absolute;
    top: calc(8px + (var(--head) - 38px) / 2);
    right: 16px;
    /* Over the profile chooser too: the window can always be closed. */
    z-index: 61;
  }
  /* Before anything is open, the top of the window still moves it. */
  .grab {
    position: absolute;
    inset: 0 0 auto;
    z-index: 54;
    height: 48px;
  }
  /* A panel over the page: the page keeps its buttons clear of it. */
  @media (max-width: 1000px) {
    .beside main {
      --wc: 126px;
    }
  }
</style>
