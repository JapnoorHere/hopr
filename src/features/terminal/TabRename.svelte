<script lang="ts">
/** Typing a tab's name in the strip. Empty goes back to the automatic name. */
import { sessions, type Tab } from "./session.svelte";

let { tab, label }: { tab: Tab; label: string } = $props();

function save(value: string) {
  if (sessions.renaming !== tab.key) return;
  sessions.renaming = null;
  const name = value.trim();
  if (name !== label) tab.name = name || null;
}

function onkeydown(e: KeyboardEvent) {
  e.stopPropagation();
  if (e.key === "Enter") save((e.currentTarget as HTMLInputElement).value);
  else if (e.key === "Escape") sessions.renaming = null;
}

function focus(node: HTMLInputElement) {
  node.focus();
  node.select();
}
</script>

<input
  value={label}
  aria-label="Tab name"
  spellcheck="false"
  maxlength="60"
  use:focus
  {onkeydown}
  onblur={(e) => save(e.currentTarget.value)}
  onpointerdown={(e) => e.stopPropagation()}
/>

<style>
  input {
    flex: 1;
    min-width: 0;
    height: 24px;
    margin-left: 8px;
    padding: 0 6px;
    font-size: 12px;
    color: var(--text);
    background: var(--surface-1);
    border: 1px solid var(--accent);
    border-radius: 4px;
    outline: none;
  }
</style>
