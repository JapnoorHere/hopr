<script lang="ts">
/** How profiles open: one password for all, or one for each. Nothing is chosen beforehand. */
import { Check } from "$lib/icons";

type Way = "one" | "each";
interface Props {
  value: Way | null;
  onpick: (way: Way) => void;
  invalid?: boolean;
}
let { value, onpick, invalid = false }: Props = $props();

const WAYS = [
  { id: "one", name: "One password for all", text: "Type it once, then switch freely." },
  {
    id: "each",
    name: "One for each profile",
    text: "Each asks for its own. Good for keeping work apart.",
  },
] as const;

function arrows(e: KeyboardEvent) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  onpick(value === "one" ? "each" : "one");
  const all = (e.currentTarget as HTMLElement).querySelectorAll("button");
  all[value === "one" ? 0 : 1]?.focus();
}
</script>

<div class="ways" role="radiogroup" aria-label="How profiles open" tabindex="-1" data-invalid={invalid} onkeydown={arrows}>
  {#each WAYS as w, i (w.id)}
    <button type="button" role="radio" aria-checked={value === w.id} tabindex={value === w.id || (!value && i === 0) ? 0 : -1} class:on={value === w.id} onclick={() => onpick(w.id)}>
      <span class="dot">{#if value === w.id}<Check size={14} weight="bold" />{/if}</span>
      <b>{w.name}</b>
      <span class="text">{w.text}</span>
    </button>
  {/each}
</div>

<style>
  .ways {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 10px;
    outline: none;
  }
  button {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 16px 44px 16px 18px;
    text-align: left;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
    box-shadow: inset 0 0 0 1px transparent;
    transition:
      background var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  button:hover {
    background: var(--surface-4);
  }
  button.on {
    box-shadow: inset 0 0 0 2px var(--primary);
  }
  button:focus-visible {
    box-shadow: inset 0 0 0 2px var(--text);
  }
  .ways[data-invalid="true"] button {
    box-shadow: inset 0 0 0 1px var(--danger);
  }
  b {
    font-size: 15px;
    font-weight: 400;
    color: var(--text);
  }
  .text {
    font-size: 14px;
    line-height: 1.45;
    color: var(--text-muted);
  }
  .dot {
    position: absolute;
    top: 16px;
    right: 16px;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    color: var(--primary-fg);
    border-radius: 99px;
    box-shadow: inset 0 0 0 1.5px var(--border-control);
  }
  .on .dot {
    background: var(--primary);
    box-shadow: none;
  }
</style>
