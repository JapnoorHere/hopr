<script lang="ts">
/**
 * Make a vault: how profiles open (the first time), its password, then its recovery key in the
 * same place. Used on a profile's first run and when something is first saved after "Just give me
 * a terminal". With a master password there is nothing to choose: that one opens it.
 */

import { onMount } from "svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { appear } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import PasswordChoice from "./PasswordChoice.svelte";
import { passwords } from "./passwords.svelte";
import RecoveryKeys from "./RecoveryKeys.svelte";
import { isMasterPasswordTooShort, MIN_MASTER_PASSWORD, strengthMeter } from "./strength";
import { vault } from "./vault.svelte";

interface Props {
  /** The vault is made and its recovery key is safe. */
  ondone: () => void;
  /** Quiet way out, beside the main button. */
  other: { label: string; run: () => void };
}

let { ondone, other }: Props = $props();

let ready = $state(false);
/** The question comes with the first vault only; later it is answered in Settings. */
let way = $state<"one" | "each" | null>(null);
/** There is a master password, but this profile is to have its own. */
let own = $state(false);
let password = $state("");
let confirm = $state("");
let remember = $state(true);
let busy = $state(false);
let errors = $state<FieldErrors<"way" | "password" | "confirm" | "form">>({});
let form = $state<HTMLFormElement>();
let key = $state<string | null>(null);
let safe = $state(false);

onMount(async () => {
  await passwords.load();
  ready = true;
});
const name = $derived(profileName(profiles.active));
const joins = $derived(!!vault.status?.one && !own);
const asks = $derived(
  !vault.status?.one && !!passwords.view?.profiles.every((p) => p.lock === "none"),
);
const master = $derived(asks && way === "one");
const label = $derived(
  master
    ? "Master password"
    : asks || profiles.list.length > 1
      ? `Password for ${name}`
      : "Password",
);

async function join(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!vault.status?.masterOpen && !password) {
    errors.password = "Enter your master password";
    return focusFirstInvalid(form);
  }
  busy = true;
  const res = await vault.createShared(vault.status?.masterOpen ? null : password);
  busy = false;
  password = "";
  if (res.ok) return ondone();
  if (vault.status?.masterOpen) errors.form = res.error.message;
  else errors.password = res.error.message;
  void focusFirstInvalid(form);
}

async function create(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (asks && !way) {
    errors.way = "Choose one of the two. You can change it later.";
    return focusFirstInvalid(form);
  }
  if (!password) errors.password = "Choose a password";
  else if (isMasterPasswordTooShort(password))
    errors.password = `Use at least ${MIN_MASTER_PASSWORD} characters`;
  else if (!confirm) errors.confirm = "Type the password again to confirm it";
  else if (password !== confirm) errors.confirm = "The passwords don't match";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const res = await vault.create(password, remember, master);
  busy = false;
  if (!res.ok) {
    errors = { form: res.error.message };
    return;
  }
  password = "";
  confirm = "";
  key = res.data;
}

function done() {
  key = null;
  ondone();
}
</script>

{#if key}
  <div class="stack" in:appear={{ y: 8, duration: 260 }}>
    <div>
      <h2>Keep your recovery key</h2>
      <p>If you forget the password, this key is the only way back in{way === "one" ? ", for every profile" : ""}. Nobody can make you a new one.</p>
    </div>
    <RecoveryKeys keys={[{ name, key }]} note={way === "one" ? "It opens your profiles if you forget the master password." : `It opens ${name} if you forget its password.`} bind:safe />
    <div class="row end">
      <button type="button" class="btn-primary" disabled={!safe} onclick={done}>Continue</button>
    </div>
  </div>
{:else if ready && joins}
  <form class="stack" onsubmit={join} novalidate bind:this={form}>
    {#if vault.status?.masterOpen}
      <p class="opens">{name} opens with your master password. There is nothing to type.</p>
    {:else}
      <label class="field">
        <span>Master password</span>
        <PasswordInput bind:value={password} aria-label="Master password" autocomplete="current-password" autofocus aria-invalid={!!errors.password} oninput={() => (errors.password = undefined)} />
        <FieldError message={errors.password} />
      </label>
    {/if}
    <FieldError message={errors.form} />
    <button type="button" class="link" onclick={() => ((own = true), (errors = {}), (password = ""))}>Give it its own password instead</button>
    <div class="row end">
      <button type="button" class="btn-ghost" disabled={busy} onclick={other.run}>{other.label}</button>
      <button type="submit" class="btn-primary" disabled={busy}>Continue</button>
    </div>
  </form>
{:else if ready}
  <form class="stack" onsubmit={create} novalidate bind:this={form}>
    {#if asks}
      <div>
        <h3>How do you want to open your profiles?</h3>
        <p>Profiles keep servers apart, such as work and personal.</p>
      </div>
      <PasswordChoice value={way} invalid={!!errors.way} onpick={(w) => ((way = w), (errors = {}))} />
      <FieldError message={errors.way} />
    {/if}
    {#if !asks || way}
      <div class="stack" in:appear={{ y: 8, duration: asks ? 220 : 0 }}>
        <label class="field">
          <span>{label}</span>
          <PasswordInput bind:value={password} aria-label={label} autocomplete="new-password" autofocus aria-invalid={!!errors.password} oninput={() => (errors.password = undefined)} meter={strengthMeter(password)} />
          <FieldError message={errors.password} />
        </label>
        <label class="field">
          <span>Again</span>
          <PasswordInput bind:value={confirm} aria-label="Confirm password" autocomplete="new-password" aria-invalid={!!errors.confirm} oninput={() => (errors.confirm = undefined)} matches={confirm === password} />
          <FieldError message={errors.confirm} />
        </label>
        <label class="check"><input type="checkbox" bind:checked={remember} /> Remember on this computer</label>
      </div>
    {/if}
    {#if own}<button type="button" class="link" onclick={() => ((own = false), (errors = {}), (password = confirm = ""))}>Use the master password instead</button>{/if}
    <FieldError message={errors.form} />
    <div class="row end">
      <button type="button" class="btn-ghost" disabled={busy} onclick={other.run}>{other.label}</button>
      <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Making your vault…" : "Create vault"}</button>
    </div>
    {#if asks}<p class="later">You can change this later in Settings, under Security.</p>{/if}
  </form>
{/if}

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .field span {
    font-size: 14px;
    font-weight: 400;
    color: var(--text);
  }
  h2 {
    font-size: 22px;
    color: var(--text);
  }
  h3 {
    font-size: 16px;
    font-weight: 400;
    color: var(--text);
  }
  p {
    margin-top: 4px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  .opens {
    padding: 16px 18px;
    margin: 0;
    color: var(--text);
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .later {
    margin: 0;
    text-align: right;
  }
  .link {
    align-self: flex-start;
    font-size: 14px;
    color: var(--text-muted);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .link:hover {
    color: var(--text);
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .end {
    justify-content: flex-end;
    margin-top: 6px;
  }
</style>
