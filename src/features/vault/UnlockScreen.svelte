<script lang="ts">
import { untrack } from "svelte";
import ProfileAvatar from "$features/profiles/ProfileAvatar.svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { takeFocus } from "$lib/focus";
import { LockSimple, LockSimpleOpen, ScanSmiley, TerminalWindow } from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import { commands } from "$lib/ipc";
import { appear, pop } from "$lib/motion";
import { words } from "$lib/platform";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid } from "$lib/ui/form";
import Glow from "$lib/ui/Glow.svelte";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import Title from "$lib/ui/Title.svelte";
import { isMainWindow } from "$lib/window";
import { nameList, passwords } from "./passwords.svelte";
import { isMasterPasswordTooShort, MIN_MASTER_PASSWORD, strengthMeter } from "./strength";
import { vault } from "./vault.svelte";

let mode = $state<"password" | "recover">("password");
let password = $state("");
let remember = $state(vault.status?.remembered ?? false);
let recoveryKey = $state("");
let newPassword = $state("");
let confirm = $state("");
let busy = $state(false);
let errors = $state<FieldErrors<"password" | "recoveryKey" | "newPassword" | "confirm" | "form">>(
  {},
);
let form = $state<HTMLFormElement>();

/** Windows Hello is on and this computer has the key it guards. */
const hello = $derived(!!vault.status?.hello && vault.status.remembered);
/** The master password: it opens the others too. */
const shared = $derived(!!vault.status?.shared);
const several = $derived(isMainWindow && profiles.list.length > 1);
/** The one profile this password is for. */
const whose = $derived(several && !shared ? profiles.active : null);
const opens = $derived(shared && several ? passwords.with("master") : []);
$effect(() => void untrack(() => passwords.load()));
const running = $derived(sessions.list.filter((s) => s.state.kind === "ready").length);

async function askHello() {
  errors = {};
  const res = await vault.unlockRemembered();
  if (!res.ok && res.error.code !== "cancelled") errors = { form: res.error.message };
}
// When Hopsh has just started, Hello asks by itself. After a lock it waits: you may be leaving.
$effect(() => {
  if (!hello || vault.everUnlocked || !isMainWindow) return;
  const soon = setTimeout(() => void untrack(askHello), 400);
  return () => clearTimeout(soon);
});

const reason = $derived(
  vault.lockReason === "idle"
    ? "Locked after inactivity"
    : vault.lockReason === "manual"
      ? "Locked"
      : "Welcome back",
);

async function unlock(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!password) {
    errors.password = shared ? "Enter your master password" : "Enter the password";
    return focusFirstInvalid(form);
  }
  busy = true;
  const res = await vault.unlock(password, remember);
  busy = false;
  if (res.ok) password = "";
  else {
    // The likely mistake where most profiles share a password and this one doesn't.
    const own =
      vault.status?.one && !shared && /incorrect/i.test(res.error.message)
        ? `. ${profileName(profiles.active)} has its own password, not the master password.`
        : "";
    errors = { password: res.error.message + own };
    void focusFirstInvalid(form);
  }
}

async function recover(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!recoveryKey.trim()) errors.recoveryKey = "Enter the recovery key you saved";
  if (isMasterPasswordTooShort(newPassword))
    errors.newPassword = newPassword
      ? `Use at least ${MIN_MASTER_PASSWORD} characters`
      : "Choose a new password";
  else if (newPassword !== confirm)
    errors.confirm = confirm
      ? "The passwords don't match"
      : "Type the password again to confirm it";
  if (errors.recoveryKey || errors.newPassword || errors.confirm) return focusFirstInvalid(form);
  busy = true;
  const res = await vault.recover(recoveryKey, newPassword);
  busy = false;
  if (res.ok) {
    recoveryKey = "";
    newPassword = "";
    confirm = "";
  } else {
    errors = /recovery/i.test(res.error.message)
      ? { recoveryKey: res.error.message }
      : { form: res.error.message };
    void focusFirstInvalid(form);
  }
}

function switchMode(m: typeof mode) {
  mode = m;
  errors = {};
}
</script>

<div
  class="absolute inset-0 isolate z-50 flex bg-bg"
  role="dialog"
  aria-modal="true"
  aria-label="Unlock Hopsh"
  in:appear={{ y: 0, scale: 0.985, duration: 260 }}
  out:appear={{ y: 0, scale: 1.03, duration: 280 }}
