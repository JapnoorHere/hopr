<script lang="ts">
import { Certificate, CopySimple, DotsThree, Key, PencilSimple, Trash } from "phosphor-svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands, type SshKeyInfo } from "$lib/ipc";
import { expand } from "$lib/motion";
import { ago, fullTime } from "$lib/time";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import ContextItem from "$lib/ui/ContextItem.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import InlineRename from "$lib/ui/InlineRename.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { certificateUntil, keyType } from "./format";

let { key: k }: { key: SshKeyInfo } = $props();

let menu = $state(false);
let open = $state<"hosts" | "certificate" | "delete" | null>(null);
let cert = $state("");
let certError = $state<string | null>(null);
let row = $state<HTMLElement>();

const users = $derived(library.hosts.filter((h) => h.keyId === k.id));

async function copy() {
  await navigator.clipboard.writeText(k.publicKey);
  toast.success("Public key copied");
}

async function remove() {
  open = null;
  const r = wrap(await commands.keyDelete(k.id));
  if (!r.ok) return void toast.error(r.error.message);
  toast.success(`“${k.label}” deleted`);
  await library.refresh();
}

async function saveCert(text: string | null) {
  certError = null;
  const r = wrap(await commands.keySetCertificate(k.id, text));
  if (!r.ok) {
    if (text) certError = r.error.message;
    else toast.error(r.error.message);
    return;
  }
  toast.success(text ? "Certificate added" : "Certificate removed");
  open = null;
  cert = "";
  await library.refresh();
}

async function readCert(e: Event) {
  const file = (e.currentTarget as HTMLInputElement).files?.[0];
  if (file) cert = await file.text();
}

function show(id: string) {
  shell.close();
  library.editing = id;
}
</script>

