<script lang="ts">
/** A look at a file without downloading it. Arrows go to the next one; Space or Esc closes. */
import { DownloadSimple, PencilSimple, X } from "phosphor-svelte";
import { appear, sink } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import Modal from "$lib/ui/Modal.svelte";
import { files } from "./files.svelte";
import { fileTime, formatSize } from "./format";

const p = $derived(files.preview);

function step(by: number) {
  if (!p) return;
  const list = files.shown.filter((r) => r.kind === "file");
  const next = list[list.findIndex((r) => r.path === p.row.path) + by];
  if (!next) return;
  files.click(next.path, { ctrl: false, shift: false });
  void files.showPreview(next);
}

function onkeydown(e: KeyboardEvent) {
  if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;
  if (e.key === " ") files.preview = null;
  else if (e.key === "ArrowDown" || e.key === "ArrowRight") step(1);
  else if (e.key === "ArrowUp" || e.key === "ArrowLeft") step(-1);
  else return;
  e.preventDefault();
}

const focus = (node: HTMLElement) => node.focus();
</script>

{#if p}
  <Modal label="Preview of {p.row.name}" onclose={() => (files.preview = null)} layer={55}>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions -->
    <div class="sheet" tabindex="0" use:focus {onkeydown} in:appear={{ y: 6, scale: 0.98, duration: 160 }} out:sink={{ scale: 0.98, duration: 110 }}>
      <header>
        <div class="min-w-0 flex-1">
          <h2>{p.row.name}</h2>
          <p>{formatSize(p.row.size)}{p.row.modified ? ` · ${fileTime(p.row.modified)}` : ""}</p>
        </div>
        <button type="button" class="btn-ghost" onclick={() => (files.edit(p.row), (files.preview = null))}><PencilSimple size={14} /> Edit</button>
        <button type="button" class="btn-ghost" onclick={() => files.download([p.row.path])}><DownloadSimple size={14} /> Download</button>
        <IconButton label="Close" shortcut="Esc" size={28} tip="bottom-end" onclick={() => (files.preview = null)}><X size={15} /></IconButton>
      </header>
      <div class="content">
        {#if !p.data}
          <p class="note">Loading…</p>
        {:else if p.data.kind === "text"}
          {#if p.data.text}<pre>{p.data.text}</pre>{:else}<p class="note">This file is empty.</p>{/if}
        {:else if p.data.kind === "image"}
          <img src={p.data.dataUrl} alt={p.row.name} />
        {:else}
          <p class="note">This file can't be shown here. Download it, or open it with Edit.</p>
        {/if}
      </div>
      {#if p.data?.kind === "text" && p.data.truncated}<p class="cut">Only the first 256 KB is shown.</p>{/if}
    </div>
  </Modal>
{/if}

<style>
  .sheet {
    display: flex;
    flex-direction: column;
    width: min(860px, calc(100vw - 48px));
    height: min(680px, calc(100vh - 64px));
    overflow: hidden;
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    outline: none;
    box-shadow: var(--shadow-pop);
  }
  header {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 10px 12px 10px 16px;
    border-bottom: 1px solid var(--border);
  }
  h2 {
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  header p,
  .cut {
    font-size: 12px;
    color: var(--text-muted);
  }
  .content {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: auto;
    background: var(--bg);
  }
  pre {
    flex: 1;
    padding: 14px 16px;
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--text);
    user-select: text;
  }
  img {
    max-width: 100%;
    max-height: 100%;
    margin: auto;
    object-fit: contain;
  }
  .note {
    margin: auto;
    font-size: 13px;
    color: var(--text-muted);
  }
  .cut {
    padding: 8px 16px;
    border-top: 1px solid var(--border);
  }
</style>
