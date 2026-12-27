<script lang="ts">
/** The quick terminal's side menu: Hopsh's own, with only what a terminal at hand needs. */
import OpenList from "$features/terminal/OpenList.svelte";
import { slidesWidth } from "$features/terminal/steady.svelte";
import { vault } from "$features/vault/vault.svelte";
import { t } from "$lib/i18n/i18n.svelte";
import { CaretDown, GearSix, House, LockSimple, Plus, SidebarSimple } from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import { commands, type ShellProfile } from "$lib/ipc";
import { shortcutText } from "$lib/platform";
import { readText, writeText } from "$lib/storage";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { layout } from "./layout.svelte";
import { shell } from "./shell.state.svelte";

interface Props {
  shells: ShellProfile[];
  /** The shell a new terminal gets. */
  preferred: ShellProfile | undefined;
  hotkey: string;
  /** Open one: this shell, or the preferred one. */
  onopen: (shell?: ShellProfile) => void;
}

let { shells, preferred, hotkey, onopen }: Props = $props();

const FOLDED_KEY = "hopsh.quick.folded";
/** Narrower than this, the terminal needs the room. */
const NARROW = 660;

let nav = $state<HTMLElement>();
let picking = $state(false);
let width = $state(globalThis.innerWidth);
let chosen = $state(readText(FOLDED_KEY) === "1");
const narrow = $derived(width < NARROW);
const folded = $derived(narrow || chosen);
const right = $derived(layout.current.railSide === "right");

function fold() {
  chosen = !chosen;
  writeText(FOLDED_KEY, chosen ? "1" : "0");
}
</script>

<svelte:window bind:innerWidth={width} />

<nav class="rail" class:folded class:right aria-label={t("rail.primary")} bind:this={nav} use:slidesWidth={"rail"}>
  <div class="top" data-tauri-drag-region>
    {#if !folded || narrow}<span class="logo" data-tauri-drag-region><HopshMark size={22} />{#if !folded}Hopsh{/if}</span>{/if}
    {#if !narrow}
      <button type="button" class="round" aria-label={folded ? t("rail.expand") : t("rail.collapse")} title={folded ? t("rail.expand") : t("rail.collapse")} aria-expanded={!folded} onclick={fold}><SidebarSimple size={20} mirrored={right} /></button>
    {/if}
  </div>
  <div class="new">
    <button type="button" class="item" aria-label="New terminal" title={preferred ? `New ${preferred.name} terminal` : "New terminal"} onclick={() => onopen()}><Plus size={20} /><span class="name">New terminal</span></button>
    {#if shells.length > 1 && !folded}
      <div class="which"><Menu open={picking} onopenchange={(o) => (picking = o)} label="Open a shell" align="start" width="220px" floating>
        {#snippet trigger(props)}
          <button type="button" class="round small" aria-label="Choose a shell" title="Choose a shell" {...props}><CaretDown size={16} /></button>
        {/snippet}
        {#each shells as s (s.id)}
          <button type="button" role="menuitem" class="menu-item" onclick={() => ((picking = false), onopen(s))}>
            <span class="flex-1 truncate">{s.name}</span>
            {#if s.id === preferred?.id}<span class="text-sm text-faint">default</span>{/if}
          </button>
        {/each}
      </Menu></div>
    {/if}
  </div>
  <div class="gap"></div>
  <OpenList area={nav} {folded} {right} />
  <div class="bottom">
    <button type="button" class="item" aria-label={vault.unlocked ? "Open Hopsh" : "Unlock Hopsh"} title={vault.unlocked ? "Your servers and everything else" : "Hopsh is locked; these shells keep running"} onclick={() => commands.mainShow()}>
      {#if vault.unlocked}<House size={20} />{:else}<LockSimple size={20} />{/if}<span class="name">{vault.unlocked ? "Open Hopsh" : "Unlock Hopsh"}</span>
    </button>
    <!-- Some settings need the vault: Settings is there while Hopsh is unlocked. -->
    {#if vault.unlocked}
      <button type="button" class="item" class:active={shell.drawer === "settings"} aria-label={t("rail.settings")} title={`${t("rail.settings")} (${shortcutText("Ctrl+,")})`} onclick={() => shell.toggle("settings")}><GearSix size={20} /><span class="name">{t("rail.settings")}</span></button>
    {/if}
    {#if !folded && hotkey}<p class="hint"><Kbd exact keys={hotkey} /> to hide</p>{/if}
  </div>
</nav>

<style>
  .rail {
    position: relative;
    z-index: 40;
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    width: 212px;
    padding: 0 10px 10px;
    color: var(--text);
    background: var(--surface-1);
    transition: width var(--dur-slow) var(--ease-out);
  }
  .folded {
    width: 68px;
  }
  .right {
    order: 99;
  }
  .top {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    height: calc(var(--head) + 8px);
    padding: 8px 0 0 12px;
  }
  /* The window's own buttons are up there. */
  .right .top {
    height: calc(var(--head) + 46px);
    padding-top: 46px;
  }
  /* A Mac's own buttons are at the top left: instead of the picture, or over it all when folded. */
  :global([data-system="mac"]) .rail .top {
    height: calc(var(--head) + 8px);
    padding: 8px 0 0 12px;
  }
  :global([data-system="mac"]) .rail:not(.right, .folded) .top {
    padding-left: 76px;
  }
  :global([data-system="mac"]) .rail:not(.right, .folded) .logo > :global(svg) {
    display: none;
  }
  :global([data-system="mac"]) .rail.folded:not(.right) .top {
    height: calc(var(--head) + 44px);
    padding: 52px 0 0;
  }
  .folded .top {
    justify-content: center;
    padding-inline: 0;
  }
  .round:not(:hover) {
    background: none;
  }
  .logo {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 9px;
    font-size: 19px;
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  .folded .logo {
    flex: none;
  }
  .logo :global(*) {
    pointer-events: none;
  }
  .new {
    position: relative;
    display: flex;
    flex-shrink: 0;
    align-items: center;
  }
  .which {
    position: absolute;
    inset: 4px 4px 4px auto;
    display: grid;
    place-items: center;
  }
  .small {
    width: 30px;
    height: 30px;
  }
  .item {
    display: flex;
    flex: 1;
    flex-shrink: 0;
    align-items: center;
    gap: 13px;
    min-width: 0;
    height: 38px;
    padding: 0 14px;
    text-align: left;
    white-space: nowrap;
    border-radius: var(--round);
    transition: background var(--dur-fast) var(--ease-out);
  }
  .item :global(svg) {
    flex-shrink: 0;
    transition: transform var(--dur) var(--ease-spring);
  }
  .item:hover {
    background: var(--surface-4);
  }
  .item:hover :global(svg) {
    transform: scale(1.1);
  }
  .item:active :global(svg) {
    transform: scale(0.92);
  }
  .item.active {
    font-weight: 400;
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .item:focus-visible {
    outline-offset: -2px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .folded .name {
    display: none;
  }
  .gap {
    flex-shrink: 0;
    height: 8px;
  }
  .bottom {
    display: flex;
    flex-shrink: 0;
    flex-direction: column;
    gap: 3px;
    padding-top: 8px;
  }
  .bottom .item {
    flex: none;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  /* A low window: the terminals come first. */
  @media (max-height: 400px) {
    .hint {
      display: none;
    }
    .item {
      height: 32px;
    }
  }
  :global(:root:not([data-motion="full"])) .rail {
    transition: none;
  }
</style>