<li data-key-id={k.id} bind:this={row}>
  <div class="row">
    <span class="mark"><Key size={17} /></span>
    <div class="text">
      <p class="label"><InlineRename value={k.label} label="key {k.label}" onsave={(l) => library.renameKey(k.id, l)} /></p>
      <p class="meta">
        {keyType(k.algorithm)} ·
        {#if users.length}
          <button type="button" class="link" aria-expanded={open === "hosts"} onclick={() => (open = open === "hosts" ? null : "hosts")}>Used by {users.length} host{users.length === 1 ? "" : "s"}</button>
        {:else}Not used yet{/if}
        · <span title={fullTime(k.createdAt)}>added {ago(k.createdAt).toLowerCase()}</span>
      </p>
      <code title={k.fingerprint}>{k.fingerprint}</code>
      {#if k.algorithm.startsWith("sk-")}<p class="meta">Needs a touch on the security key at every login.</p>{/if}
      {#if k.certificateInfo}
        {@const c = k.certificateInfo}
        <p class="meta" class:bad={c.expired} data-cert={k.label}>
          Certificate “{c.keyId}” for {c.principals.length ? c.principals.join(", ") : "any user"}, {certificateUntil(c)}
        </p>
      {/if}
    </div>
    <div class="acts">
      <button type="button" class="btn-ghost" aria-label="Copy public key of {k.label}" onclick={copy}><CopySimple size={14} /> <span class="word">Copy public key</span></button>
      <button type="button" class="btn-secondary" aria-label="Install {k.label} on a host" disabled={!library.hosts.length} onclick={() => (library.deploying = { hostId: null, keyId: k.id })}>Install…</button>
      <Menu label="More for this key" open={menu} onopenchange={(o) => (menu = o)} floating>
        {#snippet trigger(props)}
          <button type="button" class="more" aria-label="More for {k.label}" {...props}><DotsThree size={18} weight="bold" /></button>
        {/snippet}
        <ContextItem label="Rename" icon={PencilSimple} onselect={() => row?.querySelector<HTMLElement>(".label button")?.click()} />
        {#if k.certificateInfo}
          <ContextItem label="Remove certificate" icon={Certificate} onselect={() => saveCert(null)} />
        {:else}
          <ContextItem label="Add certificate…" icon={Certificate} onselect={() => (open = "certificate")} />
        {/if}
        <hr class="menu-sep" />
        <ContextItem label="Delete" icon={Trash} danger onselect={() => (open = "delete")} />
      </Menu>
    </div>
  </div>

  {#if open === "hosts"}
    <div class="extra hosts" transition:expand={{ duration: 160 }}>
      {#each users as h (h.id)}<button type="button" onclick={() => show(h.id)}>{h.label}</button>{/each}
    </div>
  {:else if open === "certificate"}
    <form class="extra" transition:expand={{ duration: 160 }} onsubmit={(e) => (e.preventDefault(), saveCert(cert))}>
      <textarea class="input font-mono" rows="3" bind:value={cert} placeholder="ssh-ed25519-cert-v01@openssh.com AAAA…" aria-label="Certificate for {k.label}" aria-invalid={!!certError} spellcheck="false" oninput={() => (certError = null)}></textarea>
      <FieldError message={certError} />
      <div class="foot">
        <label class="btn-ghost file">Choose a file<input type="file" accept=".pub,.txt" onchange={readCert} aria-label="Certificate file" /></label>
        <span></span>
        <button type="button" class="btn-ghost" onclick={() => (open = null)}>Cancel</button>
        <button type="submit" class="btn-primary" disabled={!cert.trim()}>Add certificate</button>
      </div>
    </form>
  {:else if open === "delete"}
    <div class="extra" transition:expand={{ duration: 160 }} onintroend={(e) => e.currentTarget.scrollIntoView({ block: "nearest" })}>
      {#if users.length}
        <div class="foot">
          <p>{users.length === 1 ? `${users[0]?.label} logs` : `${users.length} hosts log`} in with this key. Choose another way for {users.length === 1 ? "it" : "them"} first.</p>
          <button type="button" class="btn-ghost" onclick={() => (open = "hosts")}>Show {users.length === 1 ? "it" : "them"}</button>
        </div>
      {:else}
        <ConfirmBar tone="danger" label="Delete key" confirmLabel="Delete key" onconfirm={remove} oncancel={() => (open = null)}>
          Delete {k.label}? The private key can't be brought back.
        </ConfirmBar>
      {/if}
    </div>
  {/if}
</li>

<style>
  li:not(:first-child) {
    border-top: 1px solid var(--border);
  }
  .row {
    display: flex;
    gap: 14px;
    align-items: center;
    padding: 12px 12px 12px 16px;
  }
  .mark {
    display: grid;
    flex-shrink: 0;
    width: 34px;
    height: 34px;
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 12%, transparent);
    border-radius: 50%;
    place-items: center;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .label {
    font-weight: 500;
    color: var(--text);
  }
  .meta,
  code {
    font-size: 12px;
  }
  code {
    display: block;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .bad {
    color: var(--danger);
  }
  .link {
    color: var(--accent);
  }
  .link:hover {
    text-decoration: underline;
  }
  .acts {
    display: flex;
    flex-shrink: 0;
    gap: 4px;
    align-items: center;
  }
  .more {
    display: grid;
    width: 30px;
    height: 30px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    place-items: center;
  }
  .more:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .extra {
    padding: 0 12px 12px 64px;
  }
  .hosts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: 140px;
    overflow-y: auto;
  }
  .hosts button {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .hosts button:hover {
    background: var(--surface-2);
  }
  textarea {
    width: 100%;
    font-size: 12px;
  }
  .foot {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-top: 6px;
  }
  .foot span,
  .foot p {
    flex: 1;
  }
  .file {
    cursor: pointer;
  }
  .file input {
    position: absolute;
    width: 1px;
    opacity: 0;
  }
  .file:focus-within {
    outline: 2px solid var(--accent);
  }
  @container keys (max-width: 620px) {
    .word {
      display: none;
    }
    .extra {
      padding-left: 16px;
    }
  }
</style>
