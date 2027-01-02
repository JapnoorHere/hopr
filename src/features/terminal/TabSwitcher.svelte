<script lang="ts">
/** Ctrl+Tab in the middle of the window: from this terminal to that one. Held, all of them with
 *  what the chosen one shows; after a short press only a word about the move. */
import { tick } from "svelte";
import EnvTag from "$features/hosts/EnvTag.svelte";
import { terminalColors } from "$lib/design/themes";
import { ArrowRight, House } from "$lib/icons";
import { appear, sink } from "$lib/motion";
import { isMac } from "$lib/platform";
import { shortcuts } from "$lib/shortcuts";
import { sessionSpec } from "./colors";
import { prefs } from "./prefs.svelte";
import SessionAvatar from "./SessionAvatar.svelte";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";
import { tabSwitch } from "./tabswitch.svelte";

/** Lines of the chosen terminal; those at the bottom count. */
const LINES = 40;
const LOOK_MS = 400;

const list = $derived(tabSwitch.shown ? tabSwitch.list : null);
const to = $derived(tabSwitch.to);
const said = $derived(tabSwitch.said);

let rows = $state<HTMLElement>();
let hi = $state<{ y: number; h: number } | null>(null);
$effect(() => {
  const i = tabSwitch.index;
  void list;
  void tick().then(() => {
    const row = rows?.querySelector<HTMLElement>(`[data-index="${i}"]`);
    hi = row ? { y: row.offsetTop, h: row.offsetHeight } : null;
    row?.scrollIntoView({ block: "nearest" });
  });
});

// What the chosen one shows, kept up to date: a build may be running there.
const target = $derived(to ? sessions.session(to.focused) : undefined);
let text = $state("");
$effect(() => {
  const s = list ? target : undefined;
  const look = () => (text = s?.snapshot(LINES) ?? "");
  look();
  if (!s) return;
  const timer = setInterval(look, LOOK_MS);
  return () => clearInterval(timer);
});
const colors = $derived(
  target ? terminalColors(sessionSpec(target.target), prefs.current.bgLift) : null,
);

/** Where it is, or why there is nothing to see there. */
function detail(tab: Tab): string {
  const s = sessions.session(tab.focused);
  if (!s) return "";
  if (s.state.kind !== "ready") return describeState(s.state).label;
  const panes = sessions.panesOf(tab).length;
  const label = sessions.nameOf(tab);
  const at = [s.running ?? s.cwd ?? s.address, s.label].find((w) => w && w !== label);
  return [at, panes > 1 ? `${panes} side by side` : ""].filter(Boolean).join(" · ");
}

/** The key to let go of, as it is on this keyboard. */
const held = $derived.by(() => {
  const next = shortcuts.get("tab.next");
  const keys = (next && shortcuts.keysOf(next)[0]) ?? "Ctrl+Tab";
  const first = keys.split("+")[0] ?? "Ctrl";
  if (!isMac) return first;
  return { Control: "⌃", Ctrl: "⌘", Alt: "⌥" }[first] ?? first;
});

