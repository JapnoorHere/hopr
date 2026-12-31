<script lang="ts">
/** Recovery keys, shown once: save, copy or write them down before going on. */
import { saveText } from "$lib/download";
import { Check, Copy, DownloadSimple } from "$lib/icons";
import { toast } from "$lib/ui/toast.svelte";

export interface RecoveryKey {
  /** What it opens. */
  name: string;
  key: string;
}
interface Props {
  keys: RecoveryKey[];
  /** What the file says they are for. */
  note: string;
  /** They left this window. */
  safe: boolean;
}
let { keys, note, safe = $bindable(false) }: Props = $props();

let kept = $state<"copied" | "saved" | "written" | null>(null);
const many = $derived(keys.length > 1);
const text = $derived(keys.map((k) => (many ? `${k.name}\n${k.key}` : k.key)).join("\n\n"));

function keep(how: typeof kept) {
  kept = how;
  safe = true;
}
async function copy() {
  await navigator.clipboard.writeText(text);
  keep("copied");
  toast.success(many ? "Recovery keys copied" : "Recovery key copied");
}
async function save() {
  const title = many ? "Hopsh recovery keys" : "Hopsh recovery key";
  const saved = await saveText(
    many ? "hopsh-recovery-keys.txt" : "hopsh-recovery-key.txt",
    `${title}\n\n${text}\n\n${note} Keep ${many ? "them" : "it"} somewhere safe,\nnot only on this computer.\n`,
  );
  if (saved) keep("saved");
}
</script>

<div class="keys" class:many>
  {#each keys as k (k.name)}
    <div>
      {#if many}<span>{k.name}</span>{/if}
      <code class="select-text" data-testid="recovery-key">{k.key}</code>
    </div>
  {/each}
</div>
<div class="row">
  <button type="button" class="btn-secondary" onclick={save}>
    {#if kept === "saved"}<Check size={18} /> Saved{:else}<DownloadSimple size={18} /> Save to a file{/if}
  </button>
  <button type="button" class="btn-secondary" onclick={copy}>
    {#if kept === "copied"}<Check size={18} /> Copied{:else}<Copy size={18} /> Copy{/if}
  </button>
  {#if !kept}<button type="button" class="btn-ghost" onclick={() => keep("written")}>I wrote {many ? "them" : "it"} down</button>{/if}
</div>

<style>
  .keys {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .keys.many {
    max-height: 300px;
    overflow-y: auto;
  }
  .keys span {
    display: block;
    margin-bottom: 4px;
    font-size: 14px;
    color: var(--text-muted);
  }
  code {
    display: block;
    padding: 18px 20px;
    font-family: var(--font-mono);
    font-size: 16px;
    line-height: 1.6;
    color: var(--text);
    text-align: center;
    word-break: break-word;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .many code {
    text-align: left;
    padding: 12px 16px;
    font-size: 14px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
</style>
