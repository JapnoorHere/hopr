<script lang="ts">
/** A setting that is on or off. */
import Row from "./Row.svelte";

interface Props {
  label: string;
  help?: string;
  checked: boolean;
  sub?: boolean;
  disabled?: boolean;
  onchange: (on: boolean) => void;
}

let { label, help, checked, sub = false, disabled = false, onchange }: Props = $props();
</script>

<Row {label} {help} {sub} whole>
  <input type="checkbox" role="switch" {checked} {disabled} aria-label={label} onchange={(e) => onchange(e.currentTarget.checked)} />
</Row>
