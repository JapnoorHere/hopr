import { memory } from "$features/history/memory.svelte";
/**
 * Vault lifecycle on the UI side: onboarding → unlock → app, plus lock (manual, idle).
 * Activity pings keep the backend's auto-lock timer fresh while the user works.
 */
import { type AppError, commands, events, inTauri, type VaultStatus } from "$lib/ipc";
import { system } from "$lib/platform";
import { readText, removeKey, writeText } from "$lib/storage";
import { toast } from "$lib/ui/toast.svelte";
import { isMainWindow, isQuickWindow } from "$lib/window";

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export function wrap<T>(
  res: { status: "ok"; data: T } | { status: "error"; error: AppError },
): Result<T> {
  return res.status === "ok" ? { ok: true, data: res.data } : { ok: false, error: res.error };
}

const ACTIVITY_PING_MS = 30_000;

/** Remembers "Just give me a terminal" for this profile. */
const GUEST_KEY = "hopsh.guest";

class VaultStore {
  /** `null` until the first status call returns. */
  status = $state<VaultStatus | null>(null);
  /** Start-up is over: open, or it is clear what is asked for. */
  settled = $state(false);
  /** True once the app has been unlocked in this run (keeps sessions mounted behind the lock). */
  everUnlocked = $state(false);
  lockReason = $state<string | null>(null);
  /** Just created: keep onboarding up until the recovery key is acknowledged. */
  showRecovery = $state(false);

  /** Using terminals without a vault; one is made when something is first saved. */
  guest = $state(false);
  /** Windows Hello is asking. */
  asking = $state(false);

  #lastPing = 0;

  get unlocked(): boolean {
    return this.status?.unlocked ?? false;
  }

  /** Terminals can be used: unlocked, or there is no vault to unlock. */
  get open(): boolean {
    return this.unlocked || this.guest;
  }

  startGuest() {
    this.guest = true;
    writeText(GUEST_KEY, "1");
  }

  /** The vault was made, or the last terminal closed: from here on it's the usual Hopsh. */
  endGuest() {
    this.guest = false;
    this.showRecovery = false;
    removeKey(GUEST_KEY);
  }

  async init(): Promise<void> {
    if (!inTauri) {
      // Plain-browser preview: behave as an unlocked, empty vault.
      this.status = {
        exists: true,
        unlocked: true,
        remembered: false,
        helloReady: false,
        hello: false,
        autoLockMinutes: 0,
        clipboardClearSecs: 30,
        one: false,
        shared: false,
        masterOpen: false,
        offerJoin: false,
      };
      this.everUnlocked = true;
      this.settled = true;
      return;
    }
    await events.vaultLockedEvent.listen((e) => {
      this.#setUnlocked(false);
      memory.forget();
      this.lockReason = e.payload.reason;
    });
    await events.vaultUnlockedEvent.listen(() => void this.refresh());
    await this.refresh();
    if (this.status?.exists === false && readText(GUEST_KEY) === "1") this.guest = true;
    // Every window runs this; the main window (or the quick terminal opened on its own)
    // unlocks with the remembered key at startup. Windows Hello waits for the unlock screen.
    const s = this.status;
    if ((isMainWindow || isQuickWindow) && s?.exists && !s.unlocked && s.remembered && !s.hello)
      await this.unlockRemembered();
    this.settled = true;
    const onActivity = () => this.activity();
    window.addEventListener("keydown", onActivity, { passive: true, capture: true });
    window.addEventListener("pointerdown", onActivity, { passive: true, capture: true });
  }

  async refresh(): Promise<void> {
    const res = await commands.vaultStatus();
    if (res.status === "ok") {
      this.status = res.data;
      if (res.data.unlocked) this.everUnlocked = true;
    }
  }

