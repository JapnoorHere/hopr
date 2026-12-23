<script lang="ts">
import { getCurrentWindow } from "@tauri-apps/api/window";
import { untrack } from "svelte";
import BroadcastBanner from "$features/broadcast/BroadcastBanner.svelte";
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import RunOnHosts from "$features/grouprun/RunOnHosts.svelte";
import HistoryPage from "$features/history/HistoryPage.svelte";
import { history } from "$features/history/history.svelte";
import { historyPrefs } from "$features/history/prefs.svelte";
import Replay from "$features/history/Replay.svelte";
import HostDetails from "$features/hosts/HostDetails.svelte";
import HostEditor from "$features/hosts/HostEditor.svelte";
import HostsView from "$features/hosts/HostsView.svelte";
import { hostlist } from "$features/hosts/hostlist.svelte";
import ImportDialog from "$features/hosts/ImportDialog.svelte";
import { library } from "$features/hosts/library.svelte";
import InstallKey from "$features/keys/InstallKey.svelte";
import KeysPage from "$features/keys/KeysPage.svelte";
import Palette from "$features/palette/Palette.svelte";
import { palette } from "$features/palette/palette-state.svelte";
import ProfilePicker from "$features/profiles/ProfilePicker.svelte";
import { profiles } from "$features/profiles/profiles.svelte";
import SwitchCover from "$features/profiles/SwitchCover.svelte";
import SettingsPage from "$features/settings/SettingsPage.svelte";
import UpdateToast from "$features/settings/UpdateToast.svelte";
import { updates } from "$features/settings/updates.svelte";
import ClashDialog from "$features/sftp/ClashDialog.svelte";
import FilesPage from "$features/sftp/FilesPage.svelte";
import { files } from "$features/sftp/files.svelte";
import TransferPill from "$features/sftp/TransferPill.svelte";
import { transfers } from "$features/sftp/transfers.svelte";
import FullscreenHeader from "$features/shell/FullscreenHeader.svelte";
import Rail from "$features/shell/Rail.svelte";
import StatusBar from "$features/shell/StatusBar.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import TitleBar from "$features/shell/TitleBar.svelte";
import RunSnippet from "$features/snippets/RunSnippet.svelte";
import SnippetsPage from "$features/snippets/SnippetsPage.svelte";
import { snippets } from "$features/snippets/snippets.svelte";
import { syncStore } from "$features/sync/sync.svelte";
import CloseGuard from "$features/terminal/CloseGuard.svelte";
import { closing } from "$features/terminal/closing.svelte";
import { sessions } from "$features/terminal/session.svelte";
import TunnelsPage from "$features/tunnels/TunnelsPage.svelte";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import NeedVault from "$features/vault/NeedVault.svelte";
import Onboarding from "$features/vault/Onboarding.svelte";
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
const protectedView = $derived(
  !vault.open || onboarding || profiles.picking || profiles.switching !== null,
);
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

$effect(() => registerAppCommands());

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
// The profile picker draws each profile in its own theme: keep this one's colours saved.
$effect(() => {
  if (isMainWindow) profiles.syncLook(appearance.profileSpec);
});
$effect(() => {
  if (isMainWindow && library.loaded) profiles.countHosts(library.hosts.length);
});
// The profile picker is outside any profile: it shows Hopr's own look.
$effect(() => {
  const picking = profiles.picking;
  untrack(() => appearance.setAppOnly(picking));
});
// Sync on unlock and every few minutes; stop when locked (main window only).
$effect(() => {
  if (!isMainWindow) return;
  if (vault.unlocked) void syncStore.start();
  else syncStore.stop();
});
// Tunnels marked "start when Hopr unlocks" (main window only; they run in the backend).
$effect(() => {
  if (vault.unlocked && isMainWindow) void tunnels.autostart();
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
  if (!vault.unlocked || onboarding || profiles.switching) return;
  workspaces.changed(JSON.stringify(sessions.snapshot()), isMainWindow);
});

// Terminals' text for the next start, when that is wanted.
$effect(() => {
  if (vault.unlocked && !onboarding && workspaces.ready) return keepTextRunning();
});

