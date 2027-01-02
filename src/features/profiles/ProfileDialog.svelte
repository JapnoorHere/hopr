<script lang="ts">
/**
 * Create or edit a profile: a name the person chooses. Deleting is
 * separate (ProfileDeleteDialog), so Enter here only ever saves.
 */

import { vault } from "$features/vault/vault.svelte";
import { takeFocus } from "$lib/focus";
import { X } from "$lib/icons";
import type { Profile } from "$lib/ipc";
import { sink, springIn } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import Modal from "$lib/ui/Modal.svelte";
import { toast } from "$lib/ui/toast.svelte";
import ProfileAvatar from "./ProfileAvatar.svelte";
import { profiles } from "./profiles.svelte";

let { profile = null, onclose }: { profile?: Profile | null; onclose: () => void } = $props();

// svelte-ignore state_referenced_locally
let name = $state(profile?.name ?? "");
let error = $state<string | null>(null);
let busy = $state(false);

const preview = $derived<Profile>({
  id: profile?.id ?? "new",
  // Unnamed default profile: shown as "Personal", like everywhere else. A new one: "?".
  name: name.trim() || (profile && !profile.name ? "" : "?"),
  createdAt: 0,
});

async function submit(open: boolean) {
  error = null;
  busy = true;
  if (profile) {
    const r = await profiles.rename(profile.id, name);
    busy = false;
    if (!r.ok) {
      error = r.error.message;
      return;
    }
    toast.success("Profile saved");
    onclose();
    return;
  }
  const r = await profiles.create(name);
  if (!r.ok) {
    busy = false;
    error = r.error.message;
    return;
  }
  if (open) {
    const opened = await profiles.open(r.data.id);
    busy = false;
    if (!opened.ok) error = opened.error.message;
    else if (!profiles.leaving) onclose();
    return;
  }
  busy = false;
  toast.success(`Profile “${r.data.name}” created`);
  onclose();
}
</script>

<Modal label={profile ? "Edit profile" : "New profile"} {onclose} layer={90}>
  <form
    class="dialog"
    onsubmit={(e) => {
      e.preventDefault();
      void submit(!profile);
    }}
    novalidate
    in:springIn={{ y: 10, scale: 0.97 }}
    out:sink={{ y: 6, scale: 0.98, duration: 120 }}
  >
    <header class="flex items-center gap-4">
      <ProfileAvatar profile={preview} size={44} />
      <div class="min-w-0 flex-1">
        <h2 class="text-[22px] leading-tight text-fg">{profile ? "Edit profile" : "New profile"}</h2>
        <p class="text-sm text-muted">
          {profile ? "Change its name." : `Its own servers, keys and history. ${vault.status?.one ? "Your master password opens it, unless you give it its own." : "You choose its password when it opens."}`}
        </p>
      </div>
      <button type="button" class="close" aria-label="Close" onclick={onclose}><X size={18} /></button>
    </header>

    <label class="field mt-5">
      <span class="text-sm text-muted">Name</span>
      <input
        class="input"
        bind:value={name}
        maxlength="40"
        placeholder="Name this profile"
        aria-invalid={!!error}
        oninput={() => (error = null)}
        {@attach takeFocus}
        spellcheck="false"
      />
    </label>
    {#if error}<div class="mt-1.5"><FieldError message={error} /></div>{/if}


    <footer class="mt-6 flex justify-end gap-2">
      <button type="button" class="btn-ghost" onclick={onclose}>Cancel</button>
      {#if profile}
        <button type="submit" class="btn-primary" disabled={busy}>Save</button>
      {:else}
        <button type="button" class="btn-ghost" disabled={busy} onclick={() => submit(false)}>Create</button>
        <button type="submit" class="btn-primary" disabled={busy}>Create and open</button>
      {/if}
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    width: min(520px, 100%);
    padding: 28px;
    background: var(--surface-3);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-pop);
  }
  .close {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    color: var(--text-muted);
    border-radius: 50%;
  }
  .close:hover {
    color: var(--text);
    background: var(--surface-2);
  }
</style>
