/** The open tabs: their split layouts, the session in front, closing, reopening and tearing off. */

import { emitTo } from "@tauri-apps/api/event";
import { SvelteMap } from "svelte/reactivity";
import {
  type Direction,
  equal,
  insert,
  type Layout,
  neighbor,
  nudge,
  pane,
  panes,
  remove,
  replace,
  type Side,
  split,
  swap,
} from "$features/workspace/layout";
import { loadTab, type SavedTab, type SavedWorkspace, saveTab } from "$features/workspace/snapshot";
import { commands } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { windowLabel } from "$lib/window";
import {
  type Adopted,
  forgetSession,
  type QuickDraft,
  setInFront,
  type TabTarget,
  TerminalSession,
} from "./terminal-session.svelte";

/** A tab: a split layout of panes (each a session) with one focused pane. */
export class Tab {
  readonly key: string = crypto.randomUUID();
  layout = $state<Layout>() as Layout;
  focused = $state("");
  /** Pane shown full-size, if any. */
  zoomed = $state<string | null>(null);

  /** The name you gave it; it wins over what the program says. */
  name = $state<string | null>(null);
  moving = $state(false);
  query = $state("");

  get isHome(): boolean {
    return this.focused === "";
  }

  constructor(first = "") {
    this.layout = pane(first);
    this.focused = first;
  }
}

const MAX_CLOSED = 10;

class SessionsStore {
  tabs = $state<Tab[]>([]);
  #activeKey = $state<string | null>(null);
  /** Tabs that have been in front, the latest first. */
  #recent: string[] = [];
  /** The tab whose name is being typed. */
  renaming = $state<string | null>(null);
  /** Where in the strip a tab dragged here from another window will land. */
  arrival = $state<{ at: number; title: string } | null>(null);
  /** Where that tab was last held, for when it lands a moment after the preview ends. */
  #landing: { at: number; until: number } | null = null;
  /** The tab that came from another window last (Undo sends that one back). */
  #arrived: Tab | null = null;
  #sessions = new SvelteMap<string, TerminalSession>();
  /** Recently closed tabs' targets, newest last (Reopen closed tab). */
  #closed: TabTarget[] = [];

  /** Active tab key; null shows the hosts screen. */
  get activeKey(): string | null {
    return this.#activeKey;
  }

  set activeKey(key: string | null) {
    this.#activeKey = key;
    if (key) this.#recent = [key, ...this.#recent.filter((k) => k !== key)];
  }

  /** The open terminals, the one used last first; those not looked at yet come last. */
  get byUse(): Tab[] {
    const at = (tab: Tab) => {
      const i = this.#recent.indexOf(tab.key);
      return i === -1 ? this.#recent.length : i;
    };
    return [...this.sessionTabs].sort((a, b) => at(a) - at(b));
  }

  get selectedTab(): Tab | null {
    return this.tabs.find((t) => t.key === this.activeKey) ?? null;
  }

  get activeTab(): Tab | null {
    const tab = this.selectedTab;
    return tab && !tab.isHome ? tab : null;
  }

  get sessionTabs(): Tab[] {
    return this.tabs.filter((tab) => !tab.isHome);
  }

