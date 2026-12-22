<script lang="ts">
import { LockSimple, LockSimpleOpen, ScanSmiley, TerminalWindow } from "phosphor-svelte";
import { untrack } from "svelte";
import { sessions } from "$features/terminal/session.svelte";
import { takeFocus } from "$lib/focus";
import HoprMark from "$lib/icons/HoprMark.svelte";
import { commands } from "$lib/ipc";
import { appear, pop } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { isMainWindow } from "$lib/window";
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
const running = $derived(sessions.list.filter((s) => s.state.kind === "ready").length);

async function askHello() {
  errors = {};
  const res = await vault.unlockRemembered();
  if (!res.ok && res.error.code !== "cancelled") errors = { form: res.error.message };
}
// When Hopr has just started, Hello asks by itself. After a lock it waits: you may be leaving.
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
      : "Enter your master password",
);

async function unlock(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!password) {
    errors.password = "Enter your master password";
    return focusFirstInvalid(form);
  }
  busy = true;
  const res = await vault.unlock(password, remember);
  busy = false;
  if (res.ok) password = "";
  else {
    errors = { password: res.error.message };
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
      : "Choose a new master password";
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
  class="absolute inset-0 z-50 flex bg-bg"
  role="dialog"
  aria-modal="true"
  aria-label="Unlock Hopr"
  in:appear={{ y: 0, scale: 0.985, duration: 260 }}
  out:appear={{ y: 0, scale: 1.03, duration: 280 }}
>
  <div class="m-auto flex w-full max-w-sm flex-col gap-6 px-6">
    <span class="text-accent"><HoprMark size={40} animated /></span>

    {#if mode === "password"}
      <form class="flex flex-col gap-4" onsubmit={unlock} novalidate bind:this={form}>
        <div>
          <h1 class="flex items-center gap-2 text-xl font-medium text-fg">
            <!-- The lock opens as the screen fades away after unlocking. -->
            {#if vault.unlocked}
              <span class="grid text-success" in:pop><LockSimpleOpen size={20} /></span>
            {:else}
              <LockSimple size={20} class="text-muted" />
            {/if}
            {reason}
          </h1>
          {#if running}
            <p class="mt-1 text-sm text-muted">{running} session{running === 1 ? " is" : "s are"} still running.</p>
          {/if}
        </div>
        <label class="field">
          <span class="section-label text-faint">Master password</span>
          <PasswordInput
            bind:value={password}
            aria-label="Master password"
            autocomplete="current-password"
            autofocus
            aria-invalid={!!errors.password}
            oninput={() => (errors.password = undefined)}
          />
          <FieldError message={errors.password} />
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
            <ScanSmiley size={16} /> {vault.asking ? "Waiting for Windows Hello…" : "Use Windows Hello"}
          </button>
        {/if}
        <div class="flex flex-wrap justify-between gap-2">
          <button type="button" class="btn-ghost" onclick={() => switchMode("recover")}>Forgot your password?</button>
          <button type="button" class="btn-ghost" title="Opens the quick terminal. Your servers stay locked." onclick={() => void commands.quickToggle()}>
            <TerminalWindow size={15} /> Local terminal
          </button>
        </div>
      </form>
    {:else}
      <form class="flex flex-col gap-4" onsubmit={recover} novalidate bind:this={form}>
        <div>
          <h1 class="text-xl font-medium text-fg">Use your recovery key</h1>
          <p class="mt-1 text-sm text-muted">Enter the recovery key you saved, then choose a new password.</p>
        </div>
        <label class="field">
          <span class="section-label text-faint">Recovery key</span>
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
          <span class="section-label text-faint">New master password</span>
          <PasswordInput
            bind:value={newPassword}
            aria-label="New master password"
            autocomplete="new-password"
            aria-invalid={!!errors.newPassword}
            oninput={() => (errors.newPassword = undefined)}
            meter={strengthMeter(newPassword)}
          />
          <FieldError message={errors.newPassword} />
        </label>
        <label class="field">
          <span class="section-label text-faint">Confirm</span>
          <PasswordInput
            bind:value={confirm}
            aria-label="Confirm new master password"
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

