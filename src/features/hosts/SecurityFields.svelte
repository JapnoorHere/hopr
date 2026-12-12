<script lang="ts">
/** One-time codes, certificates and the SSH agent. */
import { shell } from "$features/shell/shell.state.svelte";
import type { Host } from "$lib/ipc";
import FieldError from "$lib/ui/FieldError.svelte";
import type { HostForm } from "./hostform.svelte";
import { library } from "./library.svelte";

let { form: f, existing }: { form: HostForm; existing: Host | undefined } = $props();
const key = $derived(f.auth === "key" ? library.keys.find((k) => k.id === f.keyId) : undefined);
</script>

<div class="field">
  <label class="field">
    <span class="label">One-time codes</span>
    <input
      class="input font-mono"
      bind:value={f.totp}
      placeholder={existing?.hasTotp && !f.clearTotp ? "Saved. Type to change it" : "The setup key from your server"}
      spellcheck="false"
      autocomplete="off"
    />
    <span class="hint">Hopsh then answers "Verification code" for you. It is the long key shown next to the QR code.</span>
  </label>
  {#if existing?.hasTotp}
    <label class="check text-sm"><input type="checkbox" bind:checked={f.clearTotp} /> Forget the setup key</label>
  {/if}
</div>
{#if key}
  <div class="row">
    <span class="flex-1">
      <span class="label block">Certificate</span>
      <span class="hint">{key.certificate ? `${key.label} has one, and it is used first.` : `None for ${key.label}.`}</span>
    </span>
    <button type="button" class="btn-secondary" onclick={() => shell.openKeys("list")}>{key.certificate ? "Show" : "Add"}</button>
  </div>
{/if}
<div class="field">
  <label class="check"><input type="checkbox" bind:checked={f.agentForwarding} /> Let this server use my SSH agent</label>
  <span class="hint">So you can go on from there with your own keys (agent forwarding). Only for hosts you trust: an administrator there could use your keys while you are connected.</span>
</div>
{#if f.auth === "agent" || f.agentForwarding}
  <label class="field">
    <span class="label">Agent</span>
    <input
      class="input font-mono text-sm"
      bind:value={f.agentPath}
      placeholder={"The system's own, or \\\\.\\pipe\\name"}
      spellcheck="false"
      autocomplete="off"
      aria-invalid={!!f.errors.agentPath}
      oninput={f.fix("agentPath")}
    />
    <FieldError message={f.errors.agentPath} />
    <span class="hint">Leave empty for the usual one. Another agent has a pipe (Windows) or socket path of its own.</span>
  </label>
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
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
  }
</style>