  /** The focused pane's session in the active tab. */
  get active(): TerminalSession | null {
    const tab = this.activeTab;
    return tab ? (this.#sessions.get(tab.focused) ?? null) : null;
  }

  /** Every open session, in tab and pane order. */
  get list(): TerminalSession[] {
    return this.tabs.flatMap((t) => this.panesOf(t));
  }

  panesOf(tab: Tab): TerminalSession[] {
    return panes(tab.layout).flatMap((k) => this.#sessions.get(k) ?? []);
  }

  session(key: string): TerminalSession | undefined {
    return this.#sessions.get(key);
  }

  /** What a tab is called: your name for it, the program's title, or the place it is on. */
  nameOf(tab: Tab): string {
    const s = this.session(tab.focused);
    return tab.name ?? s?.title ?? s?.label ?? "Servers";
  }

  tabOf(session: TerminalSession): Tab | undefined {
    return this.tabs.find((t) => panes(t.layout).includes(session.key));
  }

  open(target: TabTarget, password: string | null = null, replaceHome = true): TerminalSession {
    const session = new TerminalSession(target, password);
    this.#sessions.set(session.key, session);
    const selected = this.selectedTab;
    if (replaceHome && selected?.isHome) {
      selected.layout = pane(session.key);
      selected.focused = session.key;
      selected.query = "";
    } else {
      const tab = new Tab(session.key);
      this.tabs.push(tab);
      this.activeKey = tab.key;
    }
    return session;
  }

  activate(key: string) {
    this.activeKey = key;
  }

  newTab() {
    const tab = new Tab();
    this.tabs.push(tab);
    this.activeKey = tab.key;
    return tab;
  }

  /** Show an existing Hosts tab, or open one. Editing a failed connection gets its own tab. */
  showHome(prefill: QuickDraft | null = null) {
    const existing = prefill ? undefined : this.tabs.find((tab) => tab.isHome);
    const tab = existing ?? this.newTab();
    this.activeKey = tab.key;
    if (prefill?.host) {
      const user = prefill.username ? `${prefill.username}@` : "";
      const port = prefill.port && prefill.port !== 22 ? `:${prefill.port}` : "";
      tab.query = user + prefill.host + port;
    }
  }

  /** Split the focused pane: `target` (else the same place) beside (`row`) or below it. */
  split(dir: "row" | "column", target?: TabTarget) {
    const tab = this.activeTab;
    const from = this.active;
    if (!tab || !from || tab.moving) return;
    const session = new TerminalSession(target ?? from.here);
    this.#sessions.set(session.key, session);
    tab.layout = split(tab.layout, from.key, dir, session.key);
    tab.zoomed = null;
    tab.focused = session.key;
  }

  focus(session: TerminalSession) {
    const tab = this.tabOf(session);
    if (!tab) return;
    tab.focused = session.key;
    this.activeKey = tab.key;
  }

  /** Move focus to the neighboring pane. */
  move(dir: Direction) {
    const tab = this.activeTab;
    if (!tab) return;
    const next = neighbor(tab.layout, tab.focused, dir);
    if (next) {
      tab.focused = next;
      if (tab.zoomed) tab.zoomed = next;
    }
  }

  toggleZoom() {
    const tab = this.activeTab;
    if (!tab || panes(tab.layout).length < 2) return;
    tab.zoomed = tab.zoomed ? null : tab.focused;
  }

  /** Show one pane alone, or all of them again. */
  zoom(session: TerminalSession) {
    this.focus(session);
    this.toggleZoom();
  }

  /** Two panes of a tab trade places. */
  swapPanes(a: TerminalSession, b: TerminalSession) {
    const tab = this.tabOf(a);
    if (!tab || tab !== this.tabOf(b)) return;
    tab.layout = swap(tab.layout, a.key, b.key);
    tab.focused = a.key;
  }

  /** Move a pane beside another one of the same tab. */
  movePane(session: TerminalSession, target: TerminalSession, side: Side) {
    const tab = this.tabOf(session);
    if (!tab || session === target || tab !== this.tabOf(target)) return;
    const rest = remove(tab.layout, session.key);
    if (!rest) return;
    tab.layout = insert(rest, target.key, side, pane(session.key));
    tab.zoomed = null;
    tab.focused = session.key;
  }

  /** Every pane of the tab in front gets the same space. */
  equalPanes() {
    const tab = this.activeTab;
    if (tab) tab.layout = equal(tab.layout);
  }

  /** Move the divider beside the focused pane a step. */
  resizePane(dir: Direction) {
    const tab = this.activeTab;
    if (tab && !tab.zoomed) tab.layout = nudge(tab.layout, tab.focused, dir);
  }

  /** Next/previous tab, wrapping around. */
  cycle(step: number) {
    if (this.tabs.length === 0) return;
    const i = this.tabs.findIndex((t) => t.key === this.activeKey);
    const n = this.tabs.length;
    this.activeKey = this.tabs[(((i === -1 ? 0 : i + step) % n) + n) % n]?.key ?? null;
  }

  /** Tab by 1-based position; 9 always means the last tab. */
  goto(n: number) {
    const tab = n === 9 ? this.tabs.at(-1) : this.tabs[n - 1];
    if (tab) this.activeKey = tab.key;
  }

  reopenClosed() {
    const target = this.#closed.pop();
    if (target) this.open(target);
  }

  get canReopen(): boolean {
    return this.#closed.length > 0;
  }

  /** Reconnect in place. Saved hosts and local shells need nothing; quick connect reuses a
   *  password still held, or lets the server prompt. */
  retry(old: TerminalSession) {
    const tab = this.tabOf(old);
    const next = new TerminalSession(old.target, old.takePassword());
    this.#sessions.set(next.key, next);
    void old.close();
    this.#sessions.delete(old.key);
    if (!tab) {
      const t = new Tab(next.key);
      this.tabs.push(t);
      this.activeKey = t.key;
      return;
    }
    tab.layout = replace(tab.layout, old.key, next.key);
    if (tab.focused === old.key) tab.focused = next.key;
    if (tab.zoomed === old.key) tab.zoomed = next.key;
  }

  /** Close one pane; the tab goes when its last pane does. */
  async close(session: TerminalSession) {
    const tab = this.tabOf(session);
    if (tab?.moving) return;
    this.#sessions.delete(session.key);
    if (tab) {
      const layout = remove(tab.layout, session.key);
      if (layout) {
        tab.layout = layout;
        if (tab.zoomed === session.key) tab.zoomed = null;
        if (tab.focused === session.key) tab.focused = panes(layout)[0] ?? "";
      } else {
        this.#forget(tab, session.here);
      }
    }
    await session.close();
  }

  /** Close a whole tab and every pane in it. */
  async closeTab(tab: Tab) {
    if (tab.moving) return;
    const members = this.panesOf(tab);
    for (const s of members) this.#sessions.delete(s.key);
    this.#forget(tab, members.find((s) => s.key === tab.focused)?.here ?? members[0]?.here);
    await Promise.all(members.map((s) => s.close()));
  }

  /** Tabs and splits as a saveable workspace (targets only, never secrets). */
  snapshot(): SavedWorkspace {
    const tabs: SavedTab[] = [];
    let active = 0;
    for (const tab of this.sessionTabs) {
      const saved = saveTab(
        tab.layout,
        tab.focused,
        tab.zoomed,
        (k) => this.#sessions.get(k)?.here,
      );
      if (!saved) continue;
      if (tab.name) saved.name = tab.name;
      if (tab.key === this.activeKey) active = tabs.length;
      tabs.push(saved);
    }
    return { version: 1, tabs, active };
  }

  /** Open a saved workspace's tabs after the current ones. `resolve` refreshes a target
   *  (current host label, trail) or drops it (host deleted). `texts`: what each terminal showed
   *  last time, by its old key. */
  restore(
    ws: SavedWorkspace,
    resolve: (t: TabTarget) => TabTarget | null,
    texts?: ReadonlyMap<string, string>,
  ): number {
    let opened = 0;
    let activate: string | null = null;
    ws.tabs.forEach((saved, i) => {
      const loaded = loadTab(saved, (target, pane) => {
        const t = resolve(target);
        if (!t) return null;
        const s = new TerminalSession(t);
        const text = texts?.get(saved.keys?.[pane] ?? "");
        if (text) s.showKept(text);
        this.#sessions.set(s.key, s);
        return s.key;
      });
      if (!loaded) return;
      const tab = new Tab(loaded.focused);
      tab.layout = loaded.layout;
      tab.focused = loaded.focused;
      tab.zoomed = loaded.zoomed;
      tab.name = saved.name ?? null;
      this.tabs.push(tab);
      opened++;
      if (i === ws.active || activate === null) activate = tab.key;
    });
    if (activate) {
      const first = this.tabs[0];
      if (first?.isHome && !first.query && this.tabs.length === opened + 1) {
        this.tabs.shift();
      }
      this.activeKey = activate;
    }
    return opened;
  }

  /** Move a tab, live, to a new window: output is held while the window opens, then the
   *  new window replays the scrollback and takes over the sessions. */
  tearOff(tab: Tab): Promise<boolean> {
    return this.#moveOut(tab, (h) => commands.windowTearOff(h));
  }

  /** A tab dropped outside this window at a point relative to its content: it joins
   *  the Hopsh window whose tab bar is there, or opens in a new window at that spot. */
  dropOutside(tab: Tab, x: number, y: number): Promise<boolean> {
    return this.#moveOut(tab, (h) => commands.windowTabDrop(h, x, y));
  }

  /** Move a tab to a window of its own, and offer to take it back. */
  async #moveOut(
    tab: Tab,
    open: (h: string) => ReturnType<typeof commands.windowTearOff>,
  ): Promise<boolean> {
    let label = "";
    const at = this.tabs.indexOf(tab);
    const moved = await this.#handOff(tab, async (h) => {
      const res = await open(h);
      if (res.status === "ok") label = res.data;
      return res;
    });
    if (moved && this.tabs.length > 0) {
      toast.info("Moved to a new window", {
        label: "Undo",
        run: () => {
          this.#landing = { at, until: Date.now() + 15_000 };
          void emitTo(label, "tab-join-event", { to: windowLabel });
        },
      });
    }
    return moved;
  }

  /** Another window asked this one's tab to come over (its title bar was dropped on that
   *  window's tabs, or the move here was undone). */
  joinTo(window: string) {
    const tab = this.#arrived && this.tabs.includes(this.#arrived) ? this.#arrived : this.activeTab;
    if (tab) void this.sendTo(tab, window);
  }

  /** A tab from another window is held over this one's tabs (or left: null). */
  hold(arrival: { at: number; title: string } | null) {
    if (arrival) this.#landing = { at: arrival.at, until: Date.now() + 15_000 };
    this.arrival = arrival;
  }

  /** Move tabs to another open window (tab menu, "Move to window"). */
  sendTo(tab: Tab, window: string): Promise<boolean> {
    return this.#handOff(tab, (h) => commands.windowTabSend(h, window));
  }

  /** Split a tab's focused pane (tab menu): the tab comes to the front first. */
  splitTab(tab: Tab, dir: "row" | "column") {
    this.activeKey = tab.key;
    this.split(dir);
  }

  /** A new tab on the same target as a tab's focused pane, right after it. */
  duplicate(tab: Tab) {
    const from = this.session(tab.focused);
    if (!from) return;
    this.open(from.here, null, false);
    const made = this.tabs.at(-1);
    if (made) this.moveTab(made, this.tabs.indexOf(tab) + 1);
  }

  /** Take one pane out of its split into a tab of its own, right after the tab it was in. */
  paneToTab(session: TerminalSession) {
    const from = this.tabOf(session);
    if (!from || from.moving) return;
    const layout = remove(from.layout, session.key);
    if (!layout) return; // already alone
    from.layout = layout;
    if (from.zoomed) from.zoomed = null;
    if (from.focused === session.key) from.focused = panes(layout)[0] ?? "";
    // Drawn by its new tab's terminal from now on.
    session.carryScreen();
    const tab = new Tab(session.key);
    this.tabs.splice(this.tabs.indexOf(from) + 1, 0, tab);
    this.activeKey = tab.key;
  }

  /** Every pane of a split tab back into a tab of its own. */
  separate(tab: Tab) {
    const keys = panes(tab.layout);
    const keep = keys.includes(tab.focused) ? tab.focused : keys[0];
    // Reverse: each new tab goes right after this one, so they end up in pane order.
    for (const k of [...keys].reverse()) {
      const s = this.session(k);
      if (s && k !== keep) this.paneToTab(s);
    }
    this.activeKey = tab.key;
  }

  /** Close every tab but this one. */
  async closeOthers(tab: Tab) {
    await Promise.all(this.tabs.filter((t) => t !== tab).map((t) => this.closeTab(t)));
    this.activeKey = tab.key;
  }

  /** Close the tabs after this one. */
  async closeRight(tab: Tab) {
    const i = this.tabs.indexOf(tab);
    await Promise.all(this.tabs.slice(i + 1).map((t) => this.closeTab(t)));
  }

  /** Move a tab to position `to` in the strip. */
  moveTab(tab: Tab, to: number) {
    const from = this.tabs.indexOf(tab);
    const at = Math.max(0, Math.min(this.tabs.length - 1, to));
    if (from === -1 || from === at) return;
    this.tabs.splice(from, 1);
    this.tabs.splice(at, 0, tab);
  }

  /** Drop a whole tab beside a pane of another tab: its panes join that tab as a split. */
  mergeInto(tab: Tab, target: TerminalSession, side: Side) {
    const into = this.tabOf(target);
    if (
      !into ||
      into === tab ||
      into.moving ||
      tab.moving ||
      tab.isHome ||
      !this.tabs.includes(tab)
    )
      return;
    // Its panes are drawn by the other tab's terminals from now on.
    for (const s of this.panesOf(tab)) s.carryScreen();
    into.layout = insert(into.layout, target.key, side, tab.layout);
    into.zoomed = null;
    into.focused = tab.focused;
    this.tabs.splice(this.tabs.indexOf(tab), 1);
    this.activeKey = into.key;
  }

  /** Hold a tab's output, package it (targets, live ids, scrollback) and give it to `send`;
   *  once another window has it, it leaves this one. */
  async #handOff(
    tab: Tab,
    send: (
      handoff: string,
    ) => Promise<{ status: "ok" } | { status: "error"; error: { message: string } }>,
  ): Promise<boolean> {
    if (tab.moving || !this.tabs.includes(tab)) return false;
    const members = this.panesOf(tab);
    if (members.some((s) => !s.id && s.state.kind !== "failed" && s.state.kind !== "closed")) {
      toast.info("Wait for the connection to open before moving this tab");
      return false;
    }
    tab.moving = true;
    const live = members.filter(
      (s) => s.id && s.state.kind !== "closed" && s.state.kind !== "failed",
    );
    let transferred = false;
    try {
      if (tab.isHome) {
        const res = await send(
          JSON.stringify({
            home: { query: tab.query },
            adopted: [],
          }),
        );
        if (res.status === "error") {
          toast.error(res.error.message);
          return false;
        }
        transferred = true;
        this.#forget(tab, undefined);
        return true;
      }
      for (const s of live) s.flushAcks();
      const held = await commands.sessionDetach(live.map((s) => s.id as string));
      if (held.status === "error") {
        toast.error(held.error.message);
        return false;
      }
      // Let output already in flight to this window land before taking the snapshot.
      await new Promise((r) => setTimeout(r, 60));
      const byKey = new Map(members.map((s) => [s.key, s]));
      const saved = saveTab(tab.layout, tab.focused, tab.zoomed, (k) => byKey.get(k)?.here);
      if (!saved) return false;
      if (tab.name) saved.name = tab.name;
      const keys = panes(tab.layout).filter((k) => byKey.has(k));
      const adopted = keys.map((k) => {
        const s = byKey.get(k);
        return s?.id ? { id: s.id, state: s.state, scrollback: s.serialize() } : null;
      });
      const res = await send(JSON.stringify({ tab: saved, adopted }));
      if (res.status === "error") {
        toast.error(res.error.message);
        return false;
      }
      transferred = true;
      for (const s of members) {
        this.#sessions.delete(s.key);
        if (s.id) forgetSession(s.id);
      }
      this.#forget(tab, undefined);
      return true;
    } catch {
      toast.error("Could not move the tab to the destination window");
      return false;
    } finally {
      if (!transferred) await Promise.allSettled(live.map((s) => s.reattach()));
      tab.moving = false;
    }
  }

  async takeHandoffs() {
    for (
      let data = await commands.windowHandoffTake();
      data;
      data = await commands.windowHandoffTake()
    ) {
      this.adopt(data);
    }
  }

  /** In a torn-off window: take over the tab handed to it. */
  adopt(handoff: string): boolean {
    let data:
      | { home: { query: string }; adopted: [] }
      | { tab: SavedTab; adopted: (Adopted | null)[] };
    try {
      data = JSON.parse(handoff);
    } catch {
      return false;
    }
    if (!data || typeof data !== "object") return false;
    if ("home" in data) {
      if (!data.home) return false;
      const { query } = data.home;
      if (typeof query !== "string") return false;
      const tab = this.newTab();
      tab.query = query;
      return true;
    }
    const loaded = loadTab(data.tab, (target, i) => {
      const s = new TerminalSession(target, null, data.adopted[i] ?? null);
      this.#sessions.set(s.key, s);
      return s.key;
    });
    if (!loaded) return false;
    const tab = new Tab(loaded.focused);
    tab.layout = loaded.layout;
    tab.focused = loaded.focused;
    tab.zoomed = loaded.zoomed;
    tab.name = data.tab.name ?? null;
    const spot = this.#landing && this.#landing.until > Date.now() ? this.#landing.at : Infinity;
    this.tabs.splice(Math.min(spot, this.tabs.length), 0, tab);
    this.#landing = null;
    this.arrival = null;
    this.#arrived = tab;
    this.activeKey = tab.key;
    return true;
  }

  #forget(tab: Tab, target: TabTarget | undefined) {
    const i = this.tabs.indexOf(tab);
    if (i === -1) return;
    this.tabs.splice(i, 1);
    this.#recent = this.#recent.filter((k) => k !== tab.key);
    if (target) {
      this.#closed.push(target);
      if (this.#closed.length > MAX_CLOSED) this.#closed.shift();
    }
    if (this.activeKey === tab.key) {
      this.activeKey = this.tabs[Math.min(i, this.tabs.length - 1)]?.key ?? null;
    }
  }
}

export const sessions = new SessionsStore();
setInFront((s) => sessions.active === s);
