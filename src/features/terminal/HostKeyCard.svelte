<script lang="ts">
/** Is this the right server? Asked the first time, and loudly when its key changed. */

import { offerFocus } from "$lib/focus";
import { Check, CopySimple } from "$lib/icons";
import type { HostKeyDecision, HostKeyPrompt } from "$lib/ipc";

interface Props {
  prompt: HostKeyPrompt;
  production?: boolean;
  /** Its pane is the one in use. */
  front: boolean;
  onanswer: (d: HostKeyDecision) => void;
}

let { prompt, production = false, front, onanswer }: Props = $props();

let understood = $state(false);
let typed = $state("");
let copied = $state(false);
const target = $derived(prompt.port === 22 ? prompt.host : `${prompt.host}:${prompt.port}`);
const sure = $derived(production ? typed.trim() === prompt.host : understood);
/** ssh-ed25519 → the key file a server keeps it in. */
const file = $derived(
  prompt.keyType.includes("ed25519")
    ? "ed25519"
    : prompt.keyType.includes("ecdsa")
      ? "ecdsa"
      : "rsa",
);

/** "SHA256:abcd…" in groups of four, easier to compare by eye. */
const groups = (fp: string) => {
  const [algo, rest] = fp.includes(":") ? fp.split(/:(.*)/s) : ["", fp];
  return { algo, parts: (rest ?? "").match(/.{1,4}/g) ?? [] };
};

async function copy() {
  await navigator.clipboard.writeText(prompt.fingerprint);
  copied = true;
  setTimeout(() => (copied = false), 1200);
}
</script>

{#snippet fingerprint(fp: string, old = false)}
  {@const g = groups(fp)}
  <code class="grouped" class:old title={fp}>
    {#if g.algo}<span class="text-muted">{g.algo}</span>{/if}
    {#each g.parts as part, i (i)}<span>{part}</span>{/each}
  </code>
{/snippet}

{#if !prompt.changed}
  <div class="ask" role="dialog" aria-label="Check the server's key">
    <div>
      <h2>Is this your server?</h2>
      <p class="say">
        First time on <b>{target}</b>. Its key should match the one below. Hopsh remembers it and warns you if it ever changes.
      </p>
    </div>
    <div class="fp">
      <div class="flex items-center justify-between">
        <span class="text-muted">{prompt.keyType}</span>
        <button type="button" class="copy" onclick={copy}>
          {#if copied}<Check size={16} /> Copied{:else}<CopySimple size={16} /> Copy{/if}
        </button>
      </div>
      <span class="sr-only" data-testid="host-fingerprint">{prompt.fingerprint}</span>
      {@render fingerprint(prompt.fingerprint)}
    </div>
    <details class="text-muted">
      <summary class="w-fit cursor-pointer select-none hover:text-fg">How do I check?</summary>
      <p class="mt-2 leading-relaxed">
        On the server (or your host's web console), run this and compare. A cloud provider usually shows the
        same fingerprint in its dashboard.
      </p>
      <code class="mt-1.5 block font-mono break-all text-fg select-text">ssh-keygen -lf /etc/ssh/ssh_host_{file}_key.pub</code>
    </details>
    <div class="do">
      <button type="button" class="btn-ghost" onclick={() => onanswer("reject")}>Cancel</button>
      <button type="button" class="btn-secondary" onclick={() => onanswer("once")}>Connect once</button>
      <button type="button" class="btn-primary" {@attach front && offerFocus} onclick={() => onanswer("trust")}>Trust and connect</button>
    </div>
  </div>
{:else}
  <div class="ask" role="alertdialog" aria-label="The server's key changed">
    <div>
      <h2>This server's identity has changed</h2>
      <p class="say">
        <b>{target}</b> no longer has the key you trusted. Usually it was reinstalled or its keys were renewed. It can also
        mean someone is between you and the server, reading what you type.
      </p>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <div class="fp">
        <span class="text-sm text-muted">You trusted</span>
        {#each prompt.previous as fp (fp)}{@render fingerprint(fp, true)}{/each}
      </div>
      <div class="fp now">
        <span class="text-sm text-danger">It shows now ({prompt.keyType})</span>
        {@render fingerprint(prompt.fingerprint)}
      </div>
    </div>
    {#if production}
      <label class="field">
        <span class="text-sm text-muted">This is a production server. To replace the key, type <b class="font-mono text-fg select-text">{prompt.host}</b></span>
        <input class="input font-mono" bind:value={typed} autocomplete="off" spellcheck="false" />
      </label>
    {:else}
      <label class="check">
        <input type="checkbox" bind:checked={understood} />
        I checked the new key, or I know why it changed
      </label>
    {/if}
    <div class="do">
      <button type="button" class="btn-danger" disabled={!sure} onclick={() => onanswer("trust")}>Replace key and connect</button>
      <button type="button" class="btn-primary" {@attach front && offerFocus} onclick={() => onanswer("reject")}>Don't connect</button>
    </div>
  </div>
{/if}

<style>
  .ask {
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: 100%;
  }
  .say {
    margin-inline: auto;
  }
  .say b {
    font-weight: 400;
    color: var(--text);
  }
  .fp {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 18px;
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  .fp.now {
    background: var(--danger-soft);
  }
  .grouped {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 9px;
    font: 14px / 1.6 var(--font-mono);
    user-select: text;
  }
  .grouped.old {
    color: var(--text-muted);
  }
  .copy {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    margin-right: -10px;
    font-size: 14px;
    color: var(--text-muted);
    border-radius: 999px;
  }
  .copy:hover {
    color: var(--text);
    background: var(--surface-4);
  }
</style>
