/** One password for all profiles, or one for each: what is chosen, and how each profile opens. */
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { commands, inTauri, type LockKind, type PasswordsView, type Profile } from "$lib/ipc";
import { vault, wrap } from "./vault.svelte";

/** A dialog that changes how profiles open. */
export type Changing =
  | { to: "one" }
  /** One profile, or (null) all of them. */
  | { to: "own"; id: string | null }
  | { to: "join"; id: string };

class PasswordsStore {
  changing = $state<Changing | null>(null);
  view = $state<PasswordsView | null>(null);

  get one(): boolean {
    return vault.status?.one ?? false;
  }

  async load() {
    if (!inTauri) return;
    const r = wrap(await commands.passwordsGet());
    if (r.ok) this.view = r.data;
  }

  lockOf(id: string): LockKind | null {
    return this.view?.profiles.find((p) => p.id === id)?.lock ?? null;
  }

  busy(id: string): boolean {
    return this.view?.profiles.find((p) => p.id === id)?.busy ?? false;
  }

  /** Opening this profile asks for a password. */
  asks(p: Profile): boolean {
    if (p.id === profiles.current) return !!vault.status?.exists && !vault.open;
    if (profiles.openOf(p.id)?.unlocked) return false;
    const lock = this.lockOf(p.id);
    const typed = this.view?.masterOpen ?? vault.status?.masterOpen;
    return lock === "own" || (lock === "master" && !typed);
  }

  with(lock: LockKind): Profile[] {
    return profiles.list.filter((p) => this.lockOf(p.id) === lock);
  }

  /** What the open profile's password is called: only one that opens several is a master. */
  get label(): string {
    if (vault.status?.shared) return "Master password";
    return profiles.list.length > 1 ? `Password for ${profileName(profiles.active)}` : "Password";
  }
}

export const passwords = new PasswordsStore();

/** "Personal", "Personal and Lab", "Personal, Work and Lab". */
export function nameList(list: Profile[]): string {
  const names = list.map((p) => profileName(p));
  return names.length < 2
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
