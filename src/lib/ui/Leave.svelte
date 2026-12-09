<script lang="ts">
/**
 * The way out of a page or a side panel: always before its title. At the right it would sit
 * beside the window's own buttons, as a second × that does something else.
 */
import { ArrowLeft, CaretDoubleRight } from "$lib/icons";
import IconButton from "./IconButton.svelte";

interface Props {
  label: string;
  /** A panel at the right edge slides away; a page goes back. */
  panel?: boolean;
  onclick: () => void;
}

let { label, panel = false, onclick }: Props = $props();
const Icon = $derived(panel ? CaretDoubleRight : ArrowLeft);
</script>

<IconButton {label} shortcut="Esc" size={36} tip="bottom-start" {onclick}><Icon size={20} /></IconButton>
