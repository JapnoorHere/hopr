/**
 * Profiles: separate vaults, each in its own data folder (see src-tauri/src/profiles.rs).
 * Switching happens in place: the backend moves to the chosen profile and the page reloads (no
 * restart, the window stays). The picker shows at start-up.
 */
import { wrap } from "$features/vault/vault.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { inkOn, type ThemeSpec } from "$lib/design/themes";
import { commands, inTauri, type Profile } from "$lib/ipc";
import { motion } from "$lib/platform";
import { SWITCHED_KEY, safeSessionStorage, setStorageScope, writeJson } from "$lib/storage";
import { toast } from "$lib/ui/toast.svelte";
import { isMainWindow } from "$lib/window";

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
  var hoprCover: ((to: Opening, arriving: boolean) => () => void) | undefined;
  /** After a switch: takes the "Opening" screen away. */
  var hoprArrived: (() => void) | undefined;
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
  /** A switch is under way (the page reloads into the other profile). */
  switching = $state<string | null>(null);

  active = $derived(this.list.find((p) => p.id === this.current) ?? null);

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
    this.picking = isMainWindow && v.askNow;
    setStorageScope(v.current);
  }

  async refresh() {
    if (!inTauri) return;
    const v = await commands.profilesGet();
    this.list = v.profiles;
    this.askAtStart = v.askAtStart;
    this.always = v.always;
  }

  async create(name: string, color: string) {
    const r = wrap(await commands.profileCreate(name, color));
    if (r.ok) await this.refresh();
    return r;
  }

  async update(id: string, patch: { name?: string; color?: string }) {
    const r = wrap(await commands.profileUpdate(id, patch.name ?? null, patch.color ?? null));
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

  /** Open a profile: the current one just closes the picker; another is opened in place. */
  async open(id: string) {
    if (id === this.current) {
      this.picking = false;
      return { ok: true as const, data: null };
    }
    // One at a time: a second click while one opens changes nothing.
    if (this.switching) return { ok: true as const, data: null };
    this.switching = id;
    const to = this.#opening(id);
    const uncover = globalThis.hoprCover?.(to, false);
    await new Promise((r) => setTimeout(r, to.fade));
    const r = wrap(await commands.profileSwitch(id));
    // It can fail before anything changed, or once the other profile is the open one.
    if (!r.ok && (await commands.profilesGet()).current === this.current) {
      this.switching = null;
      uncover?.();
      return r;
    }
    // Every store (hosts, tabs, theme, saved layout) starts again for the new profile; the
    // page that arrives begins with the same screen.
    writeJson(SWITCHED_KEY, to, safeSessionStorage());
    location.reload();
    return r;
  }

  #opening(id: string): Opening {
    const p = this.list.find((x) => x.id === id);
    const { bg, text, accent } = p?.look ?? appearance.appSpec;
    const color = p?.color ?? accent;
    return {
      name: profileName(p),
      initial: p ? initial(p) : "?",
      color,
      ink: inkOn(color),
      bg,
      text,
      accent,
      motion: document.documentElement.dataset.motion ?? "full",
      fade: motion(FADE_MS),
    };
  }

  /** Open a profile in a window of its own; everything here keeps running. */
  async openWindow(id: string): Promise<boolean> {
    const r = wrap(await commands.profileOpenWindow(id));
    if (!r.ok) toast.error(r.error.message);
    return r.ok;
  }

  /** Keep the open profile's colours in the registry, so the picker can draw it. */
  #lastLook = "";
  syncLook(spec: ThemeSpec) {
    if (!inTauri) return;
    const look = { bg: spec.bg, text: spec.text, accent: spec.accent };
    const key = JSON.stringify(look);
    if (key === this.#lastLook) return;
    this.#lastLook = key;
    void commands.profileSetLook(look).then(() => this.refresh());
  }
}

export const profiles = new ProfilesStore();

/** What to show for a profile's name (the original data starts unnamed: "Personal"). */
export function profileName(p: Profile | null | undefined): string {
  return p?.name || "Personal";
}

/** The avatar letter. */
export function initial(p: Profile): string {
  return (profileName(p).trim()[0] ?? "?").toUpperCase();
}
