<script lang="ts">
/** When Hopsh locks, how it unlocks, the master password, and the log of what happened. */

import HowProfilesOpen from "$features/passwords/HowProfilesOpen.svelte";
import AuditLog from "$features/settings/AuditLog.svelte";
import Choice from "$features/settings/ui/Choice.svelte";
import Group from "$features/settings/ui/Group.svelte";
import Row from "$features/settings/ui/Row.svelte";
import Switch from "$features/settings/ui/Switch.svelte";
import { inTauri } from "$lib/ipc";
import { isMac, words } from "$lib/platform";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { passwords } from "./passwords.svelte";
import { isMasterPasswordTooShort, MIN_MASTER_PASSWORD, strengthMeter } from "./strength";
import { type Result, vault } from "./vault.svelte";

const CLIPBOARD = [
  { value: 15, label: "After 15 seconds" },
  { value: 30, label: "After 30 seconds" },
  { value: 60, label: "After 1 minute" },
  { value: 120, label: "After 2 minutes" },
  { value: 0, label: "Never" },
];
const AUTO_LOCK = [
  { value: 5, label: "After 5 minutes" },
  { value: 15, label: "After 15 minutes" },
  { value: 30, label: "After 30 minutes" },
  { value: 60, label: "After 1 hour" },
  { value: 240, label: "After 4 hours" },
  { value: 0, label: "Never" },
];

let changing = $state(false);
let current = $state("");
let next = $state("");
let confirm = $state("");
let errors = $state<FieldErrors<"current" | "next" | "confirm">>({});
let busy = $state(false);
let form = $state<HTMLFormElement>();

const s = $derived(vault.status);

async function save(change: Promise<Result<null>>) {
  const r = await change;
  if (!r.ok && r.error.code !== "cancelled") toast.error(r.error.message);
}

async function change(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!current) errors.current = "Enter your current password";
  if (isMasterPasswordTooShort(next))
    errors.next = `Use at least ${MIN_MASTER_PASSWORD} characters`;
  else if (next !== confirm) errors.confirm = "The passwords don't match";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const res = await vault.changePassword(current, next);
  busy = false;
  if (!res.ok) {
    errors.current = res.error.message;
    return focusFirstInvalid(form);
  }
  close();
  toast.success(
    `${s?.shared ? "Master password" : "Password"} changed. Your recovery key still works.`,
  );
}

function close() {
  changing = false;
  current = next = confirm = "";
  errors = {};
}
</script>

{#if inTauri}
  <Group title="Locking">
    <Choice label="Lock when nobody is using Hopsh" help="Sessions keep running behind the lock." name="Lock after inactivity" value={s?.autoLockMinutes ?? 15} options={AUTO_LOCK} onchange={(m) => save(vault.setAutoLock(m))} />
    {#if s?.helloReady}
      <Switch label="Unlock with {words.hello}" help="{isMac ? 'Your fingerprint' : 'Your face, fingerprint or PIN'} instead of the password. The password always works too." checked={s.hello} disabled={vault.asking} onchange={(on) => save(vault.setHello(on))} />
    {/if}
    {#if s?.remembered && !s.hello}
      <Row label="This computer opens Hopsh without the password" help="You ticked “Remember on this device” when you unlocked.">
        <button type="button" class="btn-secondary" onclick={() => vault.forgetDevice()}>Ask again</button>
      </Row>
    {/if}
    <Row label="Lock now"><button type="button" class="btn-secondary" onclick={() => vault.lock()}>Lock</button></Row>
  </Group>

  <Group title="Passwords">
    {#if s?.exists}<HowProfilesOpen />{/if}
    <Choice label="Clear copied passwords from the clipboard" value={s?.clipboardClearSecs ?? 30} options={CLIPBOARD} onchange={(sec) => save(vault.setClipboardClear(sec))} />
    <Row label={passwords.label} help="Only you know it: Hopsh can't show or reset it.">
      {#if !changing}<button type="button" class="btn-secondary" onclick={() => (changing = true)}>Change…</button>{/if}
    </Row>
    {#if changing}
      <form onsubmit={change} novalidate bind:this={form}>
        <PasswordInput bind:value={current} placeholder="Current password" aria-label="Current password" autocomplete="current-password" autofocus aria-invalid={!!errors.current} oninput={() => (errors.current = undefined)} />
        <FieldError message={errors.current} />
        <PasswordInput bind:value={next} placeholder="New password" aria-label="New password" autocomplete="new-password" meter={strengthMeter(next)} aria-invalid={!!errors.next} oninput={() => (errors.next = undefined)} />
        <FieldError message={errors.next} />
        <PasswordInput bind:value={confirm} placeholder="New password again" aria-label="Confirm new password" autocomplete="new-password" matches={confirm === next} aria-invalid={!!errors.confirm} oninput={() => (errors.confirm = undefined)} />
        <FieldError message={errors.confirm} />
        <div>
          <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
          <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Changing…" : "Change password"}</button>
        </div>
      </form>
    {/if}
  </Group>

  <Group title="What happened" help="Unlocks, connections, copied passwords. Kept on this computer only, never the secrets themselves." plain>
    <AuditLog />
  </Group>
{/if}

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 420px;
    padding: 0 0 16px;
  }
  form div {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