// Before the terminal and everything else: while it is open, every key is for it.
function onkey(e: KeyboardEvent) {
  if (!tabSwitch.key(e)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
}
$effect(() => {
  const types = ["keydown", "keypress", "keyup"] as const;
  for (const t of types) window.addEventListener(t, onkey, true);
  return () => {
    for (const t of types) window.removeEventListener(t, onkey, true);
  };
});
</script>

<svelte:window onblur={() => tabSwitch.cancel()} onmousemove={(e) => tabSwitch.pointer(e)} />

{#snippet end(tab: Tab | null, words: string, size: number)}
  {@const s = tab ? sessions.session(tab.focused) : undefined}
  <span class="end">
    {#if s}<SessionAvatar session={s} {size} />{:else}<span class="home" style:width="{size}px" style:height="{size}px"><House size={Math.round(size * 0.6)} /></span>{/if}
    <span class="who">
      <span class="name">{tab ? sessions.nameOf(tab) : "Hopsh"}</span>
      {#if words}<span class="sub">{words}{#if s && s.environment !== "none"}<EnvTag env={s.environment} />{/if}</span>{/if}
    </span>
  </span>
{/snippet}

{#if list && to}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (Escape stays too) -->
  <div class="over" onmousedown={(e) => { e.preventDefault(); if (e.target === e.currentTarget) tabSwitch.cancel(); }}>
    <div class="box" in:appear={{ y: 6, scale: 0.985, duration: 150 }} out:sink={{ scale: 0.99, duration: 90 }}>
      <header>
        {@render end(tabSwitch.from, tabSwitch.from === to ? "Stay here" : "From", 36)}
        <span class="arrow" class:still={tabSwitch.from === to}><ArrowRight size={22} /></span>
        {#key to.key}<span class="going" in:appear={{ y: 0, x: 6, duration: 140 }}>{@render end(to, "To", 36)}</span>{/key}
      </header>
      <div class="body">
        <div class="rows" role="listbox" aria-label="Open terminals" bind:this={rows}>
          {#if hi}<span class="hi" style:transform="translateY({hi.y}px)" style:height="{hi.h}px" aria-hidden="true"></span>{/if}
          {#each list as tab, i (tab.key)}
            {@const s = sessions.session(tab.focused)}
            {@const where = detail(tab)}
            <div
              class="row"
              class:prod={s?.environment === "prod"}
              data-index={i}
              role="option"
              tabindex="-1"
              aria-selected={i === tabSwitch.index}
              onmousemove={() => (tabSwitch.index = i)}
              onclick={() => {
                tabSwitch.index = i;
                tabSwitch.go();
              }}
            >
              {#if s}<SessionAvatar session={s} />{/if}
              <span class="who">
                <span class="name">{sessions.nameOf(tab)}</span>
                {#if where}<span class="sub">{where}</span>{/if}
              </span>
              {#if tab === tabSwitch.from}<span class="here">You are here</span>{/if}
            </div>
          {/each}
        </div>
        <div class="look" style:color={colors?.foreground} style:background={colors?.background} style:font-family={prefs.current.fontFamily} aria-hidden="true">
          {#if text.trim()}<pre>{text}</pre>{:else}<p>{target && target.state.kind !== "ready" ? describeState(target.state).label : "Nothing on it yet"}</p>{/if}
        </div>
      </div>
      <footer>
        <span>Let go of <kbd>{held}</kbd> to go there</span>
        <span><kbd>Shift</kbd> goes back</span>
        <span class="push"><kbd>Esc</kbd> stays</span>
      </footer>
    </div>
  </div>
{:else if said && sessions.tabs.includes(said.to)}
  {#key said.id}
    <div class="over said">
      <div class="pill" in:appear={{ y: 4, scale: 0.98, duration: 140 }} out:sink={{ duration: 160 }}>
        {@render end(said.from && sessions.tabs.includes(said.from) ? said.from : null, "", 28)}
        <span class="arrow"><ArrowRight size={20} /></span>
        {@render end(said.to, "", 28)}
      </div>
    </div>
  {/key}
{/if}
<p class="sr-only" role="status">{list && to ? `To ${sessions.nameOf(to)}` : said ? sessions.nameOf(said.to) : ""}</p>

<style>
  .over {
    position: fixed;
    inset: 0;
    z-index: 65;
    display: grid;
    place-items: center;
    padding: 16px;
  }
  /* Only says what happened: the terminal under it is already yours. */
  .said {
    pointer-events: none;
  }
  .box,
  .pill {
    color: var(--text);
    background: var(--surface-3);
    box-shadow: var(--shadow-pop);
  }
  .box {
    display: flex;
    flex-direction: column;
    width: min(860px, 100%);
    max-height: min(560px, 100%);
    overflow: hidden;
    border-radius: 30px;
  }
  .pill {
    display: flex;
    gap: 16px;
    align-items: center;
    max-width: min(620px, 100%);
    padding: 14px 24px 14px 18px;
    border-radius: 999px;
  }
  header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: 18px;
    align-items: center;
    padding: 18px 24px 14px;
  }
  .end {
    display: flex;
    gap: 12px;
    align-items: center;
    min-width: 0;
  }
  .going {
    min-width: 0;
  }
  .who {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  header .name {
    font-size: 17px;
  }
  .sub {
    display: flex;
    gap: 8px;
    align-items: center;
    overflow: hidden;
    font-size: 14px;
    color: var(--text-muted);
    white-space: nowrap;
  }
  .row .sub {
    display: block;
    text-overflow: ellipsis;
  }
  .home {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    color: var(--text-muted);
    background: var(--surface-4);
    border-radius: 50%;
  }
  .arrow {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    color: var(--accent);
    transition: opacity var(--dur-fast) var(--ease-out);
  }
  .arrow.still {
    opacity: 0.3;
  }
  .body {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 320px) minmax(0, 1fr);
    gap: 6px;
    min-height: 0;
    padding: 0 14px 14px 10px;
  }
  .rows {
    position: relative;
    max-height: 380px;
    overflow-y: auto;
  }
  .row {
    position: relative;
    z-index: 1;
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 54px;
    padding: 6px 14px;
    cursor: default;
    border-radius: 14px;
  }
  /* As in the side menu: production is marked before anything is typed there. */
  .prod .name::after {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-left: 8px;
    vertical-align: 2px;
    content: "";
    background: var(--danger);
    border-radius: 2px;
  }
  .here {
    flex-shrink: 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .hi {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    pointer-events: none;
    background: var(--tonal);
    border-radius: 14px;
    transition: transform var(--dur-fast) var(--ease-out);
  }
  .row[aria-selected="true"],
  .row[aria-selected="true"] :is(.sub, .here) {
    color: var(--tonal-fg);
  }
  /* The last lines, from the bottom up, as the terminal has them. */
  .look {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    min-height: 240px;
    max-height: 380px;
    padding: 14px 16px;
    overflow: hidden;
    border-radius: 18px;
    box-shadow: inset 0 0 0 1px var(--row-line);
  }
  .look pre {
    flex-shrink: 0;
    font: inherit;
    font-size: 12px;
    line-height: 1.5;
  }
  .look p {
    margin: auto;
    font-family: var(--font-ui);
    font-size: 14px;
    opacity: 0.7;
  }
  footer {
    display: flex;
    gap: 22px;
    padding: 12px 24px 14px;
    font-size: 14px;
    color: var(--text-muted);
    white-space: nowrap;
    border-top: 1px solid var(--row-line);
  }
  footer kbd {
    font-family: inherit;
    font-weight: 400;
    color: var(--text);
  }
  .push {
    margin-left: auto;
  }
  /* A small window: the names are what matters. */
  @media (max-width: 720px) {
    .body {
      grid-template-columns: minmax(0, 1fr);
      padding-right: 10px;
    }
    .look {
      display: none;
    }
  }
</style>
