<script lang="ts">
import { shell } from "$features/shell/shell.state.svelte";
import { inTauri } from "$lib/ipc";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { isMasterPasswordTooShort, MIN_MASTER_PASSWORD, strengthMeter } from "./strength";
import { vault } from "./vault.svelte";

const CLIPBOARD = [
  { value: 15, label: "15 seconds" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 0, label: "Never" },
];

async function setClipboard(e: Event) {
  const seconds = Number((e.currentTarget as HTMLSelectElement).value);
  const res = await vault.setClipboardClear(seconds);
  if (!res.ok) message = { ok: false, text: res.error.message };
}

const AUTO_LOCK = [
  { value: 5, label: "5 minutes" },
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 60, label: "1 hour" },
  { value: 240, label: "4 hours" },
  { value: 0, label: "Never" },
];

let changing = $state(false);
let current = $state("");
let next = $state("");
let confirm = $state("");
let message = $state<{ ok: boolean; text: string } | null>(null);
let busy = $state(false);

async function setAutoLock(e: Event) {
  const minutes = Number((e.currentTarget as HTMLSelectElement).value);
  const res = await vault.setAutoLock(minutes);
  if (!res.ok) message = { ok: false, text: res.error.message };
}

async function change(e: SubmitEvent) {
  e.preventDefault();
  if (isMasterPasswordTooShort(next)) {
    message = { ok: false, text: `Use at least ${MIN_MASTER_PASSWORD} characters` };
    return;
  }
  if (next !== confirm) {
    message = { ok: false, text: "The new passwords don't match" };
    return;
  }
  busy = true;
  const res = await vault.changePassword(current, next);
  busy = false;
  if (!res.ok) {
    message = { ok: false, text: res.error.message };
    return;
  }
  current = "";
  next = "";
  confirm = "";
  changing = false;
  message = { ok: true, text: "Master password changed" };
}

function startChange() {
  changing = true;
  message = null;
}
</script>

{#if inTauri}
  <section class="mt-5">
    <h3 class="section-label mb-2 text-faint">Security</h3>
    <label class="field">
      <span class="text-xs text-muted">Lock after inactivity</span>
      <select class="input" value={vault.status?.autoLockMinutes ?? 15} onchange={setAutoLock}>
        {#each AUTO_LOCK as o (o.value)}
          <option value={o.value}>{o.label}</option>
        {/each}
      </select>
    </label>
    <label class="field mt-2">
      <span class="text-xs text-muted">Clear copied passwords from the clipboard after</span>
      <select class="input" value={vault.status?.clipboardClearSecs ?? 30} onchange={setClipboard}>
        {#each CLIPBOARD as o (o.value)}
          <option value={o.value}>{o.label}</option>
        {/each}
      </select>
    </label>

    {#if changing}
      <form class="mt-3 flex flex-col gap-2" onsubmit={change}>
        <PasswordInput bind:value={current} placeholder="Current password" aria-label="Current password" autocomplete="current-password" />
        <PasswordInput
          bind:value={next}
          placeholder="New password"
          aria-label="New password"
          autocomplete="new-password"
          meter={strengthMeter(next)}
        />
        <PasswordInput
          bind:value={confirm}
          placeholder="Confirm new password"
          aria-label="Confirm new password"
          autocomplete="new-password"
          matches={confirm === next}
        />
        <div class="flex justify-end gap-2">
          <button type="button" class="btn-ghost" onclick={() => (changing = false)}>Cancel</button>
          <button type="submit" class="btn-primary" disabled={busy || !current || !next}>Change</button>
        </div>
      </form>
    {:else}
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="btn-ghost" onclick={startChange}>Change master password</button>
        {#if vault.status?.remembered}
          <button type="button" class="btn-ghost" onclick={() => vault.forgetDevice()}>Forget this device</button>
        {/if}
        <button type="button" class="btn-ghost" onclick={() => vault.lock()}>Lock now</button>
        <button type="button" class="btn-ghost" onclick={() => shell.toggle("audit")}>Audit log</button>
      </div>
    {/if}
    {#if message}
      <p class="mt-2 text-xs" class:text-success={message.ok} class:text-danger={!message.ok} role="status">
        {message.text}
      </p>
    {/if}
  </section>
{/if}
