<script lang="ts">
/** Is this the right server? Asked the first time, and loudly when its key changed. */

import { Check, CopySimple, ShieldCheck, ShieldWarning } from "phosphor-svelte";
import { offerFocus } from "$lib/focus";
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
  <div class="panel w-[28rem]" role="dialog" aria-label="Verify host key">
    <div class="flex items-start gap-3">
      <span class="mt-0.5 text-accent"><ShieldCheck size={22} /></span>
      <div class="min-w-0 flex-1">
        <h2 class="text-base font-semibold text-fg">Is this your server?</h2>
        <p class="mt-1 text-sm text-muted">
          This is the first connection to <b class="font-medium text-fg">{target}</b>. Its key should match the one below.
          Hopr remembers it and warns you if it ever changes.
        </p>
      </div>
    </div>
    <div class="fp">
      <div class="flex items-center justify-between">
        <span class="text-xs text-muted">{prompt.keyType}</span>
        <button type="button" class="copy" onclick={copy}>
          {#if copied}<Check size={13} /> Copied{:else}<CopySimple size={13} /> Copy{/if}
        </button>
      </div>
      <span class="sr-only" data-testid="host-fingerprint">{prompt.fingerprint}</span>
      {@render fingerprint(prompt.fingerprint)}
    </div>
    <details class="text-xs text-muted">
      <summary class="w-fit cursor-pointer select-none hover:text-fg">How do I check?</summary>
      <p class="mt-2 leading-relaxed">
        On the server (or your host's web console), run this and compare. A cloud provider usually shows the
        same fingerprint in its dashboard.
      </p>
      <code class="mt-1.5 block font-mono break-all text-fg select-text">ssh-keygen -lf /etc/ssh/ssh_host_{file}_key.pub</code>
    </details>
    <div class="flex justify-end gap-2">
      <button type="button" class="btn-ghost" onclick={() => onanswer("reject")}>Cancel</button>
      <button type="button" class="btn-ghost" onclick={() => onanswer("once")}>Connect once</button>
      <button type="button" class="btn-primary" {@attach front && offerFocus} onclick={() => onanswer("trust")}>Trust and connect</button>
    </div>
  </div>
{:else}
  <div class="panel danger w-[34rem]" role="alertdialog" aria-label="Host key changed">
    <div class="flex items-start gap-3">
      <span class="mt-0.5 text-danger"><ShieldWarning size={26} weight="fill" /></span>
      <div class="min-w-0 flex-1">
        <h2 class="text-base font-semibold text-fg">This server's identity has changed</h2>
        <p class="mt-1 text-sm text-muted">
          <b class="font-medium text-fg">{target}</b> no longer has the key you trusted. Usually it was reinstalled or its keys
          were renewed. It can also mean someone is between you and the server, reading what you type.
        </p>
      </div>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <div class="fp">
        <span class="text-xs text-muted">You trusted</span>
        {#each prompt.previous as fp (fp)}{@render fingerprint(fp, true)}{/each}
      </div>
      <div class="fp now">
        <span class="text-xs text-danger">It shows now ({prompt.keyType})</span>
        {@render fingerprint(prompt.fingerprint)}
      </div>
    </div>
    {#if production}
      <label class="field">
        <span class="text-xs text-muted">This is a production host. To replace the key, type <b class="font-mono text-fg select-text">{prompt.host}</b></span>
        <input class="input font-mono" bind:value={typed} autocomplete="off" spellcheck="false" />
      </label>
    {:else}
      <label class="check">
        <input type="checkbox" bind:checked={understood} />
        I checked the new key, or I know why it changed
      </label>
    {/if}
    <div class="flex justify-end gap-2">
      <button type="button" class="btn-danger" disabled={!sure} onclick={() => onanswer("trust")}>Replace key and connect</button>
      <button type="button" class="btn-primary" {@attach front && offerFocus} onclick={() => onanswer("reject")}>Don't connect</button>
    </div>
  </div>
{/if}

<style>
  .fp {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }
  .fp.now {
    border-color: color-mix(in oklab, var(--danger) 45%, var(--border));
  }
  .grouped {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 8px;
    font: 12px/1.6 var(--font-mono);
    color: var(--text);
    user-select: text;
  }
  .grouped.old {
    color: var(--text-muted);
  }
  .copy {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 24px;
    padding: 0 6px;
    font-size: 12px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .copy:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .danger {
    border-color: color-mix(in oklab, var(--danger) 60%, var(--border));
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--danger) 18%, transparent);
  }
</style>
