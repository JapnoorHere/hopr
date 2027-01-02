/**
 * Every app action as a palette command with a default shortcut (HOPSH_PLAN §11, adapted:
 * app chords use Ctrl+Shift so plain Ctrl stays with the shell).
 */
import { broadcast } from "$features/broadcast/broadcast.svelte";
import { grouprun } from "$features/grouprun/grouprun.svelte";
import { history } from "$features/history/history.svelte";
import { library } from "$features/hosts/library.svelte";
import { palette } from "$features/palette/palette-state.svelte";
import { files } from "$features/sftp/files.svelte";
import { layout } from "$features/shell/layout.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { closing } from "$features/terminal/closing.svelte";
import { prefs } from "$features/terminal/prefs.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { SHELL_NAMES, type ShellKind, SNIPPETS } from "$features/terminal/shellint";
import { tabSwitch } from "$features/terminal/tabswitch.svelte";
import { vault } from "$features/vault/vault.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { FAMILIES, MODES } from "$lib/design/theme";
import { saveText } from "$lib/download";
import { fullscreen } from "$lib/fullscreen.svelte";
import { inTauri, commands as ipc } from "$lib/ipc";
import { type Command, shortcuts } from "$lib/shortcuts";
import { readText, writeText } from "$lib/storage";
import { toast } from "$lib/ui/toast.svelte";
import { isMainWindow, isQuickWindow } from "$lib/window";
import { localShells } from "./shells";
import { workspaces } from "./workspaces.svelte";

export { localShells };

/** Open a local shell in a new tab: `id`, or the best one. False when there is none. */
export async function openLocalShell(id?: string): Promise<boolean> {
  const shells = await localShells();
  const s = shells.find((x) => x.id === id) ?? shells[0];
  if (s) sessions.open({ kind: "local", shellId: s.id, label: s.name });
  return !!s;
}

/** A new tab: Home, or a shell while there is no vault to have servers in. */
export function openTab() {
  if (vault.guest) void openLocalShell();
  // Open terminals are a list in the side menu, where an empty tab would only be in the way.
  else if (!layout.current.tabsOnTop) sessions.showHome();
  else sessions.newTab();
}

/** The quick terminal keeps Settings and its tabs, panes and terminal keys (no hosts, other
 * drawers or palette). */
const QUICK_COMMANDS =
  /^(settings|local|view\.fullscreen$|tab\.(new|tearoff|duplicate|close|reopen|next|prev|goto\.\d)|pane\.|term\.|font\.)/;

const hasTab = () => sessions.activeTab !== null;
const hasSplit = () =>
  sessions.activeTab ? sessions.panesOf(sessions.activeTab).length > 1 : false;

