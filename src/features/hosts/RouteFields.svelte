<script lang="ts">
/** How Hopr gets to a host: straight, through another host, a proxy or a command. */
import type { Host } from "$lib/ipc";
import FieldError from "$lib/ui/FieldError.svelte";
import { jumpCandidates } from "./chain";
import type { HostForm } from "./hostform.svelte";
import { library } from "./library.svelte";
import ProxyFields from "./ProxyFields.svelte";

let { form: f, existing }: { form: HostForm; existing: Host | undefined } = $props();
const jumps = $derived(
  jumpCandidates(existing?.id ?? null, library.hosts).filter((h) => h.protocol === "ssh"),
);
</script>

<label class="field">
  <span class="label">Jump host</span>
  <select class="input" bind:value={f.jumpHostId}>
    <option value="">None: connect directly</option>
    {#each jumps as j (j.id)}<option value={j.id}>{j.label} ({j.username}@{j.hostname})</option>{/each}
  </select>
  <span class="hint">Another saved host to go through first, like -J.</span>
</label>
<ProxyFields
  bind:protocol={f.proxyProtocol}
  bind:host={f.proxyHost}
  bind:port={f.proxyPort}
  bind:user={f.proxyUser}
  bind:password={f.proxyPassword}
  bind:forgetPassword={f.clearProxyPassword}
  savedPassword={!!existing?.hasProxyPassword}
  viaJump={!!f.jumpHostId}
  errors={f.errors}
  fix={f.fix}
/>
<label class="field">
  <span class="label">ProxyCommand</span>
  <input
    class="input font-mono text-xs"
    bind:value={f.proxyCommand}
    placeholder="cloudflared access ssh --hostname %h"
    spellcheck="false"
    autocomplete="off"
    aria-invalid={!!f.errors.proxyCommand}
    oninput={f.fix("proxyCommand")}
    onblur={() => f.leave("proxyCommand", true)}
  />
  <FieldError message={f.errors.proxyCommand} />
  <span class="hint">A program on this computer that carries the connection. %h is the address, %p the port, %r the user.</span>
</label>

<style>
  .label {
    font-size: 13px;
    color: var(--text-muted);
  }
  .hint {
    font-size: 12px;
    color: var(--text-muted);
  }
</style>
