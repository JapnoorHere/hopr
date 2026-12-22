<script lang="ts">
/** A file name being typed in its row. Enter saves, Esc or leaving it empty puts it away. */
import { tick } from "svelte";
import { baseName } from "./format";

interface Props {
  value: string;
  label: string;
  /** Resolves to what is wrong with the name, or null when it was saved. */
  onsave: (name: string) => Promise<string | null>;
  oncancel: () => void;
}

let { value, label, onsave, oncancel }: Props = $props();
// svelte-ignore state_referenced_locally
let draft = $state(value);
let error = $state<string | null>(null);
let busy = false;

function problem(name: string): string | null {
  if (name.includes("/")) return "A name can't contain /";
  if (name === "." || name === "..") return "Pick another name";
  return null;
}

async function save() {
  if (busy) return;
  const name = draft.trim();
  if (!name || name === value) return oncancel();
  error = problem(name);
  if (error) return;
  busy = true;
  error = await onsave(name);
  busy = false;
}

function onkeydown(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === "Enter") void save();
  else if (e.key === "Escape") oncancel();
  else return;
  e.preventDefault();
}

/** Select the name without its extension: that is the part people change. */
function focus(node: HTMLInputElement) {
  node.focus();
  // The value arrives after the element does.
  void tick().then(() => {
    const dot = baseName(value).lastIndexOf(".");
    node.setSelectionRange(0, dot > 0 ? dot : value.length);
  });
}
</script>

<span class="wrap">
  <input
    use:focus
    bind:value={draft}
    class="input"
    aria-label={label}
    aria-invalid={!!error}
    spellcheck="false"
    autocomplete="off"
    oninput={() => (error = null)}
    onblur={() => void save()}
    onpointerdown={(e) => e.stopPropagation()}
    onclick={(e) => e.stopPropagation()}
    ondblclick={(e) => e.stopPropagation()}
    {onkeydown}
  />
  {#if error}<span class="error" role="alert">{error}</span>{/if}
</span>

<style>
  .wrap {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
  }
  .input {
    width: min(100%, 360px);
    height: 24px;
    padding: 0 6px;
    font-size: 13px;
  }
  .error {
    position: absolute;
    top: 27px;
    left: 0;
    z-index: 5;
    padding: 3px 8px;
    font-size: 12px;
    color: var(--danger);
    white-space: nowrap;
    background: var(--surface-3);
    border: 1px solid var(--danger);
    border-radius: var(--radius-sm);
  }
</style>
