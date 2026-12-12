<script lang="ts">
/** What happens after login, and how the connection and text behave. */
import { ENCODINGS } from "$features/terminal/encoding";
import FieldError from "$lib/ui/FieldError.svelte";
import type { HostForm } from "./hostform.svelte";

let { form: f }: { form: HostForm } = $props();

/** Older servers have screen, but no tmux. */
const TMUX = "tmux new -A -s hopsh || screen -xRR hopsh";
const keeps = $derived(/^tmux new -A -s hopsh\b/.test(f.startCommand.trim()));
const PAUSES = [
  { id: "", label: "Every 15 seconds" },
  { id: "30", label: "Every 30 seconds" },
  { id: "60", label: "Every minute" },
  { id: "300", label: "Every 5 minutes" },
  { id: "0", label: "Never" },
];
</script>

<label class="field">
  <span class="label">Start folder</span>
  <input
    class="input font-mono text-sm"
    bind:value={f.startFolder}
    placeholder="/var/www"
    spellcheck="false"
    autocomplete="off"
    aria-invalid={!!f.errors.startFolder}
    oninput={f.fix("startFolder")}
  />
  <FieldError message={f.errors.startFolder} />
</label>
<div class="field">
  <label class="field">
    <span class="label">Start command</span>
    <input
      class="input font-mono text-sm"
      bind:value={f.startCommand}
      placeholder="Typed for you after login"
      spellcheck="false"
      autocomplete="off"
      aria-invalid={!!f.errors.startCommand}
      oninput={f.fix("startCommand")}
    />
    <FieldError message={f.errors.startCommand} />
  </label>
  {#if !keeps}
    <button type="button" class="link" onclick={() => (f.startCommand = TMUX)}>Keep my work running when the connection drops</button>
  {/if}
  <span class="hint">
    {keeps
      ? "Programs keep running on the server when the connection drops, and you come back to the same screen. Uses tmux, or screen where there is no tmux."
      : "Runs again after a reconnect."}
  </span>
</div>
{#if f.protocol === "ssh"}
  <label class="field">
    <span class="label">Keep-alive</span>
    <select class="input" bind:value={f.keepAlive}>
      {#each PAUSES as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
      {#if !PAUSES.some((p) => p.id === f.keepAlive)}<option value={f.keepAlive}>Every {f.keepAlive} seconds</option>{/if}
    </select>
    <span class="hint">A small message that stops firewalls from dropping a quiet connection.</span>
  </label>
{/if}
<label class="field">
  <span class="label">Text encoding</span>
  <select class="input" bind:value={f.encoding}>
    {#each ENCODINGS as e (e.id)}<option value={e.id}>{e.label}</option>{/each}
  </select>
  <span class="hint">Change this if letters like é or 漢 come out wrong. New connections use it.</span>
</label>

<style>
  .label {
    font-size: 14px;
    color: var(--text-muted);
  }
  .hint {
    font-size: 14px;
    color: var(--text-muted);
  }
  .link {
    align-self: flex-start;
    font-size: 14px;
    color: var(--accent);
  }
  .link:hover {
    text-decoration: underline;
  }
</style>
