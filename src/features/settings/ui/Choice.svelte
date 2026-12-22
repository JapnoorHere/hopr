<script lang="ts" generics="T extends string | number">
/** A setting picked from a short list. */
import Row from "./Row.svelte";

interface Props {
  label: string;
  help?: string;
  /** Accessible name, when it isn't the label. */
  name?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  sub?: boolean;
  onchange: (value: T) => void;
}

let { label, help, name, value, options, sub = false, onchange }: Props = $props();

function pick(e: Event & { currentTarget: HTMLSelectElement }) {
  const o = options[e.currentTarget.selectedIndex];
  if (o) onchange(o.value);
}
</script>

<Row {label} {help} {sub} whole>
  <select class="input" value={String(value)} aria-label={name ?? label} onchange={pick}>
    {#each options as o (o.value)}<option value={String(o.value)}>{o.label}</option>{/each}
  </select>
</Row>

<style>
  select {
    width: 210px;
  }
</style>