export function registerAppCommands(): () => void {
  const list: Command[] = [
    // General
    {
      id: "palette",
      title: "Search",
      group: "General",
      keys: ["Ctrl+Shift+P"],
      run: () => palette.show(),
    },
    {
      id: "hosts",
      title: "Home",
      group: "General",
      keys: ["Ctrl+Shift+N", "Ctrl+Shift+H"],
      run: () => sessions.showHome(),
    },
    { id: "host.new", title: "New server", group: "General", run: () => (library.editing = "new") },
    // Window
    {
      id: "view.fullscreen",
      title: "Toggle full screen",
      group: "Window",
      keys: ["F11"],
      when: () => inTauri,
      run: () => void fullscreen.toggle(),
    },
    {
      id: "view.rail.autohide",
      title: "Hide or show the side menu by itself",
      group: "Window",
      run: () => layout.update({ railAutoHide: !layout.current.railAutoHide }),
    },
    {
      id: "view.tabs",
      title: "Open terminals as tabs along the top, or in the side menu",
      group: "Window",
      run: () => layout.update({ tabsOnTop: !layout.current.tabsOnTop }),
    },
    {
      id: "view.details",
      title: "Details of this terminal",
      group: "Window",
      when: () => !!sessions.active,
      run: () => (shell.details = !shell.details),
    },
    {
      id: "view.rail.side",
      title: "Move the side menu to the other side",
      group: "Window",
      run: () => layout.update({ railSide: layout.current.railSide === "left" ? "right" : "left" }),
    },
    {
      id: "keys",
      title: "Keys",
      group: "General",
      run: () => shell.toggle("keys"),
    },
    {
      id: "import",
      title: "Import servers",
      group: "General",
      run: () => shell.toggle("import"),
    },
    {
      id: "hosts.export",
      title: "Export servers as SSH config",
      group: "General",
      run: async () => {
        const r = await library.exportHosts("ssh_config", []);
        if (r.ok) saveText("hopsh_ssh_config", r.data);
      },
    },
    {
      id: "key.deploy",
      title: "Install a key on a server…",
      group: "General",
      run: () => {
        const t = sessions.active?.target;
        library.deploying = { hostId: t?.kind === "host" ? t.hostId : null, keyId: null };
      },
    },
    {
      id: "files",
      title: "Files",
      group: "General",
      keys: ["Ctrl+Shift+O"],
      when: () => inTauri,
      run: () => {
        const s = sessions.active;
        shell.drawer = "files";
        // Start where the terminal is (shell integration reports its folder).
        if (s?.target.kind === "host") void files.open(s.target.hostId, s.cwd);
      },
    },
    {
      id: "snippets",
      title: "Saved commands",
      group: "General",
      keys: ["Ctrl+Shift+S"],
      when: () => inTauri,
      run: () => shell.toggle("snippets"),
    },
    {
      id: "tunnels",
      title: "Tunnels",
      group: "General",
      keys: ["Ctrl+Shift+U"],
      when: () => inTauri,
      run: () => shell.toggle("tunnels"),
    },
    {
      id: "history",
      title: "History",
      group: "General",
      keys: ["Ctrl+Shift+Y"],
      when: () => inTauri,
      run: () => shell.toggle("history"),
    },
    {
      id: "recordings",
      title: "Recordings",
      group: "General",
      when: () => inTauri,
      run: () => {
        shell.drawer = "history";
        void history.show("recordings");
      },
    },
    {
      id: "audit",
      title: "Audit log",
      group: "General",
      run: () => shell.openSettings("security"),
    },
    {
      id: "tab.tearoff",
      title: "Move terminal to a new window",
      group: "Tabs",
      keys: ["Ctrl+Shift+M"],
      when: () => inTauri && !!sessions.selectedTab,
      run: () => {
        const tab = sessions.selectedTab;
        if (tab) void sessions.tearOff(tab);
      },
    },
    {
      id: "workspace.restore",
      title: "Open last time’s terminals again",
      group: "Workspaces",
      keys: ["Ctrl+Shift+R"],
      when: () => isMainWindow,
      run: () => {
        workspaces.restoreLast();
      },
    },
    {
      id: "workspace.save",
      title: "Save workspace…",
      group: "Workspaces",
      when: () => sessions.sessionTabs.length > 0,
      run: () => {
        shell.openSettings("workspaces");
        setTimeout(() =>
          document.querySelector<HTMLInputElement>('[aria-label="Workspace name"]')?.focus(),
        );
      },
    },
    {
      id: "quick.toggle",
      title: "Quick terminal",
      group: "General",
      when: () => inTauri,
      run: () => void ipc.quickToggle(),
    },
    {
      id: "settings",
      title: "Settings",
      group: "General",
      keys: ["Ctrl+,"],
      run: () => shell.toggle("settings"),
    },
    {
      id: "lock",
      title: "Lock Hopsh",
      group: "General",
      keys: ["Ctrl+Shift+L"],
      run: () => void vault.lock(),
    },
    {
      id: "local",
      title: "New terminal on this computer",
      group: "General",
      keys: ["Ctrl+Shift+`"],
      run: () => void openLocalShell(),
    },
    {
      id: "term.clearBuffer",
      title: "Clear terminal buffer",
      group: "Terminal",
      keys: ["Ctrl+Shift+K"],
      when: () => !!sessions.active,
      run: () => sessions.active?.clearBuffer(),
    },
    {
      id: "window.new",
      title: "New Hopsh window",
      group: "Window",
      when: () => inTauri,
      run: () =>
        void ipc.windowNew().then((result) => {
          if (result.status === "error") toast.error(result.error.message);
        }),
    },
    // Tabs
    {
      id: "tab.new",
      title: "New connection",
      group: "Tabs",
      keys: ["Ctrl+Shift+T"],
      run: openTab,
    },
    {
      id: "tab.duplicate",
      title: "Open the same terminal again",
      group: "Tabs",
      when: hasTab,
      run: () => {
        const s = sessions.active;
        if (s) sessions.open(s.here);
      },
    },
    {
      id: "pane.totab",
      title: "Move pane to its own terminal",
      group: "Panes",
      when: hasSplit,
      run: () => {
        const s = sessions.active;
        if (s) sessions.paneToTab(s);
      },
    },
    {
      id: "tab.separate",
      title: "Give every pane its own terminal",
      group: "Panes",
      when: hasSplit,
      run: () => {
        const t = sessions.activeTab;
        if (t) sessions.separate(t);
      },
    },
    {
      id: "pane.close",
      title: "Close pane",
      group: "Tabs",
      keys: ["Ctrl+Shift+W"],
      when: hasTab,
      run: () => {
        const s = sessions.active;
        if (s) void closing.pane(s);
      },
    },
    {
      id: "tab.rename",
      title: "Rename terminal",
      group: "Tabs",
      when: hasTab,
      run: () => {
        sessions.renaming = sessions.activeKey;
      },
    },
    {
      id: "tab.close",
      title: "Close terminal",
      group: "Tabs",
      when: hasTab,
      run: () => {
        const t = sessions.activeTab;
        if (t) void closing.tab(t);
      },
    },
    {
      id: "tab.reopen",
      title: "Reopen the last closed terminal",
      group: "Tabs",
      keys: ["Ctrl+Shift+Alt+T"],
      when: () => sessions.canReopen,
      run: () => sessions.reopenClosed(),
    },
    {
      id: "tab.next",
      title: "Next terminal",
      group: "Tabs",
      keys: ["Ctrl+Tab"],
      run: () => tabSwitch.step(1),
    },
    {
      id: "tab.prev",
      title: "Previous terminal",
      group: "Tabs",
      keys: ["Ctrl+Shift+Tab"],
      run: () => tabSwitch.step(-1),
    },
    ...Array.from({ length: 9 }, (_, i) => ({
      id: `tab.goto.${i + 1}`,
      title: i === 8 ? "Go to last tab" : `Go to tab ${i + 1}`,
      group: "Tabs",
      keys: [`Ctrl+${i + 1}`],
      when: () => sessions.tabs.length > 0,
      run: () => sessions.goto(i + 1),
    })),
    // Panes
    {
      id: "pane.split.right",
      title: "Split pane right",
      group: "Panes",
      keys: ["Ctrl+Shift+D"],
      when: hasTab,
      run: () => sessions.split("row"),
    },
    {
      id: "pane.split.down",
      title: "Split pane down",
      group: "Panes",
      keys: ["Ctrl+Shift+E"],
      when: hasTab,
      run: () => sessions.split("column"),
    },
    {
      id: "pane.focus.left",
      title: "Focus pane left",
      group: "Panes",
      keys: ["Ctrl+Alt+ArrowLeft"],
      when: hasSplit,
      run: () => sessions.move("left"),
    },
    {
      id: "pane.focus.right",
      title: "Focus pane right",
      group: "Panes",
      keys: ["Ctrl+Alt+ArrowRight"],
      when: hasSplit,
      run: () => sessions.move("right"),
    },
    {
      id: "pane.focus.up",
      title: "Focus pane up",
      group: "Panes",
      keys: ["Ctrl+Alt+ArrowUp"],
      when: hasSplit,
      run: () => sessions.move("up"),
    },
    {
      id: "pane.focus.down",
      title: "Focus pane down",
      group: "Panes",
      keys: ["Ctrl+Alt+ArrowDown"],
      when: hasSplit,
      run: () => sessions.move("down"),
    },
    ...(["left", "right", "up", "down"] as const).map((dir) => ({
      id: `pane.resize.${dir}`,
      title: `Move the divider ${dir}`,
      group: "Panes",
      keys: [`Ctrl+Shift+Alt+Arrow${dir[0]?.toUpperCase()}${dir.slice(1)}`],
      when: hasSplit,
      run: () => sessions.resizePane(dir),
    })),
    {
      id: "pane.equal",
      title: "Make panes equal",
      group: "Panes",
      when: hasSplit,
      run: () => sessions.equalPanes(),
    },
    {
      id: "pane.zoom",
      title: "Zoom pane",
      group: "Panes",
      keys: ["Ctrl+Shift+Enter"],
      when: hasSplit,
      run: () => sessions.toggleZoom(),
    },
    // Terminal
    {
      id: "term.find",
      title: "Find in output",
      group: "Terminal",
      keys: ["Ctrl+Shift+F"],
      when: hasTab,
      run: () => sessions.active?.find(),
    },
    {
      id: "term.copy",
      title: "Copy selection",
      group: "Terminal",
      keys: ["Ctrl+Shift+C"],
      when: hasTab,
      run: () => sessions.active?.copy(),
    },
    {
      id: "term.paste",
      title: "Paste",
      group: "Terminal",
      keys: ["Ctrl+Shift+V"],
      when: hasTab,
      run: () => sessions.active?.paste(),
    },
    {
      id: "term.selectall",
      title: "Select all output",
      group: "Terminal",
      keys: ["Ctrl+Shift+A"],
      when: hasTab,
      run: () => sessions.active?.selectAll(),
    },
    {
      id: "term.mark",
      title: "Select with the keyboard",
      group: "Terminal",
      keys: ["Ctrl+Shift+Space"],
      when: hasTab,
      run: () => sessions.active?.markMode(),
    },
    {
      id: "font.bigger",
      title: "Zoom in",
      group: "Terminal",
      keys: ["Ctrl+=", "Ctrl+Shift+="],
      run: () => prefs.zoom(1),
    },
    {
      id: "font.smaller",
      title: "Zoom out",
      group: "Terminal",
      keys: ["Ctrl+-"],
      run: () => prefs.zoom(-1),
    },
    {
      id: "font.reset",
      title: "Reset zoom",
      group: "Terminal",
      keys: ["Ctrl+0"],
      run: () => prefs.zoom(0),
    },
    {
      id: "term.prompt.prev",
      title: "Previous prompt",
      group: "Terminal",
      keys: ["Ctrl+Shift+ArrowUp"],
      // Without shell integration the keys stay with the shell (word selection).
      when: () => !!sessions.active?.hasPrompts,
      run: () => sessions.active?.jumpPrompt(-1),
    },
    {
      id: "term.prompt.next",
      title: "Next prompt",
      group: "Terminal",
      keys: ["Ctrl+Shift+ArrowDown"],
      when: () => !!sessions.active?.hasPrompts,
      run: () => sessions.active?.jumpPrompt(1),
    },
    ...(Object.keys(SNIPPETS) as ShellKind[]).map((kind) => ({
      id: `term.integrate.${kind}`,
      title: `Enable shell integration here (${SHELL_NAMES[kind]})`,
      group: "Terminal",
      when: () => sessions.active?.state.kind === "ready" && !sessions.active.integrated,
      run: () => {
        // A leading space keeps the line out of shell history (and Hopsh's).
        sessions.active?.write(new TextEncoder().encode(` ${SNIPPETS[kind]}\r`));
      },
    })),
    // Broadcast & run on hosts
    {
      id: "broadcast.tab",
      title: "Broadcast typing to this tab's panes",
      group: "Broadcast",
      keys: ["Ctrl+Shift+B"],
      when: () => !broadcast.active && hasSplit(),
      run: () => void broadcast.startTab(),
    },
    {
      id: "broadcast.all",
      title: "Broadcast typing to every session",
      group: "Broadcast",
      when: () => !broadcast.active && sessions.list.length > 1,
      run: () => void broadcast.startAll(),
    },
    {
      id: "broadcast.stop",
      title: "Stop broadcasting",
      group: "Broadcast",
      keys: ["Ctrl+Shift+B"],
      when: () => broadcast.active,
      run: () => broadcast.stop(),
    },
    {
      id: "grouprun",
      title: "Run a command on servers…",
      group: "Broadcast",
      when: () => inTauri,
      run: () => grouprun.show(),
    },
    // Session
    {
      id: "session.record",
      title: "Record this session",
      group: "Session",
      when: () => inTauri && !!sessions.active?.id && !sessions.active.recording,
      run: () => void sessions.active?.toggleRecording(),
    },
    {
      id: "session.record.stop",
      title: "Stop recording",
      group: "Session",
      when: () => !!sessions.active?.recording,
      run: () => void sessions.active?.toggleRecording(),
    },
    {
      id: "session.reconnect",
      title: "Reconnect",
      group: "Session",
      when: () => {
        const k = sessions.active?.state.kind;
        return k === "closed" || k === "failed";
      },
      run: () => {
        const s = sessions.active;
        if (s) sessions.retry(s);
      },
    },
    // Appearance
    ...FAMILIES.map((t) => ({
      id: `theme.${t.id}`,
      title: `Theme: ${t.name}`,
      group: "Appearance",
      run: () => appearance.update({ theme: t.id }),
    })),
    ...MODES.map((mode) => ({
      id: `theme.mode.${mode}`,
      title: {
        system: "Follow the system's light or dark",
        light: "Light mode",
        dark: "Dark mode",
      }[mode],
      group: "Appearance",
      run: () => appearance.update({ mode }),
    })),
  ];
  if (!isQuickWindow) return shortcuts.register(list);
  // In the quick terminal a new tab is a new local shell (there is no hosts screen).
  return shortcuts.register(
    list
      .filter((c) => QUICK_COMMANDS.test(c.id))
      .map((c) =>
        c.id === "tab.new" ? { ...c, run: () => void openLocalShell(quickShell()) } : c,
      ),
  );
}

const QUICK_SHELL_KEY = "hopsh.quick.shell";

/** The shell the quick terminal's new tabs open: the one picked last. */
export function quickShell(): string | undefined {
  return readText(QUICK_SHELL_KEY) ?? undefined;
}

export function setQuickShell(id: string) {
  writeText(QUICK_SHELL_KEY, id);
}
