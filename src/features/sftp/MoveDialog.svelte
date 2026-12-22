<script lang="ts">
/** Pick the folder to move files into, by walking there or typing its path. */
import { FolderSimple } from "phosphor-svelte";
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { files } from "./files.svelte";
import { FolderPick } from "./folderpick.svelte";
import { countOf, crumbs, parentPath } from "./format";
import PathBar from "./PathBar.svelte";

let { paths, onclose }: { paths: string[]; onclose: () => void } = $props();

// svelte-ignore state_referenced_locally
const pick = new FolderPick(files.hostId ?? "", paths);
void pick.go(files.cwd);
const same = $derived(paths.every((p) => parentPath(p) === pick.cwd));

function move() {
  const to = pick.cwd;
  onclose();
  void files.moveTo(paths, to);
}
</script>

<Modal label="Move files" {onclose} layer={60}>
  <div class="dialog" in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>Move {countOf(paths)} to</h2>
    <PathBar pane={pick} crumbs={crumbs(pick.cwd)} label="Folder" ontyped={(t) => pick.goTyped(t)} />
    <div class="folders" aria-busy={pick.loading}>
      {#each pick.shown as f (f.path)}
        <button type="button" class="folder" onclick={() => pick.go(f.path)}><FolderSimple size={16} weight="fill" class="shrink-0 text-accent" /><span class="truncate">{f.name}</span></button>
      {:else}
        {#if !pick.loading}<p>No folders in here.</p>{/if}
      {/each}
    </div>
    {#if pick.error}<p class="text-danger" role="alert">{pick.error}</p>{/if}
    <footer>
      <button type="button" class="btn-ghost" onclick={onclose}>Cancel</button>
      <button type="button" class="btn-primary" disabled={same || !pick.cwd} onclick={move}>Move here</button>
    </footer>
  </div>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(480px, calc(100vw - 32px));
    padding: 20px;
    font-size: 13px;
    color: var(--text-muted);
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  h2 {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .folders {
    height: min(260px, 40vh);
    padding: 4px;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .folders p {
    padding: 12px;
  }
  .folder {
    display: flex;
    gap: 9px;
    align-items: center;
    width: 100%;
    height: 32px;
    padding: 0 8px;
    color: var(--text);
    text-align: left;
    border-radius: var(--radius-sm);
  }
  .folder:hover {
    background: var(--surface-2);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
