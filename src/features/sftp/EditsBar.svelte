<script lang="ts">
/** Server files open in an editor here, and the question when one changed on both sides. */
import { PencilSimple, WarningCircle, X } from "phosphor-svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import { expand } from "$lib/motion";
import { toast } from "$lib/ui/toast.svelte";
import ChangesDialog from "./ChangesDialog.svelte";
import { type Edit, files } from "./files.svelte";

let changes = $state.raw<{ edit: Edit; mine: string; theirs: string } | null>(null);
const clashing = $derived(files.edits.filter((e) => e.conflict));
const calm = $derived(files.edits.filter((e) => !e.conflict));

async function see(edit: Edit) {
  const res = wrap(await commands.sftpEditVersions(edit.id));
  if (res.ok) changes = { edit, ...res.data };
  else toast.error(res.error.message);
}

function settle(id: string, mine: boolean) {
  changes = null;
  void files.resolveConflict(id, mine);
}
</script>

{#each clashing as e (e.id)}
  <div class="clash" role="alertdialog" aria-label="{e.name} changed in two places" transition:expand={{ duration: 160 }}>
    <WarningCircle size={16} weight="fill" class="shrink-0 text-warning" />
    <span class="min-w-0 flex-1"><b>{e.name}</b> changed on the server since you opened it.</span>
    <button type="button" class="btn-ghost" onclick={() => see(e)}>See changes</button>
    <button type="button" class="btn-ghost" onclick={() => settle(e.id, false)}>Keep server's</button>
    <button type="button" class="btn-primary" onclick={() => settle(e.id, true)}>Upload mine</button>
  </div>
{/each}
{#if calm.length}
  <div class="edits" aria-label="Open in your editor" transition:expand={{ duration: 160 }}>
    <PencilSimple size={13} class="shrink-0" />
    <span>Uploads when you save:</span>
    {#each calm as e (e.id)}
      <span class="edit" title={e.remote}>
        <span class="truncate">{e.name}</span>
        {#if e.saved}<span class="tabular">saved {e.saved}</span>{/if}
        <button type="button" aria-label="Stop editing {e.name}" title="Stop editing. The local copy is deleted." onclick={() => files.stopEdit(e.id)}><X size={11} /></button>
      </span>
    {/each}
  </div>
{/if}
{#if changes}
  {@const c = changes}
  <ChangesDialog name={c.edit.name} mine={c.mine} theirs={c.theirs} onclose={() => (changes = null)} onsettle={(mine) => settle(c.edit.id, mine)} />
{/if}

<style>
  .clash {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 8px 10px 8px 12px;
    font-size: 13px;
    color: var(--text);
    background: color-mix(in oklab, var(--warning) 12%, transparent);
    border: 1px solid color-mix(in oklab, var(--warning) 45%, transparent);
    border-radius: var(--radius);
  }
  .edits {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    font-size: 12px;
    color: var(--text-muted);
  }
  .edit {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    max-width: 260px;
    padding: 2px 4px 2px 9px;
    background: var(--surface-2);
    border-radius: 999px;
  }
  .edit .truncate {
    color: var(--text);
  }
  .edit button {
    display: grid;
    width: 18px;
    height: 18px;
    place-items: center;
    border-radius: 999px;
  }
  .edit button:hover {
    color: var(--text);
    background: var(--surface-4);
  }
</style>
