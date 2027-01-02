<script lang="ts">
/**
 * The open profile, at the bottom of the side menu: its picture and name,
 * and a menu to switch, add one, open the picker or manage them in Settings.
 */

import { shell } from "$features/shell/shell.state.svelte";
import { closing } from "$features/terminal/closing.svelte";
import { passwords } from "$features/vault/passwords.svelte";
import {
  AppWindow,
  CaretUpDown,
  Check,
  GearSix,
  LockSimple,
  Plus,
  Power,
  SquaresFour,
} from "$lib/icons";
import type { Profile } from "$lib/ipc";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import ProfileAvatar from "./ProfileAvatar.svelte";
import ProfileDialog from "./ProfileDialog.svelte";
import { profileName, profiles } from "./profiles.svelte";
import { parts, runs } from "./running";

let { folded = false }: { folded?: boolean } = $props();

let open = $state(false);
let creating = $state(false);

const active = $derived(profiles.active);

async function pick(p: Profile) {
  if (p.id === profiles.current) {
    open = false;
    return;
  }
  const r = await profiles.open(p.id);
  open = false;
  if (!r.ok) toast.error(r.error.message);
}

async function apart(p: Profile) {
  if (await profiles.openWindow(p.id)) close();
}

function close() {
  open = false;
}

$effect(() => (open ? profiles.watch() : undefined));
</script>

{#snippet what(p: Profile)}
  {@const r = profiles.openOf(p.id)}
  {@const n = r ? runs(r) : 0}
  <span class="what">
    <span class="truncate">{profileName(p)}</span>
    {#if profiles.switching === p.id}<span class="sub">Opening…</span>
    {:else if r && n > 0}<span class="sub" title={parts(r).join(", ")}><i></i>{n} running</span>{/if}
  </span>
{/snippet}

{#if active}
  <div>
    <Menu
      label="Profiles"
      align="start"
      width="300px"
      floating
      closeOnSelect={false}
      {open}
      onopenchange={(o) => {
        if (!o) return close();
        open = true;
        void passwords.load();
      }}
    >
      {#snippet trigger(props)}
        <button type="button" class="chip" class:folded aria-label="Profile: {profileName(active)}" title="Profile: {profileName(active)}" {...props}>
          <ProfileAvatar profile={active} size={28} />
          {#if !folded}<span class="min-w-0 flex-1 truncate text-left">{profileName(active)}</span><CaretUpDown size={20} class="text-muted" />{/if}
        </button>
      {/snippet}
      <p class="menu-head">Profiles</p>
      {#each profiles.list as p (p.id)}
        <div class="one">
          <button type="button" role="menuitem" class="menu-item min-w-0 flex-1" onclick={() => pick(p)}>
            <ProfileAvatar profile={p} size={26} />
            {@render what(p)}
            {#if p.id === profiles.current}<Check size={20} class="text-accent" />{/if}
            {#if passwords.one && passwords.asks(p)}<span class="text-muted" title="Asks for its password"><LockSimple size={18} /></span>{/if}
          </button>
          {#if p.id !== profiles.current}
            <button type="button" role="menuitem" class="apart" aria-label="Open {profileName(p)} in a new window" title="Open in a new window" onclick={() => apart(p)}><AppWindow size={20} /></button>
          {/if}
          {#if profiles.openOf(p.id) && profiles.list.length > 1}
            <button
              type="button"
              role="menuitem"
              class="apart"
              aria-label="Close profile {profileName(p)}"
              title="Close profile…"
              onclick={() => {
                close();
                void closing.profile(p.id);
              }}><Power size={20} /></button>
          {/if}
        </div>
      {/each}
      <hr class="menu-sep" />
      <button
        type="button"
        role="menuitem"
        class="menu-item"
        onclick={() => {
          close();
          creating = true;
        }}
      >
        <span class="ico"><Plus size={20} /></span> New profile…
      </button>
      <button
        type="button"
        role="menuitem"
        class="menu-item"
        onclick={() => {
          close();
          profiles.pick();
        }}
      >
        <span class="ico"><SquaresFour size={20} /></span> Show profile picker
      </button>
      <button
        type="button"
        role="menuitem"
        class="menu-item"
        onclick={() => {
          close();
          shell.openSettings("profiles");
        }}
      >
        <span class="ico"><GearSix size={20} /></span> Manage profiles…
      </button>
    </Menu>
  </div>
{/if}

{#if creating}
  <ProfileDialog onclose={() => (creating = false)} />
{/if}

<style>
  .chip {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 48px;
    padding: 0 12px 0 10px;
    margin-top: 4px;
    border-radius: var(--round);
  }
  .chip.folded {
    justify-content: center;
    width: 48px;
    padding: 0;
  }
  .chip:hover,
  .chip[aria-expanded="true"] {
    background: var(--surface-4);
  }
  .one {
    display: flex;
    gap: 2px;
  }
  .what {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }
  .sub {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 14px;
    color: var(--text-muted);
  }
  /* It is alive: the same mark as a live terminal. */
  .sub i {
    width: 7px;
    height: 7px;
    background: var(--live);
    border-radius: 50%;
  }
  .apart {
    display: grid;
    flex: none;
    place-items: center;
    width: 40px;
    color: var(--text-muted);
    border-radius: 12px;
  }
  .apart:hover,
  .apart:focus-visible {
    color: var(--text);
    background: var(--surface-4);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 26px;
    color: var(--text-muted);
  }
</style>
