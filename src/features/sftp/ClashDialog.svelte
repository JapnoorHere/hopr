<script lang="ts">
/** Names that are taken where files are going: one question, before anything moves. */
import { Folder } from "phosphor-svelte";
import type { Clash, ClashSide, ConflictPolicy } from "$lib/ipc";
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import type { ClashQuestion } from "./files.svelte";
import { fileTime, formatSize } from "./format";

let {
  question,
  onanswer,
}: {
  question: ClashQuestion;
  onanswer: (answers: Record<string, ConflictPolicy> | null) => void;
} = $props();

const CHOICES = [
  { id: "overwrite", label: "Replace" },
  { id: "rename", label: "Keep both" },
  { id: "skip", label: "Skip" },
] as const satisfies readonly { id: ConflictPolicy; label: string }[];

const clashes = $derived(question.clashes);
const one = $derived(clashes.length === 1 ? clashes[0] : null);
// svelte-ignore state_referenced_locally
let each = $state<Record<string, ConflictPolicy>>(
  Object.fromEntries(question.clashes.map((c) => [c.name, "skip"])),
);
const all = $derived.by(() => {
  const set = new Set(clashes.map((c) => each[c.name]));
  return set.size === 1 ? [...set][0] : undefined;
});
const newer = (c: Clash) => (c.incoming.modified ?? 0) > (c.existing.modified ?? 0);
const folders = $derived(clashes.some((c) => c.incoming.dir && c.existing.dir));

const setAll = (p: ConflictPolicy) => (each = Object.fromEntries(clashes.map((c) => [c.name, p])));
const onlyOlder = () =>
  (each = Object.fromEntries(clashes.map((c) => [c.name, newer(c) ? "overwrite" : "skip"])));
const answer = (p: ConflictPolicy) => onanswer(Object.fromEntries(clashes.map((c) => [c.name, p])));
</script>

{#snippet side(s: ClashSide, title: string, note: string)}
  <span class="side">
    <span class="what">{title}{#if note}<span class="note">{note}</span>{/if}</span>
    <span>{#if s.dir}<Folder size={13} weight="fill" /> Folder{:else}{formatSize(s.size)}{/if}</span>
    <span>{fileTime(s.modified)}</span>
  </span>
{/snippet}

<Modal label="Already exists" onclose={() => onanswer(null)} layer={60}>
  <div class="dialog" in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>{one ? `${one.name} is already there` : `${clashes.length} files are already there`}</h2>
    <p class="where">In {question.to}</p>
    {#if one}
      <div class="pair">
        {@render side(one.incoming, "New", newer(one) ? "newer" : "")}
        {@render side(one.existing, "There now", !newer(one) && one.incoming.modified !== one.existing.modified ? "newer" : "")}
      </div>
    {:else}
      <div class="all">
        <span>For all</span>
        <Segmented label="For all of them" compact options={CHOICES} value={all as ConflictPolicy} onchange={setAll} />
        <button type="button" class="btn-ghost" onclick={onlyOlder}>Replace older ones only</button>
      </div>
      <ul>
        {#each clashes as c (c.name)}
          <li>
            <span class="min-w-0 flex-1">
              <span class="name">{c.name}</span>
              <span class="facts">
                {#if c.incoming.dir}Folder{:else}New: {formatSize(c.incoming.size)}, {fileTime(c.incoming.modified)}. There: {formatSize(c.existing.size)}, {fileTime(c.existing.modified)}{/if}
              </span>
            </span>
            <Segmented label="What to do with {c.name}" compact options={CHOICES} value={each[c.name] ?? "skip"} onchange={(p) => (each[c.name] = p)} />
          </li>
        {/each}
      </ul>
    {/if}
    {#if folders}<p class="where">Replacing a folder combines the two. Files with the same name inside are replaced.</p>{/if}
    <footer>
      <button type="button" class="btn-ghost" onclick={() => onanswer(null)}>Cancel</button>
      <span class="flex-1"></span>
      {#if one}
        <button type="button" class="btn-ghost" onclick={() => answer("skip")}>Skip</button>
        <button type="button" class="btn-ghost" onclick={() => answer("rename")}>Keep both</button>
        <button type="button" class="btn-primary" onclick={() => answer("overwrite")}>Replace</button>
      {:else}
        <button type="button" class="btn-primary" onclick={() => onanswer(each)}>Continue</button>
      {/if}
    </footer>
  </div>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(600px, calc(100vw - 32px));
    max-height: min(560px, calc(100vh - 48px));
    padding: 20px;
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
  .where {
    font-size: 12px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  h2 + .where {
    margin-top: -8px;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .side span {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .what {
    font-weight: 600;
    color: var(--text);
  }
  .note {
    font-weight: 500;
    color: var(--accent);
  }
  .all {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    font-size: 13px;
    color: var(--text);
  }
  ul {
    min-height: 0;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 8px 10px;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .name,
  .facts {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    font-size: 13px;
    color: var(--text);
  }
  .facts {
    font-size: 12px;
    color: var(--text-muted);
  }
  footer {
    display: flex;
    gap: 8px;
  }
</style>
