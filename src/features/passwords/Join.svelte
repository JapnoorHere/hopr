<script lang="ts">
/** Let a profile with its own password open with the master password. */
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { passwords } from "$features/vault/passwords.svelte";
import { vault, wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import FieldError from "$lib/ui/FieldError.svelte";
import { focusFirstInvalid } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Frame from "./Frame.svelte";

let { id, onclose }: { id: string; onclose: () => void } = $props();

let own = $state("");
let master = $state("");
let wrong = $state<{ own?: string; master?: string }>({});
let busy = $state(false);
let form = $state<HTMLFormElement>();
const name = $derived(profileName(profiles.list.find((p) => p.id === id)));
const asksMaster = $derived(!vault.status?.masterOpen);

async function join() {
  wrong = {};
  if (!own) wrong.own = "Enter its password";
  if (asksMaster && !master) wrong.master = "Enter your master password";
  if (wrong.own || wrong.master) return focusFirstInvalid(form);
  busy = true;
  try {
    if (asksMaster) {
      const r = wrap(await commands.masterOpen(master));
      if (!r.ok) {
        wrong.master = r.error.message;
        return;
      }
      await vault.refresh();
    }
    const added = wrap(await commands.masterAdd(id, own));
    const r = added.ok ? wrap(await commands.masterApply()) : added;
    if (!r.ok) {
      wrong.own = r.error.message;
      return;
    }
  } finally {
    busy = false;
    if (wrong.own || wrong.master) void focusFirstInvalid(form);
  }
  await vault.refresh();
  await passwords.load();
  toast.success(`${name} opens with your master password`);
  onclose();
}

function close() {
  void commands.masterCancel();
  onclose();
}
</script>

<Frame title="Open {name} with the master password" onclose={close} onsubmit={() => void join()} bind:form>
  <label>
    <span>Password for {name}</span>
    <PasswordInput bind:value={own} placeholder="Password or recovery key" aria-label="Password for {name}" autocomplete="off" autofocus aria-invalid={!!wrong.own} oninput={() => (wrong.own = undefined)} />
    <FieldError message={wrong.own} />
  </label>
  {#if asksMaster}
    <label>
      <span>Master password</span>
      <PasswordInput bind:value={master} aria-label="Master password" autocomplete="off" aria-invalid={!!wrong.master} oninput={() => (wrong.master = undefined)} />
      <FieldError message={wrong.master} />
    </label>
  {/if}
  <p>Its own password and recovery key stop working. The recovery key of your master password covers it from then on. Backups made before still need the old password.</p>
  {#snippet footer()}
    <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
    <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Checking…" : "Use the master password"}</button>
  {/snippet}
</Frame>