  #setUnlocked(unlocked: boolean) {
    // A lock takes the master key too.
    if (this.status)
      this.status = { ...this.status, unlocked, masterOpen: unlocked && this.status.masterOpen };
    if (unlocked) {
      this.everUnlocked = true;
      this.lockReason = null;
    }
  }

  /** The key was to be kept, but the system may have no place for it (small Linux desktops). */
  async #checkRemembered() {
    await this.refresh();
    if (this.status?.remembered) return;
    toast.error(
      system === "linux"
        ? "This computer can't remember it: no password store is running, such as GNOME Keyring or KWallet. Your password always works."
        : "This computer's password store didn't take the key. Your password always works.",
    );
  }

  /** Create the vault; with `remember`, this device unlocks without the password next time.
   *  `one`: the password opens all profiles made later too. */
  async create(password: string, remember = false, one = false): Promise<Result<string>> {
    const res = wrap(await commands.vaultCreate(password, remember, one));
    if (res.ok) {
      this.showRecovery = true;
      if (this.status)
        this.status = { ...this.status, exists: true, remembered: remember, one, shared: one };
      this.#setUnlocked(true);
      if (remember) void this.#checkRemembered();
      else void this.refresh();
    }
    return res;
  }

  /** One more profile that the master password opens; it is only needed after a lock. */
  async createShared(password: string | null): Promise<Result<null>> {
    const res = wrap(await commands.vaultCreateShared(password));
    if (res.ok) {
      this.showRecovery = true;
      await this.refresh();
      this.#setUnlocked(true);
    }
    return res;
  }

  async unlock(password: string, remember: boolean): Promise<Result<null>> {
    const res = wrap(await commands.vaultUnlock(password, remember));
    if (res.ok) {
      if (this.status) this.status = { ...this.status, remembered: remember || this.status.hello };
      this.#setUnlocked(true);
      if (remember) void this.#checkRemembered();
    }
    return res;
  }

  /** With the key this computer keeps. Windows Hello asks first, if that is on. */
  async unlockRemembered(): Promise<Result<null>> {
    this.asking = this.status?.hello ?? false;
    const res = wrap(await commands.vaultUnlockRemembered());
    this.asking = false;
    if (res.ok) this.#setUnlocked(true);
    else if (this.status && !this.status.hello) this.status = { ...this.status, remembered: false };
    return res;
  }

  async recover(recoveryKey: string, newPassword: string): Promise<Result<null>> {
    const res = wrap(await commands.vaultRecover(recoveryKey, newPassword));
    if (res.ok) {
      if (this.status) this.status = { ...this.status, remembered: false };
      this.#setUnlocked(true);
    }
    return res;
  }

  async changePassword(current: string, next: string): Promise<Result<null>> {
    return wrap(await commands.vaultChangePassword(current, next));
  }

  async setAutoLock(minutes: number): Promise<Result<null>> {
    const res = wrap(await commands.vaultSetAutoLock(minutes));
    if (res.ok && this.status) this.status = { ...this.status, autoLockMinutes: minutes };
    return res;
  }

  async setClipboardClear(seconds: number): Promise<Result<null>> {
    const res = wrap(await commands.vaultSetClipboardClear(seconds));
    if (res.ok && this.status) this.status = { ...this.status, clipboardClearSecs: seconds };
    return res;
  }

  /** This profile keeps its own password; it isn't asked again. */
  async noJoin() {
    if (this.status) this.status = { ...this.status, offerJoin: false };
    await commands.vaultNoJoin();
  }

  /** Unlock with Windows Hello from now on (it asks once to be sure), or stop. */
  async setHello(on: boolean): Promise<Result<null>> {
    this.asking = on;
    const res = wrap(await commands.vaultSetHello(on));
    this.asking = false;
    if (res.ok && this.status) this.status = { ...this.status, hello: on, remembered: on };
    return res;
  }

  async forgetDevice(): Promise<void> {
    await commands.vaultForgetDevice();
    if (this.status) this.status = { ...this.status, remembered: false };
  }

  async lock(): Promise<void> {
    if (!inTauri || !this.unlocked) return;
    await commands.vaultLock();
    this.lockReason = "manual";
    this.#setUnlocked(false);
  }

  activity() {
    const now = Date.now();
    if (!inTauri || !this.unlocked || now - this.#lastPing < ACTIVITY_PING_MS) return;
    this.#lastPing = now;
    void commands.vaultActivity();
  }
}

export const vault = new VaultStore();
