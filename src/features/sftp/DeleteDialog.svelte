<script lang="ts">
/** The last question before files are gone. On production the host's name has to be typed. */
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { files } from "./files.svelte";
import { baseName, countOf } from "./format";

let { paths }: { paths: string[] } = $props();

const host = $derived(files.host);
const guarded = $derived(host?.environment === "prod");
const folders = $derived(
  files.rows.filter((r) => r.kind === "dir" && paths.includes(r.path)).length,
);
let typed = $state("");
const ready = $derived(!guarded || typed.trim() === host?.label);

const close = () => (files.deleting = null);

function onsubmit(e: SubmitEvent) {
  e.preventDefault();
  if (!ready) return;
  const list = paths;
  close();
  void files.remove(list);
}

const focus = (node: HTMLElement) => node.focus();
</script>

<Modal label="Delete files" onclose={close} layer={60}>
  <form class="dialog" {onsubmit} in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>Delete {countOf(paths)} from {host?.label ?? "the server"}?</h2>
    {#if paths.length > 1}
      <ul>{#each paths.slice(0, 5) as p (p)}<li>{baseName(p)}</li>{/each}{#if paths.length > 5}<li>and {paths.length - 5} more</li>{/if}</ul>
    {/if}
    <p>{folders ? "Folders go with everything in them. " : ""}This can't be undone.</p>
    {#if guarded}
      <label class="field">
        <span class="text-sm text-fg">This is a production server. Type <b>{host?.label}</b> to go on.</span>
        <input class="input" bind:value={typed} use:focus autocomplete="off" spellcheck="false" />
      </label>
    {/if}
    <footer>
      {#if guarded}
        <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      {:else}
        <button type="button" class="btn-ghost" onclick={close} use:focus>Cancel</button>
      {/if}
      <button type="submit" class="btn-danger" disabled={!ready}>Delete</button>
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(440px, calc(100vw - 32px));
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
  ul {
    padding-left: 18px;
    list-style: disc;
    overflow-wrap: anywhere;
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
