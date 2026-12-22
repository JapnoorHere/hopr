<script lang="ts">
/** What differs between your copy of a file and the server's. */
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { diffLines } from "./diff";

interface Props {
  name: string;
  mine: string;
  theirs: string;
  onclose: () => void;
  onsettle: (mine: boolean) => void;
}

let { name, mine, theirs, onclose, onsettle }: Props = $props();
const lines = $derived(diffLines(theirs, mine));
const SIGN = { mine: "+", theirs: "−", same: " ", gap: "" };
</script>

<Modal label="Changes in {name}" {onclose} layer={60}>
  <div class="dialog" in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <header>
      <h2>Changes in {name}</h2>
      <p><span class="key theirs">−</span> only on the server <span class="key mine">+</span> only in your copy</p>
    </header>
    <div class="code">
      {#each lines as l, i (i)}
        <div class="line {l.kind}"><span class="sign" aria-label={l.kind === "mine" ? "yours" : l.kind === "theirs" ? "server" : undefined}>{SIGN[l.kind]}</span>{l.text || " "}</div>
      {/each}
    </div>
    <footer>
      <button type="button" class="btn-ghost" onclick={onclose}>Decide later</button>
      <span class="flex-1"></span>
      <button type="button" class="btn-ghost" onclick={() => onsettle(false)}>Keep server's</button>
      <button type="button" class="btn-primary" onclick={() => onsettle(true)}>Upload mine</button>
    </footer>
  </div>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(820px, calc(100vw - 48px));
    max-height: min(640px, calc(100vh - 64px));
    overflow: hidden;
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  header,
  footer {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 12px 16px;
  }
  h2 {
    flex: 1;
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
  }
  p {
    font-size: 12px;
    color: var(--text-muted);
  }
  .key {
    display: inline-grid;
    width: 16px;
    margin-left: 8px;
    place-items: center;
    font-family: var(--font-mono);
    border-radius: 3px;
  }
  .code {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    color: var(--text);
    user-select: text;
    background: var(--bg);
    border-block: 1px solid var(--border);
  }
  .line {
    min-width: max-content;
    padding: 0 14px 0 0;
    white-space: pre;
  }
  .sign {
    display: inline-block;
    width: 28px;
    text-align: center;
    color: var(--text-muted);
    user-select: none;
  }
  .mine {
    background: color-mix(in oklab, var(--success) 18%, transparent);
  }
  .theirs {
    background: color-mix(in oklab, var(--danger) 18%, transparent);
  }
  .gap {
    color: var(--text-muted);
    background: var(--surface-1);
  }
</style>
