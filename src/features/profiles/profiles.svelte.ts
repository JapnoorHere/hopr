/**
 * Profiles: separate vaults, each in its own data folder and with its own terminals (see
 * src-tauri/src/rooms.rs). A window belongs to one profile: going to another one brings up that
 * one's window, and nothing that runs here stops. The picker shows at start-up.
 */
import { wrap } from "$features/vault/vault.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { commands, events, inTauri, type OpenProfile, type Profile } from "$lib/ipc";
import { follow } from "$lib/ipc/listen";
import { motion } from "$lib/platform";
import { SWITCHED_KEY, safeSessionStorage, setStorageScope, writeJson } from "$lib/storage";
import { toast } from "$lib/ui/toast.svelte";
import { initials, profileName } from "./initials";

export { profileName } from "./initials";

/** What the "Opening" screen shows; drawn by public/start.js on both sides of the reload. */
interface Opening {
  name: string;
  initial: string;
  color: string;
  ink: string;
  bg: string;
  text: string;
  accent: string;
  motion: string;
  /** Milliseconds; 0 when nothing should move. */
  fade: number;
}
declare global {
  var hopshCover: ((to: Opening, arriving: boolean) => () => void) | undefined;
  /** After the page loaded again: takes the "Opening" screen away. */
  var hopshArrived: (() => void) | undefined;
}
const FADE_MS = 140;

class ProfilesStore {
  list = $state<Profile[]>([]);
  current = $state("default");
  askAtStart = $state(true);
  /** The profile that opens at every start, when one was chosen. */
  always = $state<string | null>(null);
  /** The picker is showing (at start-up, or opened from the switcher). */
  picking = $state(false);
  /** The picker was opened from the switcher (so it can be dismissed). */
  fromMenu = $state(false);
  /** The profile that is opening. */
  switching = $state<string | null>(null);
  /** This page is about to load again, for another profile or from the start. */
  leaving = $state(false);
  /** The open profiles, and what runs in them. */
  running = $state<OpenProfile[]>([]);

  active = $derived(this.list.find((p) => p.id === this.current) ?? null);

  /** An open profile's terminals and the like; undefined while it is closed. */
  openOf(id: string): OpenProfile | undefined {
    return this.running.find((r) => r.id === id);
  }

  /** Keep what runs elsewhere up to date while it is on screen. */
  watch(): () => void {
    if (!inTauri) return () => {};
    void this.refresh();
    const timer = setInterval(() => void this.refresh(), 2000);
    return () => clearInterval(timer);
  }

  /** Show the picker over what is open. */
  pick() {
    this.fromMenu = true;
    this.picking = true;
  }

  /** Before anything reads browser storage: which profile is open, and should we ask. */
  async load() {
    if (!inTauri) return;
    const v = await commands.profilesGet();
    this.list = v.profiles;
    this.current = v.current;
    this.askAtStart = v.askAtStart;
    this.always = v.always;
    this.running = v.open;
    this.picking = v.askNow;
    setStorageScope(v.current);
    // Another window renamed, added, opened or closed one.
    follow(events.profilesChangedEvent, () => void this.refresh());
  }

  async refresh() {
    if (!inTauri) return;
    const v = await commands.profilesGet();
    this.list = v.profiles;
    this.askAtStart = v.askAtStart;
    this.always = v.always;
    this.running = v.open;
  }

  async create(name: string) {
    const r = wrap(await commands.profileCreate(name));
    if (r.ok) await this.refresh();
    return r;
  }

  async rename(id: string, name: string) {
    const r = wrap(await commands.profileRename(id, name));
    if (r.ok) await this.refresh();
    return r;
  }

  async remove(id: string) {
    const r = wrap(await commands.profileDelete(id));
    if (r.ok) await this.refresh();
    return r;
  }

  /** At a start: ask, always open one profile, or (neither) the one used last. */
  async setStart(ask: boolean, always: string | null) {
    this.askAtStart = ask;
    this.always = always;
    wrap(await commands.profilesSetStart(ask, always));
  }

  /** How many hosts this profile has, for its tile. */
  #hosts = -1;
  countHosts(n: number) {
    if (!inTauri || n === this.#hosts) return;
    this.#hosts = n;
    void commands.profileSetHosts(n).then(() => this.refresh());
  }

  /** Go to a profile. Its window takes this one's place; what runs here goes on. */
  async open(id: string) {
    const done = { ok: true as const, data: null };
    // One at a time: a second click while one opens changes nothing.
    if (this.switching) return done;
    // Chosen at a start, nothing was opened here yet: this window turns to that profile.
    const starting = this.picking && !this.fromMenu;
    if (id === this.current) {
      this.picking = false;
      if (starting && inTauri) await commands.profileSwitch(id, false);
      return done;
    }
    this.switching = id;
    const to = this.#opening(id);
    const uncover = starting ? globalThis.hopshCover?.(to, false) : undefined;
    if (starting) await new Promise((r) => setTimeout(r, to.fade));
    const r = wrap(await commands.profileSwitch(id, false));
    if (r.ok && r.data) {
      // Every store (hosts, tabs, saved layout) starts again for that profile; the page that
      // arrives begins with the same screen.
      this.leaving = true;
      writeJson(SWITCHED_KEY, to, safeSessionStorage());
      location.reload();
      return done;
    }
    this.switching = null;
    uncover?.();
    if (!r.ok) return r;
    this.picking = false;
    void this.refresh();
    return done;
  }

  /** Open a profile in a window beside this one. */
  async openWindow(id: string): Promise<boolean> {
    if (this.switching) return false;
    this.switching = id;
    const r = wrap(await commands.profileSwitch(id, true));
    this.switching = null;
    if (!r.ok) toast.error(r.error.message);
    else void this.refresh();
    return r.ok;
  }

  /** Close a profile with all that runs in it. `sure`: that was said, and answered. */
  async close(id: string, sure: boolean) {
    const r = wrap(await commands.profileClose(id, sure));
    if (r.ok && r.data) this.#again();
    else if (r.ok) void this.refresh();
    return r;
  }

  /** Close this profile and open it again: a restored backup goes in. */
  async reopen() {
    const r = wrap(await commands.profileReopen());
    if (r.ok) this.#again();
    else toast.error(r.error.message);
  }

  #again() {
    this.leaving = true;
    location.reload();
  }

  #opening(id: string): Opening {
    const p = this.list.find((x) => x.id === id);
    const { bg, text, accent } = appearance.spec;
    return {
      name: profileName(p),
      initial: p ? initials(p, this.list) : "?",
      color: appearance.tokens.primary,
      ink: appearance.tokens["primary-fg"],
      bg,
      text,
      accent,
      motion: document.documentElement.dataset.motion ?? "full",
      fade: motion(FADE_MS),
    };
  }
}

export const profiles = new ProfilesStore();
