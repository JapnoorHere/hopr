/** What the palette offers: before typing, while typing, and for one host. */

import { history } from "$features/history/history.svelte";
import { sshCommand } from "$features/hosts/chain";
import { configAddress, configs } from "$features/hosts/configs.svelte";
import { hostAddress } from "$features/hosts/describe";
import { library } from "$features/hosts/library.svelte";
import { offerFor } from "$features/hosts/offer";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import {
  ArrowRight,
  ClockCounterClockwise,
  Copy,
  FileText,
  FolderOpen,
  HardDrives,
  Key,
  PencilSimple,
  Plus,
  Terminal,
  TerminalWindow,
} from "$lib/icons";
import type { ConfigHost, Host } from "$lib/ipc";
import { type Command, shortcuts } from "$lib/shortcuts";
import { commandIcon } from "./icons";
import type { Rankable, Section } from "./rank";

export interface Item extends Rankable {
  icon: typeof Plus;
  keys?: string;
  /** A saved host: → opens what else can be done with it. */
  host?: Host;
  run: () => void;
}

/** Tabs are listed by name, so "Go to tab 3" would only repeat them. */
const HIDDEN = /^palette$|^tab\.goto\./;

const commandItem = (c: Command, section = "Commands"): Item => ({
  id: `cmd:${c.id}`,
  section,
  title: c.title,
  words: c.group,
  icon: commandIcon(c.id),
  keys: shortcuts.keysOf(c)[0],
  run: c.run,
});

const hostItem = (h: Host, section = "Servers"): Item => ({
  id: `host:${h.id}`,
  section,
  title: h.label,
  detail: hostAddress(h),
  words: `${h.tags.join(" ")} ${h.environment === "none" ? "" : h.environment}`,
  icon: HardDrives,
  host: h,
  run: () => library.connect(h),
});

function tabItems(skipCurrent: boolean): Item[] {
  return sessions.tabs.flatMap((t, i) => {
    if (skipCurrent && t.key === sessions.activeKey) return [];
    const s = sessions.session(t.focused);
    return [
      {
        id: `tab:${t.key}`,
        section: "Open tabs",
        title: s?.label ?? "Servers",
        detail: `Tab ${i + 1}`,
        icon: s ? TerminalWindow : HardDrives,
        keys:
          i < 8
            ? shortcuts.keysOf({
                id: `tab.goto.${i + 1}`,
                title: "",
                group: "",
                keys: [`Ctrl+${i + 1}`],
                run: () => {},
              })[0]
            : undefined,
        run: () => sessions.activate(t.key),
      },
    ];
  });
}

/** What people usually do next: in a terminal, and elsewhere. */
const IN_TERMINAL = [
  "session.reconnect",
  "pane.split.right",
  "pane.split.down",
  "term.find",
  "files",
  "snippets",
];
const ELSEWHERE = ["host.new", "local", "workspace.restore", "import", "files", "settings"];

export function opening(): Section<Item>[] {
  const recent = library.hosts
    .filter((h) => h.lastConnectedAt)
    .sort((a, b) => ((a.lastConnectedAt ?? "") < (b.lastConnectedAt ?? "") ? 1 : -1))
    .slice(0, 5);
  const commands = shortcuts.all();
  const suggested = (sessions.active ? IN_TERMINAL : ELSEWHERE).flatMap((id) => {
    const c = commands.find((x) => x.id === id);
    return c ? [commandItem(c, "Suggested")] : [];
  });
  return [
    { name: "Open tabs", items: tabItems(true).slice(0, 5) },
    { name: "Recent servers", items: recent.map((h) => hostItem(h, "Recent servers")) },
    { name: "Suggested", items: suggested },
  ].filter((s) => s.items.length);
}

export const commandItems = () =>
  shortcuts
    .all()
    .filter((c) => !HIDDEN.test(c.id))
    .map((c) => commandItem(c));

const configItem = (c: ConfigHost): Item => ({
  id: `config:${c.alias}`,
  section: "Servers",
  title: c.alias,
  detail: `${configAddress(c)} · SSH config`,
  icon: FileText,
  run: () => configs.connect(c),
});

export const hostItems = () => [
  ...library.hosts.map((h) => hostItem(h)),
  ...configs.list.map(configItem),
];

export const everything = () => [...tabItems(false), ...hostItems(), ...commandItems()];

/** Connect to (or save) an address that isn't a saved host. */
export function offerItem(text: string): Item | null {
  const offer = offerFor(text, library.hosts);
  if (!offer) return null;
  const base = { id: "offer", section: "New connection" };
  if (offer.kind === "connect") {
    const { host, port, username } = offer.line;
    return {
      ...base,
      title: `Connect to ${offer.text}`,
      icon: ArrowRight,
      run: () => sessions.open({ kind: "quick", host, port: port ?? 22, username }),
    };
  }
  return {
    ...base,
    title: offer.kind === "save" ? `Save ${offer.text} as a server` : `New server at ${offer.host}`,
    detail: offer.kind === "save" ? "With its options" : "Add a user to connect right away",
    icon: Plus,
    run: () => library.newHost(offer.line),
  };
}

export const historyItem = (text: string): Item => ({
  id: "history",
  section: "Elsewhere",
  title: `Search history for “${text}”`,
  icon: ClockCounterClockwise,
  run: () => {
    history.query = text;
    history.host = null;
    shell.drawer = "history";
    void history.show("commands");
  },
});

async function copy(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  library.flash(`${what} copied`);
}

/** Everything else a host can do, after →. */
export function hostActions(h: Host): Item[] {
  const section = h.label;
  const item = (
    id: string,
    title: string,
    icon: typeof Plus,
    run: () => void,
    detail?: string,
  ) => ({
    id: `act:${id}`,
    section,
    title,
    icon,
    run,
    detail,
  });
  const items = [
    item("connect", "Connect", TerminalWindow, () => library.connect(h), hostAddress(h)),
  ];
  if (h.protocol === "ssh")
    items.push(item("files", "Files", FolderOpen, () => void library.browse(h)));
  items.push(item("edit", "Edit", PencilSimple, () => (library.editing = h.id)));
  if (h.protocol !== "serial") {
    items.push(
      item("address", "Copy address", Copy, () => void copy(h.hostname, "Address"), h.hostname),
      item(
        "command",
        "Copy as a command",
        Terminal,
        () => void copy(sshCommand(h, library.hosts), "Command"),
      ),
    );
  }
  if (h.hasPassword)
    items.push(item("password", "Copy password", Key, () => void library.copyPassword(h)));
  return items;
}
