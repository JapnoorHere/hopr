<script lang="ts">
/** Servers whose identity you accepted. Hopr warns when one answers with another key. */
import { ShieldCheck } from "phosphor-svelte";
import { onMount } from "svelte";
import { library } from "$features/hosts/library.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands, type KnownHost } from "$lib/ipc";
import { ago, fullTime } from "$lib/time";
import { toast } from "$lib/ui/toast.svelte";
import { hostsFor, keyType, serverName } from "./format";

const HOW: Record<string, string> = {
  tofu: "trusted",
  imported: "imported from known_hosts",
  manual: "added",
};

let all = $state.raw<KnownHost[]>([]);
let query = $state("");
let loaded = $state(false);

const rows = $derived(
  all.map((k) => ({
    k,
    name: serverName(k),
    hosts: hostsFor(k, library.hosts).map((h) => h.label),
  })),
);
const shown = $derived.by(() => {
  const words = query.trim().toLowerCase().split(/\s+/);
  return rows.filter(({ k, name, hosts }) => {
    const text = `${name} ${hosts.join(" ")} ${k.fingerprint}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
});

async function load() {
  const r = wrap(await commands.knownHostsList());
  if (r.ok) all = r.data;
  loaded = true;
}
onMount(() => void load());

async function forget(k: KnownHost) {
  const r = wrap(await commands.knownHostDelete(k.id));
  if (!r.ok) return void toast.error(r.error.message);
  toast.success(`${serverName(k)} forgotten. You are asked again when you next connect.`);
  await load();
}
</script>

{#if all.length > 5}
  <input type="search" class="input find" bind:value={query} placeholder="Search by name, address or fingerprint" aria-label="Search trusted servers" />
{/if}
{#if shown.length}
  <ul>
    {#each shown as { k, name, hosts } (k.id)}
      <li>
        <span class="mark"><ShieldCheck size={16} /></span>
        <div class="text">
          <p class="name">{name}{#if hosts.length}<span title={hosts.join(", ")}>{hosts.slice(0, 2).join(", ")}{hosts.length > 2 ? ` and ${hosts.length - 2} more` : ""}</span>{/if}</p>
          <code title={k.fingerprint}>{keyType(k.keyType)} · {k.fingerprint}</code>
        </div>
        <span class="when" title="First {fullTime(k.firstSeenAt)}, last seen {fullTime(k.lastSeenAt)}">{HOW[k.source] ?? "trusted"} {ago(k.firstSeenAt).toLowerCase()}</span>
        <button type="button" class="btn-ghost" aria-label="Forget {name}" onclick={() => forget(k)}>Forget</button>
      </li>
    {/each}
  </ul>
{:else if loaded}
  <p class="none">{query ? "No server matches." : "When you connect to a server for the first time and trust it, it shows up here."}</p>
{/if}

<style>
  .find {
    width: min(380px, 100%);
  }
  ul {
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 52px;
    padding: 6px 10px 6px 14px;
    content-visibility: auto;
    contain-intrinsic-size: auto 52px;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .mark {
    color: var(--success);
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .name,
  code {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    color: var(--text);
  }
  .name span {
    margin-left: 8px;
    font-size: 12px;
    color: var(--text-muted);
  }
  code {
    display: block;
    font-size: 11.5px;
  }
  .when {
    font-size: 12px;
    white-space: nowrap;
  }
  .none {
    padding: 32px 0;
    text-align: center;
  }
  @container keys (max-width: 560px) {
    .when {
      display: none;
    }
  }
</style>
