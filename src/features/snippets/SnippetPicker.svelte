<script lang="ts">
/** Opened by `;;` in a terminal: find a snippet and run it without leaving the keyboard. */
import { onMount } from "svelte";
import { rank } from "$features/palette/rank";
import LinePicker, { type Place } from "$features/terminal/LinePicker.svelte";
import type { Snippet } from "$lib/ipc";
import CommandText from "./CommandText.svelte";
import { snippets } from "./snippets.svelte";

interface Props {
  place: Place;
  onpick: (s: Snippet) => void;
  oncancel: () => void;
}

let { place, onpick, oncancel }: Props = $props();

let query = $state("");
const lines = $derived.by(() => {
  const all = snippets.list.map((s) => ({
    id: s.id,
    section: "",
    title: s.name,
    detail: s.body.split("\n")[0] ?? "",
    words: `${s.body} ${s.folder} ${s.tags.join(" ")}`,
  }));
  return rank(query, all, () => 0, 50).flatMap((g) => g.items);
});

onMount(() => void snippets.refresh());

function pick(id: string) {
  const s = snippets.list.find((x) => x.id === id);
  if (s) onpick(s);
}
</script>

<LinePicker
  label="Pick a saved command"
  placeholder="Find a saved command"
  {place}
  {lines}
  {query}
  empty={snippets.list.length ? "No command matches" : "No commands saved yet"}
  onquery={(q) => (query = q)}
  onpick={pick}
  {oncancel}
>
  {#snippet detail(l)}<CommandText body={l.detail} />{/snippet}
</LinePicker>
