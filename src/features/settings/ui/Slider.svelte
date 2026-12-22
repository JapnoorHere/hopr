<script lang="ts">
/** A setting on a scale, with its value written beside it. */
import Row from "./Row.svelte";

interface Props {
  label: string;
  help?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** The value as people read it ("14 px"). */
  shown: string;
  onchange: (value: number) => void;
}

let { label, help, value, min, max, step = 1, shown, onchange }: Props = $props();
</script>

<Row {label} {help} whole>
  <input type="range" {min} {max} {step} {value} aria-label={label} aria-valuetext={shown} oninput={(e) => onchange(Number(e.currentTarget.value))} />
  <output class="tabular">{shown}</output>
</Row>

<style>
  input {
    width: 150px;
  }
  output {
    min-width: 52px;
    font-size: 13px;
    color: var(--text-muted);
    text-align: right;
    white-space: nowrap;
  }
</style>
