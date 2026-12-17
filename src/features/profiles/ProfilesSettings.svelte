<script lang="ts">
/** Settings > Profiles: every profile, with edit and open, and the start-up picker toggle. */
import { ArrowRight, PencilSimple, Plus, Trash } from "phosphor-svelte";
import { sessions } from "$features/terminal/session.svelte";
import type { Profile } from "$lib/ipc";
import { commands } from "$lib/ipc";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { isQuickWindow } from "$lib/window";
import ProfileAvatar from "./ProfileAvatar.svelte";
import ProfileDeleteDialog from "./ProfileDeleteDialog.svelte";
import ProfileDialog from "./ProfileDialog.svelte";
import { profileName, profiles } from "./profiles.svelte";

let editing = $state<Profile | null | "new">(null);
let deleting = $state<Profile | null>(null);
let confirming = $state<Profile | null>(null);

const since = (p: Profile) =>
  p.createdAt
    ? new Date(p.createdAt * 1000).toLocaleDateString(undefined, { dateStyle: "medium" })
    : "";

async function open(p: Profile) {
  if (sessions.sessionTabs.length > 0 && confirming?.id !== p.id) {
    confirming = p;
    return;
  }
  const r = await profiles.open(p.id);
  if (!r.ok) toast.error(r.error.message);
}
</script>

<div class="group flex flex-col gap-3">
  <div class="flex items-center gap-2">
    <h3 class="section-label flex-1 text-faint">Profiles</h3>
    <button type="button" class="btn-ghost" onclick={() => (editing = "new")}><Plus size={14} /> New profile</button>
  </div>
  <p class="-mt-1 text-xs text-muted">
    Each profile has its own hosts, keys, history and master password. Switching closes your open tabs.
  </p>
  {#if isQuickWindow}
    <p class="-mt-1 flex items-center gap-2 text-xs text-muted">
      Switch profiles from Hopr itself: switching closes this window.
      <button type="button" class="btn-ghost" onclick={() => commands.mainShow()}>Open Hopr</button>
    </p>
  {/if}
  <ul class="list">
    {#each profiles.list as p (p.id)}
      <li class="row">
        <ProfileAvatar profile={p} size={32} />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm text-fg">{profileName(p)}</span>
          <span class="block text-xs text-faint">
            {p.id === profiles.current ? "Open now" : since(p) ? `Created ${since(p)}` : "Your original data"}
          </span>
        </span>
        <button type="button" class="btn-ghost" aria-label="Edit {profileName(p)}" onclick={() => (editing = p)}>
          <PencilSimple size={14} /> Edit
        </button>
        {#if p.id !== profiles.current}
          <button type="button" class="btn-ghost danger-ghost" aria-label="Delete {profileName(p)}" title="Delete" onclick={() => (deleting = p)}>
            <Trash size={14} />
          </button>
        {/if}
        {#if p.id !== profiles.current && !isQuickWindow}
          <button type="button" class="btn-ghost" onclick={() => open(p)}>
            {profiles.switching === p.id ? "Opening…" : "Open"}
            <ArrowRight size={13} />
          </button>
        {/if}
      </li>
      {#if confirming?.id === p.id}
        <li class="p-2">
          <ConfirmBar confirmLabel="Switch" onconfirm={() => open(p)} oncancel={() => (confirming = null)}>
            Switching closes {sessions.sessionTabs.length} open tab{sessions.sessionTabs.length === 1 ? "" : "s"}.
          </ConfirmBar>
        </li>
      {/if}
    {/each}
  </ul>
  <label class="check text-sm">
    <input
      type="checkbox"
      checked={profiles.askAtStart}
      onchange={(e) => profiles.setAskAtStart((e.currentTarget as HTMLInputElement).checked)}
    />
    Ask which profile to open when Hopr starts
  </label>
</div>

{#if editing}
  <ProfileDialog profile={editing === "new" ? null : editing} onclose={() => (editing = null)} />
{/if}
{#if deleting}
  <ProfileDeleteDialog profile={deleting} onclose={() => (deleting = null)} />
{/if}

<style>
  .danger-ghost:hover {
    color: var(--danger);
  }
  .list {
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
  }
  .row + .row {
    border-top: 1px solid var(--border);
  }
</style>