>
  <Glow />
  <div class="m-auto flex w-full max-w-[448px] flex-col gap-7 px-6">
    {#if whose}
      <div class="flex items-center gap-4">
        <ProfileAvatar profile={whose} size={52} />
        <span class="min-w-0 flex-1 truncate text-lg font-normal text-fg">{profileName(whose)}</span>
        <button type="button" class="btn-secondary btn-sm" onclick={() => profiles.pick()}>Switch profile</button>
      </div>
    {:else}
      <div class="flex items-center justify-between">
        <span class="text-accent"><HopshMark size={52} animated /></span>
        {#if several}<button type="button" class="btn-secondary btn-sm" onclick={() => profiles.pick()}>Switch profile</button>{/if}
      </div>
    {/if}

    {#if mode === "password"}
      <form class="flex flex-col gap-5" onsubmit={unlock} novalidate bind:this={form}>
        <div>
          <div class="flex items-center gap-3">
            <!-- The lock opens as the screen fades away after unlocking. -->
            {#if vault.unlocked}
              <span class="grid text-success" in:pop><LockSimpleOpen size={26} /></span>
            {:else}
              <LockSimple size={26} class="text-muted" />
            {/if}
            <Title text={reason} />
          </div>
          {#if running}
            <p class="mt-2 text-base text-muted">{running} session{running === 1 ? " is" : "s are"} still running.</p>
          {/if}
        </div>
        <label class="field">
          <span class="font-normal text-fg">{passwords.label}</span>
          <PasswordInput
            bind:value={password}
            aria-label={passwords.label}
            autocomplete="current-password"
            autofocus
            aria-invalid={!!errors.password}
            oninput={() => (errors.password = undefined)}
          />
          <FieldError message={errors.password} />
          {#if opens.length > 1 && !errors.password}<span class="text-sm text-muted">Opens {nameList(opens)}.</span>{/if}
        </label>
        {#if !vault.status?.hello}
          <label class="check">
            <input type="checkbox" bind:checked={remember} />
            Remember on this computer
          </label>
        {/if}
        <FieldError message={errors.form} />
        <button type="submit" class="btn-primary" disabled={busy}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
        {#if hello}
          <button type="button" class="btn-secondary" disabled={vault.asking} onclick={askHello}>
            <ScanSmiley size={18} /> {vault.asking ? `Waiting for ${words.hello}…` : `Use ${words.hello}`}
          </button>
        {/if}
        <div class="flex flex-wrap justify-between gap-2">
          <button type="button" class="btn-ghost" onclick={() => switchMode("recover")}>Forgot your password?</button>
          <button type="button" class="btn-ghost" title="Opens the quick terminal. Your servers stay locked." onclick={() => void commands.quickToggle()}>
            <TerminalWindow size={18} /> Local terminal
          </button>
        </div>
      </form>
    {:else}
      <form class="flex flex-col gap-5" onsubmit={recover} novalidate bind:this={form}>
        <div>
          <Title text="Use your recovery key" />
          <p class="mt-2 text-base text-muted">Enter the recovery key you saved, then choose a new password{opens.length > 1 ? ` for ${nameList(opens)}` : ""}.</p>
        </div>
        <label class="field">
          <span class="font-normal text-fg">Recovery key</span>
          <input
            class="input font-mono"
            bind:value={recoveryKey}
            placeholder="XXXX-XXXX-XXXX-…"
            spellcheck="false"
            autocomplete="off"
            {@attach takeFocus}
            aria-invalid={!!errors.recoveryKey}
            oninput={() => (errors.recoveryKey = undefined)}
          />
          <FieldError message={errors.recoveryKey} />
        </label>
        <label class="field">
          <span class="font-normal text-fg">New {shared ? "master password" : "password"}</span>
          <PasswordInput
            bind:value={newPassword}
            aria-label="New password"
            autocomplete="new-password"
            aria-invalid={!!errors.newPassword}
            oninput={() => (errors.newPassword = undefined)}
            meter={strengthMeter(newPassword)}
          />
          <FieldError message={errors.newPassword} />
        </label>
        <label class="field">
          <span class="font-normal text-fg">Confirm</span>
          <PasswordInput
            bind:value={confirm}
            aria-label="Confirm new password"
            autocomplete="new-password"
            aria-invalid={!!errors.confirm}
            oninput={() => (errors.confirm = undefined)}
            matches={confirm === newPassword}
          />
          <FieldError message={errors.confirm} />
        </label>
        <FieldError message={errors.form} />
        <button type="submit" class="btn-primary" disabled={busy}>
          {busy ? "Recovering…" : "Set new password"}
        </button>
        <button type="button" class="btn-ghost self-start" onclick={() => switchMode("password")}>
          Back
        </button>
      </form>
    {/if}
  </div>
</div>

