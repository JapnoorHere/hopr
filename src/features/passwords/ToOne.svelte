<script lang="ts">
/**
 * From a password for each profile to one for all: the master password, then the passwords of
 * the other profiles (skipped ones keep their own), then the new recovery key. Only the last
 * step changes anything.
 */
import ProfileAvatar from "$features/profiles/ProfileAvatar.svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { nameList, passwords } from "$features/vault/passwords.svelte";
import RecoveryKeys from "$features/vault/RecoveryKeys.svelte";
import {
  isMasterPasswordTooShort,
  MIN_MASTER_PASSWORD,
  strengthMeter,
} from "$features/vault/strength";
import { vault, wrap } from "$features/vault/vault.svelte";
import { CheckCircle } from "$lib/icons";
import { commands } from "$lib/ipc";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import Frame from "./Frame.svelte";

let { onclose }: { onclose: () => void } = $props();

let step = $state<"password" | "others" | "key" | "done">("password");
let current = $state("");
let fresh = $state(false);
let next = $state("");
let confirm = $state("");
let errors = $state<FieldErrors<"current" | "next" | "confirm" | "form">>({});
let busy = $state(false);
let form = $state<HTMLFormElement>();
let key = $state("");
let safe = $state(false);
/** What was typed for each other profile, and what came of it. */
let typed = $state<Record<string, string>>({});
let joined = $state<Record<string, boolean>>({});
let wrong = $state<Record<string, string | undefined>>({});

const others = $derived(passwords.with("own").filter((p) => p.id !== profiles.current));
const joins = $derived(profiles.list.filter((p) => p.id === profiles.current || joined[p.id]));
const stay = $derived(others.filter((p) => !joined[p.id]));

async function begin() {
  errors = {};
  if (!current) errors.current = "Enter the password you use now";
  if (fresh) {
    if (isMasterPasswordTooShort(next))
      errors.next = `Use at least ${MIN_MASTER_PASSWORD} characters`;
    else if (next !== confirm) errors.confirm = "The passwords don't match";
  }
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const r = wrap(await commands.masterBegin(current, fresh ? next : null));
  busy = false;
  if (!r.ok) {
    errors.current = r.error.message;
    return focusFirstInvalid(form);
  }
  key = r.data;
  current = next = confirm = "";
  await passwords.load();
  step = others.length ? "others" : "key";
}

async function check(id: string) {
  const password = typed[id];
  if (!password || joined[id]) return;
  const r = wrap(await commands.masterAdd(id, password));
  if (r.ok) {
    joined[id] = true;
    typed[id] = "";
  } else wrong[id] = r.error.message;
}

async function checkAll() {
  busy = true;
  // One after the other: each takes a moment of the processor on purpose.
  for (const p of others) await check(p.id);
  busy = false;
  if (others.some((p) => wrong[p.id])) return focusFirstInvalid(form);
  step = "key";
}

async function apply() {
  if (!safe) return;
  busy = true;
  const r = wrap(await commands.masterApply());
  busy = false;
  if (!r.ok) {
    errors.form = r.error.message;
    return;
  }
  key = "";
  await vault.refresh();
  await passwords.load();
  step = "done";
}

function close() {
  if (step !== "done") void commands.masterCancel();
  onclose();
}
const go = { password: begin, others: checkAll, key: apply, done: close };
</script>

<Frame title={step === "done" ? "One password it is" : step === "key" ? "Keep your new recovery key" : "One password for all profiles"} onclose={close} onsubmit={() => void go[step]()} bind:form>
  {#if step === "password"}
    <label>
      <span>{passwords.label}</span>
      <PasswordInput bind:value={current} aria-label="Current password" autocomplete="current-password" autofocus aria-invalid={!!errors.current} oninput={() => (errors.current = undefined)} />
      <FieldError message={errors.current} />
    </label>
    <p>{fresh ? "Choose the password that opens all your profiles." : "This becomes your master password."} Whoever knows it can open every profile that uses it.</p>
    <label class="check"><input type="checkbox" bind:checked={fresh} /> Choose a new master password</label>
    {#if fresh}
      <label>
        <span>Master password</span>
        <PasswordInput bind:value={next} aria-label="New master password" autocomplete="new-password" meter={strengthMeter(next)} aria-invalid={!!errors.next} oninput={() => (errors.next = undefined)} />
        <FieldError message={errors.next} />
      </label>
      <label>
        <span>Again</span>
        <PasswordInput bind:value={confirm} aria-label="Confirm new master password" autocomplete="new-password" matches={confirm === next} aria-invalid={!!errors.confirm} oninput={() => (errors.confirm = undefined)} />
        <FieldError message={errors.confirm} />
      </label>
    {/if}
  {:else if step === "others"}
    <p>Type the password each one has now. Leave a field empty and that profile keeps its own password.</p>
    <ul>
      {#each others as p (p.id)}
        <li>
          <ProfileAvatar profile={p} size={36} />
          <div>
            <b>{profileName(p)}</b>
            {#if joined[p.id]}<span class="ok"><CheckCircle size={18} weight="fill" /> Will open with the master password</span>
            {:else if passwords.busy(p.id)}<span>Another copy of Hopsh has it open. Close that, or leave it as it is.</span>
            {:else}
              <PasswordInput value={typed[p.id] ?? ""} placeholder="Password or recovery key" aria-label="Password for {profileName(p)}" autocomplete="off" aria-invalid={!!wrong[p.id]}
                oninput={(e) => {
                  typed[p.id] = e.currentTarget.value;
                  wrong[p.id] = undefined;
                }} />
              <FieldError message={wrong[p.id]} />
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else if step === "key"}
    <p>One key for {nameList(joins)}. It is the only way back in if you forget the master password. {joins.length > 1 ? "Their old recovery keys stop working." : "The old one stops working."}</p>
    <RecoveryKeys keys={[{ name: "Master password", key }]} note="It opens your profiles if you forget the master password." bind:safe />
    <FieldError message={errors.form} />
  {:else}
    <p>
      <b>{nameList(joins)}</b> {joins.length > 1 ? "open" : "opens"} with your master password, and so will new profiles.
      {#if stay.length}<b>{nameList(stay)}</b> still {stay.length > 1 ? "have their own passwords" : "has its own password"}.{/if}
    </p>
    <p>Hopsh asks for it at the next start, even if this computer remembered the old one. Backups you made before still need the old password.</p>
  {/if}
  {#snippet footer()}
    {#if step === "done"}
      <button type="submit" class="btn-primary">Done</button>
    {:else}
      <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={busy || (step === "key" && !safe)}>{busy ? "Checking…" : step === "key" ? "Use one password" : "Continue"}</button>
    {/if}
  {/snippet}
</Frame>

<style>
  ul {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  li {
    display: flex;
    gap: 14px;
  }
  li > div {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .ok {
    display: flex;
    gap: 6px;
    align-items: center;
    color: var(--success);
  }
</style>
