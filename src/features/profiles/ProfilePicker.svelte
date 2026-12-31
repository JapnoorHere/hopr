<script lang="ts">
/**
 * "Choose a profile": shown when Hopsh opens (like a browser's profile picker) and from the
 * switcher. Picking the open profile carries on; another one opens in place.
 */

import { fade } from "svelte/transition";
import { sessions } from "$features/terminal/session.svelte";
import { passwords } from "$features/vault/passwords.svelte";
import { ArrowLeft, Plus } from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import type { Profile } from "$lib/ipc";
import { appear, stagger } from "$lib/motion";
import { motion } from "$lib/platform";
import Glow from "$lib/ui/Glow.svelte";
import Title from "$lib/ui/Title.svelte";
import { toast } from "$lib/ui/toast.svelte";
import ProfileDeleteDialog from "./ProfileDeleteDialog.svelte";
import ProfileDialog from "./ProfileDialog.svelte";
import ProfileTile from "./ProfileTile.svelte";
import { profiles } from "./profiles.svelte";
import SwitchAsk from "./SwitchAsk.svelte";

/** Opened from the switcher (can be dismissed), rather than at start-up. */
let { dismissible = false }: { dismissible?: boolean } = $props();

let editing = $state<Profile | null | "new">(null);
let deleting = $state<Profile | null>(null);
/** The profile whose ⋯ menu is open. */
let menuFor = $state<string | null>(null);
/** Switching away with tabs open asks first. */
let confirming = $state<Profile | null>(null);
let grid = $state<HTMLDivElement>();

async function pick(p: Profile) {
  if (p.id !== profiles.current && sessions.sessionTabs.length > 0 && confirming?.id !== p.id) {
    confirming = p;
    return;
  }
  confirming = null;
  const r = await profiles.open(p.id);
  if (!r.ok) toast.error(r.error.message);
}

function close() {
  if (dismissible) profiles.picking = false;
}

function onkey(e: KeyboardEvent) {
  // A dialog or menu on top handles its own keys (Esc closes it, not the picker).
  if (editing || deleting || menuFor) return;
  const tiles = [...(grid?.querySelectorAll<HTMLElement>("[data-tile]") ?? [])];
  const at = tiles.indexOf(document.activeElement as HTMLElement);
  if (e.key === "Escape") {
    if (confirming) confirming = null;
    else close();
    e.preventDefault();
    e.stopImmediatePropagation();
  } else if (["ArrowRight", "ArrowDown"].includes(e.key)) {
    tiles[(at + 1) % tiles.length]?.focus();
    e.preventDefault();
  } else if (["ArrowLeft", "ArrowUp"].includes(e.key)) {
    tiles[(at - 1 + tiles.length) % tiles.length]?.focus();
    e.preventDefault();
  } else if (/^[1-9]$/.test(e.key) && !(e.target instanceof HTMLInputElement)) {
    const p = profiles.list[Number(e.key) - 1];
    if (p) void pick(p);
  }
}

$effect(() => void passwords.load());

$effect(() => {
  // Start on the profile used last.
  grid?.querySelector<HTMLElement>(`[data-id="${profiles.current}"]`)?.focus();
});
</script>

<svelte:window onkeydowncapture={onkey} />

<div class="picker" data-tauri-drag-region role="dialog" aria-modal="true" aria-label="Choose a profile" transition:fade={{ duration: motion(180) }}>
  {#if dismissible}
    <button type="button" class="btn-ghost back" title="Back (Esc)" onclick={close}><ArrowLeft size={18} />Back</button>
  {/if}

  <Glow />
  <div class="inner">
    <span class="text-accent" in:appear={{ y: 6 }}><HopshMark size={44} animated /></span>
    <div class="mt-5"><Title text="Choose a profile" /></div>
    <p class="mt-2 text-base text-muted" in:appear={{ y: 8, delay: 200, duration: 420 }}>
      Each profile keeps its own servers, keys and history.
    </p>

    <div class="tiles" bind:this={grid} role="listbox" aria-label="Profiles">
      {#each profiles.list as p, i (p.id)}
        <div in:appear={{ y: 10, delay: 260 + stagger(i, 90), duration: 420 }}>
          <ProfileTile
            profile={p}
            option
            key={i < 9 ? i + 1 : undefined}
            menuOpen={menuFor === p.id}
            onmenu={(o) => (menuFor = o ? p.id : null)}
            onpick={() => pick(p)}
            onedit={() => (editing = p)}
            ondelete={() => (deleting = p)}
          />
        </div>
      {/each}
      <div in:appear={{ y: 10, delay: 260 + stagger(profiles.list.length, 90), duration: 420 }}>
        <button type="button" class="add" data-tile onclick={() => (editing = "new")}>
          <span class="plus"><Plus size={26} /></span>
          Add profile
        </button>
      </div>
    </div>

    {#if confirming}
      <div class="mt-6 w-full max-w-[520px] text-left">
        <SwitchAsk profile={confirming} onconfirm={() => confirming && pick(confirming)} ondone={() => (confirming = null)} />
      </div>
    {/if}

    <label class="check mt-8 text-sm text-muted">
      <input
        type="checkbox"
        checked={profiles.askAtStart}
        onchange={(e) => profiles.setStart(e.currentTarget.checked, null)}
      />
      Ask every time Hopsh opens
    </label>
  </div>
</div>

{#if editing}
  <ProfileDialog profile={editing === "new" ? null : editing} onclose={() => (editing = null)} />
{/if}
{#if deleting}
  <ProfileDeleteDialog profile={deleting} onclose={() => (deleting = null)} />
{/if}

<style>
  .picker {
    position: absolute;
    inset: 0;
    z-index: 60;
    isolation: isolate;
    display: grid;
    place-items: center;
    overflow: auto;
    background: var(--bg);
  }
  /* In line with the window's buttons, on the other side. */
  .back {
    position: absolute;
    top: 19px;
    left: 16px;
  }
  .inner {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 48px 24px;
    text-align: center;
  }
  .tiles {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
    max-width: 930px;
    margin-top: 36px;
  }
  .add {
    display: flex;
    flex-direction: column;
    gap: 16px;
    align-items: center;
    width: 168px;
    height: 188px;
    padding-top: 28px;
    font-size: 14px;
    color: var(--text-muted);
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius-xl);
    transition:
      color var(--dur-fast) var(--ease-out),
      background var(--dur-fast) var(--ease-out);
  }
  .add:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .add:is(:hover, :focus-visible) .plus {
    color: var(--inverse-fg);
    background: var(--inverse);
  }
  .plus {
    display: grid;
    width: 56px;
    height: 56px;
    background: var(--surface-2);
    border-radius: 999px;
    transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
    place-items: center;
  }
</style>
