<script lang="ts">
/** The part of the host editor that is always open: address, user, name, sign-in. */

import { CheckCircle, Info } from "phosphor-svelte";
import { keyType } from "$features/keys/format";
import { shell } from "$features/shell/shell.state.svelte";
import { parseTarget } from "$features/terminal/target";
import { takeFocus } from "$lib/focus";
import { type AuthKind, commands, type Host, inTauri, type Protocol } from "$lib/ipc";
import { appear, expand } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import Segmented, { type SegmentOption } from "$lib/ui/Segmented.svelte";
import type { HostForm } from "./hostform.svelte";
import { library } from "./library.svelte";
import SerialFields from "./SerialFields.svelte";
import { parseSshLine } from "./sshline";

interface Props {
  form: HostForm;
  existing: Host | undefined;
  /** What filling in from a command left to do. */
  notes: string[] | null;
}

let { form: f, existing, notes = $bindable() }: Props = $props();
let serialPorts = $state<string[]>([]);
const hasKeys = $derived(library.keys.length > 0);

const PROTOCOLS: SegmentOption<Protocol>[] = [
  { id: "ssh", label: "SSH" },
  { id: "telnet", label: "Telnet" },
  { id: "serial", label: "Serial" },
];
const AUTHS: SegmentOption<AuthKind>[] = [
  { id: "password", label: "Password" },
  { id: "key", label: "Key" },
  { id: "agent", label: "SSH agent" },
];

$effect(() => {
  if (f.protocol !== "serial" || !inTauri) return;
  void commands.serialPorts().then((r) => {
    if (r.status === "ok") serialPorts = r.data;
  });
});

/** A whole ssh command, or user@host:port, pasted or typed into the address. */
function takeLine(text: string): boolean {
  const command = parseSshLine(text);
  const target = command ?? (text.includes("@") ? parseTarget(text) : null);
  if (!target) return false;
  const missing = f.fill(target, library.hosts, library.keys);
  notes = command ? missing : null;
  return true;
}

function onpaste(e: ClipboardEvent) {
  if (takeLine(e.clipboardData?.getData("text/plain") ?? "")) e.preventDefault();
}

function leaveAddress() {
  if (!takeLine(f.hostname)) f.leave("hostname", hasKeys);
}
</script>