// Something was opened from outside (`hopr ssh web-01`, a folder in Explorer).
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
      title: `Snippet: ${s.folder ? `${s.folder} / ` : ""}${s.name}`,
      group: "Snippets",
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
      const hides = isMainWindow && (await commands.desktopPrefs()).closeToTray;
      if (!hides && !(await closing.allowed(sessions.list))) return;
      if (vault.unlocked && !profiles.switching) {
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
  void getCurrentWindow().setTitle(label ? `Hopr — ${label}` : "Hopr");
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
  {#if shell.drawer === "settings"}
    <SettingsPage />
  {:else if shell.drawer === "keys"}
    <KeysPage />
  {:else if shell.drawer === "import"}
    <ImportDialog />
  {:else if shell.drawer === "files"}
    <FilesPage />
  {:else if shell.drawer === "history"}
    <HistoryPage />
  {:else if shell.drawer === "tunnels"}
    <TunnelsPage />
  {:else if shell.drawer === "snippets"}
    <SnippetsPage />
  {/if}
{/snippet}

<div class="app-root flex h-full flex-col bg-bg text-fg">
  <FullscreenHeader tucked={terminalFullscreen} {protectedView} broadcasting={broadcast.active}>
    <TitleBar showFocusedLabel={terminalFullscreen} acceptDrop={!protectedView} plain={onboarding || profiles.picking} />
  </FullscreenHeader>
  <div class="relative flex min-h-0 flex-1">
    {#if profiles.picking}<ProfilePicker dismissible={profiles.fromMenu} />{/if}
    {#if profiles.switching}<SwitchCover />{/if}
    {#if onboarding}
      <Onboarding />
    {:else if vault.status}
      {#if vault.everUnlocked || vault.guest}
        <div class="flex min-h-0 min-w-0 flex-1" class:opacity-0={fullscreen.on && protectedView} inert={fullscreen.on && protectedView}>
          {#if !fullscreen.on || (!protectedView && !terminalFullscreen)}<Rail />{/if}
          <main class="flex min-w-0 flex-1 flex-col">
            {#if !shell.page && !sessions.selectedTab?.isHome}<BroadcastBanner />{/if}
            <div class="relative flex min-h-0 flex-1">
            <!-- Every session stays mounted so background tabs keep their scrollback. -->
            <!-- What a page covers can't be typed into or tabbed to. -->
            <div class="contents" inert={!!shell.page || grouprun.open}>
              {#each sessions.sessionTabs as tab (tab.key)}
                <Workspace {tab} visible={tab.key === sessions.activeKey} immersive={terminalFullscreen} />
              {/each}
            </div>
            {#if shell.page && !needsVault}{@render drawer()}{/if}
            {#if grouprun.open && !needsVault}<RunOnHosts />{/if}
            {#if history.replaying}{#key history.replaying}<Replay name={history.replaying} />{/key}{/if}
            {#if sessions.selectedTab?.isHome && !needsVault}
              <div class="contents" inert={!!shell.page || grouprun.open}>
                {#key sessions.selectedTab.key}
                  <HostsView tab={sessions.selectedTab} />
                {/key}
              </div>
            {/if}
            </div>
          </main>
          <!-- Side panels dock to the right of the content, full height. -->
          {#if needsVault}
            <NeedVault oncancel={withoutVault} />
          {:else if library.editing !== null}
            {#key library.editing}
              <HostEditor id={library.editing === "new" ? null : library.editing} />
            {/key}
          {:else if library.deploying}
            <!-- Asked for another host while it is open: start over with that one. -->
            {#key library.deploying}<InstallKey hostId={library.deploying.hostId} keyId={library.deploying.keyId} />{/key}
          {:else if viewed && !shell.drawer}
            <HostDetails host={viewed} />
          {/if}
          {#if !shell.page && !needsVault}{@render drawer()}{/if}
        </div>
      {/if}
      {#if !vault.open}
        <UnlockScreen />
      {/if}
    {/if}
  </div>
  {#if !fullscreen.on && vault.open && !onboarding && !profiles.picking}<StatusBar />{/if}
  {#if snippets.pending && vault.unlocked}{#key snippets.pending.snippet}<RunSnippet run={snippets.pending} />{/key}{/if}
  {#if palette.open && vault.open}<Palette />{/if}
  {#if isMainWindow && updates.available && !updates.dismissed && (updates.phase !== "idle" || !sessions.activeTab)}<UpdateToast />{/if}
  {#if vault.unlocked && !onboarding}<TransferPill />{/if}
  {#if files.clash && vault.unlocked}{#key files.clash}<ClashDialog question={files.clash} onanswer={(a) => files.answerClash(a)} />{/key}{/if}
  <Toaster />
  <CloseGuard />
  <SelectMenu />
</div>
