<script lang="ts">
/** Ctrl+R in a terminal (a setting): search every command Hopsh remembers, not one shell's. */
import { onMount } from "svelte";
import LinePicker, { type Place } from "$features/terminal/LinePicker.svelte";
import { type CommandRecord, commands } from "$lib/ipc";
import { ago } from "$lib/time";
import Kbd from "$lib/ui/Kbd.svelte";

interface Props {
  place: Place;
  /** The host of the pane: its own commands come first. */
  hostId: string | null;
  onpick: (command: string, run: boolean) => void;
  oncancel: () => void;
}

let { place, hostId, onpick, oncancel }: Props = $props();

let query = $state("");
let found = $state.raw<CommandRecord[]>([]);
let asked = 0;

const lines = $derived(
  found.map((c) => ({
    id: c.id,
    title: c.command,
    code: true,
    detail: [c.hostLabel, c.cwd, ago(c.startedAt)].filter(Boolean).join(" · "),
  })),
);

async function search(q: string) {
  query = q;
  const turn = ++asked;
  const r = await commands.historyList(q, null, null, false, 300);
  if (turn !== asked || r.status !== "ok") return;
  // Each command once, newest first, with this host's ahead of the others'.
  const once = new Map<string, CommandRecord>();
  for (const c of r.data) if (!once.has(c.command)) once.set(c.command, c);
  const all = [...once.values()];
  const here = (c: CommandRecord) => (c.hostId ?? "") === (hostId ?? "");
  found = [...all.filter(here), ...all.filter((c) => !here(c))].slice(0, 60);
}

onMount(() => void search(""));

function pick(id: string, run: boolean) {
  const c = found.find((x) => x.id === id);
  if (c) onpick(c.command, run);
}
</script>

<LinePicker label="Search history" placeholder="Search every command" {place} {lines} {query} empty={query ? "No command matches" : "No commands yet"} onquery={(q) => void search(q)} onpick={pick} {oncancel}>
  {#snippet footer()}
    <span><Kbd keys="Enter" /> put on the line</span>
    <span><Kbd keys="Shift+Enter" /> run</span>
  {/snippet}
</LinePicker>
