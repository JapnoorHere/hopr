<script lang="ts">
/** How Hopsh gets to a host: straight, through another host, a proxy or a command. */
import type { Host } from "$lib/ipc";
import { expand } from "$lib/motion";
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
  <span class="label">Jump server</span>
  <select class="input" bind:value={f.jumpHostId}>
    <option value="">None: connect directly</option>
    {#each jumps as j (j.id)}<option value={j.id}>{j.label} ({j.username}@{j.hostname})</option>{/each}
  </select>
  <span class="hint">Another saved server to go through first, like -J.</span>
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
    class="input font-mono text-sm"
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
{#if f.direct}
  <div class="grid gap-3" transition:expand={{ duration: 160 }}>
    <label class="field">
      <span class="label">Knock on ports first</span>
      <input
        class="input font-mono text-sm"
        bind:value={f.knock}
        placeholder="7000, 8000, 9000/udp"
        spellcheck="false"
        autocomplete="off"
        aria-invalid={!!f.errors.knock}
        oninput={f.fix("knock")}
        onblur={() => f.leave("knock", true)}
      />
      <FieldError message={f.errors.knock} />
      <span class="hint">For servers that open SSH only after these ports were tried in this order.</span>
    </label>
    <label class="field">
      <span class="label">Wake address (MAC)</span>
      <input
        class="input font-mono text-sm"
        bind:value={f.wakeMac}
        placeholder="00:11:22:33:44:55"
        spellcheck="false"
        autocomplete="off"
        aria-invalid={!!f.errors.wakeMac}
        oninput={f.fix("wakeMac")}
        onblur={() => f.leave("wakeMac", true)}
      />
      <FieldError message={f.errors.wakeMac} />
      <span class="hint">Turns on a sleeping computer in your network when you connect. Wake-on-LAN has to be enabled there.</span>
    </label>
  </div>
{/if}

<style>
  .label {
    font-size: 14px;
    color: var(--text-muted);
  }
  .hint {
    font-size: 14px;
    color: var(--text-muted);
  }
</style>
