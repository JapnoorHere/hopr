<script lang="ts">
/** Give one profile, or every one, a password of its own again. */
import ProfileAvatar from "$features/profiles/ProfileAvatar.svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { nameList, passwords } from "$features/vault/passwords.svelte";
import RecoveryKeys, { type RecoveryKey } from "$features/vault/RecoveryKeys.svelte";
import {
  isMasterPasswordTooShort,
  MIN_MASTER_PASSWORD,
  strengthMeter,
} from "$features/vault/strength";
import { vault, wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import FieldError from "$lib/ui/FieldError.svelte";
import { focusFirstInvalid } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import Frame from "./Frame.svelte";

interface Props {
  /** One profile; none: every one that uses the master password. */
  id: string | null;
  onclose: () => void;
}
let { id, onclose }: Props = $props();

let step = $state<"password" | "keys" | "done">("password");
let master = $state("");
let typed = $state<Record<string, string>>({});
let again = $state("");
let wrong = $state<Record<string, string | undefined>>({});
let busy = $state(false);
let form = $state<HTMLFormElement>();
let keys = $state<RecoveryKey[]>([]);
let safe = $state(false);

// svelte-ignore state_referenced_locally
const picks = profiles.list.filter((p) => (id ? p.id === id : passwords.lockOf(p.id) === "master"));
const one = $derived(id ? picks[0] : undefined);
const title = $derived(
  step === "keys"
    ? keys.length > 1
      ? "Keep the new recovery keys"
      : "Keep the new recovery key"
    : step === "done"
      ? "Done"
      : one
        ? `Give ${profileName(one)} its own password`
        : "One password for each profile",
);

async function prepare() {
  wrong = {};
  if (!master) wrong.master = "Enter your master password";
  for (const p of picks) {
    if (passwords.busy(p.id)) wrong[p.id] = "Another copy of Hopsh has it open";
    else if ((one || typed[p.id]) && isMasterPasswordTooShort(typed[p.id] ?? ""))
      wrong[p.id] = `Use at least ${MIN_MASTER_PASSWORD} characters`;
  }
  if (one && !wrong[one.id] && typed[one.id] !== again) wrong.again = "The passwords don't match";
  if (Object.values(wrong).some(Boolean)) return focusFirstInvalid(form);
  busy = true;
  const r = wrap(
    await commands.masterLeave(
      master,
      picks.map((p) => ({ id: p.id, password: typed[p.id] || null })),
    ),
  );
  busy = false;
  if (!r.ok) {
    wrong.master = r.error.message;
    return focusFirstInvalid(form);
  }
  master = again = "";
  typed = {};
  keys = r.data.map((k) => ({
    name: profileName(profiles.list.find((p) => p.id === k.id)),
    key: k.recoveryKey,
  }));
  step = "keys";
}

async function apply() {
  if (!safe) return;
  busy = true;
  const r = wrap(await commands.masterApply());
  busy = false;
  if (!r.ok) {
    wrong.form = r.error.message;
    return;
  }
  keys = [];
  await vault.refresh();
  await passwords.load();
  step = "done";
}

function close() {
  if (step !== "done") void commands.masterCancel();
  onclose();
}
const go = { password: prepare, keys: apply, done: close };
</script>

<Frame {title} onclose={close} onsubmit={() => void go[step]()} bind:form>
  {#if step === "password"}
    <label>
      <span>Master password</span>
      <PasswordInput bind:value={master} aria-label="Master password" autocomplete="current-password" autofocus aria-invalid={!!wrong.master} oninput={() => (wrong.master = undefined)} />
      <FieldError message={wrong.master} />
    </label>
    {#if one}
      <label>
        <span>New password for {profileName(one)}</span>
        <PasswordInput value={typed[one.id] ?? ""} aria-label="New password for {profileName(one)}" autocomplete="new-password" meter={strengthMeter(typed[one.id] ?? "")} aria-invalid={!!wrong[one.id]}
          oninput={(e) => {
            typed[one.id] = e.currentTarget.value;
            wrong[one.id] = undefined;
          }} />
        <FieldError message={wrong[one.id]} />
      </label>
      <label>
        <span>Again</span>
        <PasswordInput bind:value={again} aria-label="Confirm new password" autocomplete="new-password" matches={again === typed[one.id]} aria-invalid={!!wrong.again} oninput={() => (wrong.again = undefined)} />
        <FieldError message={wrong.again} />
      </label>
      <p>The master password won't open {profileName(one)} any more.</p>
    {:else}
      <p>Give each profile a password. One you leave empty starts with the master password, and you can change it later.</p>
      <ul>
        {#each picks as p (p.id)}
          <li>
            <ProfileAvatar profile={p} size={36} />
            <div>
              <b>{profileName(p)}</b>
              <PasswordInput value={typed[p.id] ?? ""} placeholder="Same as the master password" aria-label="New password for {profileName(p)}" autocomplete="new-password" aria-invalid={!!wrong[p.id]}
                oninput={(e) => {
                  typed[p.id] = e.currentTarget.value;
                  wrong[p.id] = undefined;
                }} />
              <FieldError message={wrong[p.id]} />
            </div>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if step === "keys"}
    <p>{keys.length > 1 ? "Each profile gets a key of its own. The old one stops working for them." : "It is the only way back in if you forget this password."}</p>
    <RecoveryKeys {keys} note={keys.length > 1 ? "Each opens its profile if you forget its password." : `It opens ${keys[0]?.name} if you forget its password.`} bind:safe />
    <FieldError message={wrong.form} />
  {:else}
    <p><b>{nameList(picks)}</b> {picks.length > 1 ? "each have their own password" : "has its own password"} now. Hopsh asks for it at the next start. Backups you made before still need the master password.</p>
  {/if}
  {#snippet footer()}
    {#if step === "done"}
      <button type="submit" class="btn-primary">Done</button>
    {:else}
      <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={busy || (step === "keys" && !safe)}>{busy ? "Working…" : step === "keys" ? (one ? "Use its own password" : "Use one for each") : "Continue"}</button>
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
</style>