<Segmented label="Protocol" options={PROTOCOLS} value={f.protocol} onchange={(p) => f.setProtocol(p)} />
{#if f.protocol === "serial"}
  <SerialFields
    bind:port={f.hostname}
    bind:baud={f.baud}
    bind:dataBits={f.dataBits}
    bind:parity={f.parity}
    bind:stopBits={f.stopBits}
    bind:flow={f.flow}
    ports={serialPorts}
    errors={f.errors}
    fix={f.fix}
  />
{:else}
  <div class="field">
    <div class="grid grid-cols-[1fr_76px] gap-2">
      <label class="field">
        <span class="label">Address</span>
        <input
          class="input"
          bind:value={f.hostname}
          placeholder={f.protocol === "ssh" ? "10.0.3.4, or paste an ssh command" : "10.0.3.4"}
          spellcheck="false"
          autocomplete="off"
          {@attach takeFocus}
          aria-invalid={!!f.errors.hostname}
          oninput={() => {
            f.fix("hostname")();
            notes = null;
          }}
          {onpaste}
          onblur={leaveAddress}
        />
      </label>
      <label class="field">
        <span class="label">Port</span>
        <input
          class="input tabular"
          bind:value={f.port}
          inputmode="numeric"
          aria-invalid={!!f.errors.port}
          oninput={f.fix("port")}
          onblur={() => f.leave("port", hasKeys)}
        />
      </label>
    </div>
    <FieldError message={f.errors.hostname} />
    <FieldError message={f.errors.port} />
    {#if notes}
      <div class="filled" role="status" transition:expand={{ duration: 160 }}>
        <p><CheckCircle size={14} weight="fill" class="text-success" />Filled in.</p>
        {#each notes as n (n)}<p><Info size={14} />{n}</p>{/each}
      </div>
    {/if}
  </div>
  <label class="field">
    <span class="label">User{f.protocol === "telnet" ? " (optional)" : ""}</span>
    <input
      class="input"
      bind:value={f.username}
      placeholder={f.protocol === "telnet" ? "You log in at the device's prompt" : "deploy"}
      spellcheck="false"
      autocomplete="off"
      aria-invalid={!!f.errors.username}
      oninput={f.fix("username")}
      onblur={() => f.leave("username", hasKeys)}
    />
    <FieldError message={f.errors.username} />
  </label>
{/if}
{#if f.protocol === "telnet"}
  <p class="warn" role="note" transition:expand>
    Telnet isn't encrypted: anyone on the way can read what you type, passwords too. Use it for lab gear and devices
    that can't do SSH.
  </p>
{/if}
<label class="field">
  <span class="label">Name</span>
  <input
    class="input"
    bind:value={f.label}
    placeholder={f.hostname || "What you call it"}
    autocomplete="off"
    aria-invalid={!!f.errors.label}
    oninput={f.fix("label")}
  />
  <FieldError message={f.errors.label} />
</label>

{#if f.protocol === "ssh"}
  <div class="field">
    <span class="label">Sign in with</span>
    <Segmented
      label="Sign in with"
      options={AUTHS}
      value={f.auth}
      onchange={(a) => {
        f.auth = a;
        f.errors.key = undefined;
      }}
    />
    {#if f.auth === "password"}
      <div class="field" in:appear={{ y: 4, duration: 160 }}>
        <PasswordInput
          bind:value={f.password}
          aria-label="Password"
          placeholder={existing?.hasPassword && !f.clearPassword ? "Saved. Type to change it" : "Leave empty to be asked each time"}
        />
        {#if existing?.hasPassword}
          <label class="check text-xs"><input type="checkbox" bind:checked={f.clearPassword} /> Forget the saved password</label>
        {/if}
      </div>
    {:else if f.auth === "key"}
      <div class="field" in:appear={{ y: 4, duration: 160 }}>
        {#if hasKeys}
          <select class="input" bind:value={f.keyId} aria-label="Key" aria-invalid={!!f.errors.key} onchange={f.fix("key")}>
            {#if !f.keyId}<option value="" disabled>Choose a key</option>{/if}
            {#each library.keys as k (k.id)}<option value={k.id}>{k.label} ({keyType(k.algorithm)})</option>{/each}
          </select>
        {:else}
          <p class="hint" data-invalid={!!f.errors.key}>
            No keys in Hopr yet. Make one here, or import the private key you already use, like ~/.ssh/id_ed25519.
          </p>
        {/if}
        <FieldError message={f.errors.key} />
        <div class="flex gap-2">
          <button type="button" class="btn-secondary" onclick={() => shell.openKeys("generate")}>New key</button>
          <button type="button" class="btn-secondary" onclick={() => shell.openKeys("import")}>Import key</button>
        </div>
      </div>
    {:else}
      <p class="hint" in:appear={{ y: 4, duration: 160 }}>
        Uses the keys in your SSH agent. On Windows that is the OpenSSH agent or Pageant. To use another one, such as
        1Password's, see Security.
      </p>
    {/if}
  </div>
{/if}

<style>
  .label {
    font-size: 13px;
    color: var(--text-muted);
  }
  .hint,
  .filled {
    font-size: 12px;
    line-height: 1.45;
    color: var(--text-muted);
  }
  .filled {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    background: var(--surface-2);
    border-radius: var(--radius-sm);
  }
  .filled p {
    display: flex;
    gap: 6px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .filled :global(svg) {
    flex-shrink: 0;
    margin-top: 1px;
  }
  .warn {
    padding: 8px 10px;
    font-size: 12px;
    color: var(--text);
    background: color-mix(in oklab, var(--warning) 14%, transparent);
    border-left: 2px solid var(--warning);
    border-radius: var(--radius-sm);
  }
</style>
