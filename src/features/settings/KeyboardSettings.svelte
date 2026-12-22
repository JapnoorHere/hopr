<script lang="ts">
/** Every shortcut by task. Search by name or by pressing the keys; clashes name both sides. */

import { Keyboard, MagnifyingGlass, X } from "phosphor-svelte";
import { takeFocus } from "$lib/focus";
import { type Command, chordOf, matches, shortcuts } from "$lib/shortcuts";
import Kbd from "$lib/ui/Kbd.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";

/** The registry isn't reactive: read again after each change. */
let version = $state(0);
let recording = $state<string | null>(null);
let query = $state("");
/** Looking for what these keys do. */
let pressed = $state<{ text: string; event: KeyboardEvent } | null>(null);
let listening = $state(false);

const rows = $derived.by(() => {
  void version;
  const words = query.trim().toLowerCase().split(/\s+/);
  return shortcuts
    .every()
    .map((c) => ({ c, keys: shortcuts.keysOf(c), custom: shortcuts.isCustom(c.id) }))
    .filter(({ c, keys }) =>
      pressed
        ? keys.some((k) => pressed && matches(pressed.event, k))
        : words.every((w) => `${c.group} ${c.title}`.toLowerCase().includes(w)),
    );
});
const groups = $derived.by(() => {
  const by = new Map<string, typeof rows>();
  for (const r of rows) by.set(r.c.group, [...(by.get(r.c.group) ?? []), r]);
  return [...by];
});
/** Command id to the other commands on the same keys. Keys Hopr itself shares are meant to be. */
const clashes = $derived.by(() => {
  void version;
  const out = new Map<string, Command[]>();
  for (const [, ids] of shortcuts.conflicts()) {
    if (!ids.some((id) => shortcuts.isCustom(id))) continue;
    for (const id of ids)
      out.set(
        id,
        ids.filter((o) => o !== id).flatMap((o) => shortcuts.get(o) ?? []),
      );
  }
  return out;
});
const changed = $derived.by(() => {
  void version;
  return Object.keys(shortcuts.overrides()).length;
});

function set(id: string, keys: string[] | null) {
  shortcuts.setKeys(id, keys);
  version++;
}

function record(e: KeyboardEvent, id: string) {
  e.preventDefault();
  e.stopPropagation();
  if (e.key === "Escape") {
    recording = null;
    return;
  }
  const chord = e.key === "Backspace" ? "" : chordOf(e);
  if (chord === null) return; // only a modifier so far
  set(id, chord ? [chord] : []);
  recording = null;
}

function listen(e: KeyboardEvent) {
  e.preventDefault();
  e.stopPropagation();
  listening = false;
  const text = e.key === "Escape" ? null : chordOf(e);
  pressed = text ? { text, event: e } : null;
}

function resetAll() {
  const before = shortcuts.overrides();
  shortcuts.replaceOverrides({});
  version++;
  toast.success("All shortcuts are back to Hopr's own", {
    label: "Undo",
    run: () => {
      shortcuts.replaceOverrides(before);
      version++;
    },
  });
}
</script>

<div class="find">
  <label>
    <MagnifyingGlass size={14} />
    <input class="input" type="search" bind:value={query} disabled={!!pressed} placeholder="Search commands" aria-label="Filter commands" />
  </label>
  {#if listening}
    <button type="button" class="btn-secondary" {@attach takeFocus} data-shortcut-recorder onkeydown={listen} onblur={() => (listening = false)}>Press the keys…</button>
  {:else if pressed}
    <button type="button" class="btn-secondary" aria-label="Clear the keys" onclick={() => (pressed = null)}><Kbd keys={pressed.text} /> <X size={12} /></button>
  {:else}
    <button type="button" class="btn-secondary" onclick={() => ((listening = true), (query = ""))}><Keyboard size={15} /> Find by keys</button>
  {/if}
  {#if changed}<button type="button" class="btn-ghost" onclick={resetAll}>Reset all</button>{/if}
</div>

<div class="rows">
{#each groups as [name, list] (name)}
  <Group title={name}>
    {#each list as { c, keys, custom } (c.id)}
      {@const others = clashes.get(c.id)}
      <Row label={c.title}>
        {#if others?.length}
          <span class="clash" role="alert">Also “{others[0]?.title}”</span>
          <button type="button" class="btn-ghost" onclick={() => others.forEach((o) => set(o.id, []))}>Take it</button>
        {/if}
        {#if custom}<button type="button" class="btn-ghost" onclick={() => set(c.id, null)}>Reset</button>{/if}
        {#if recording === c.id}
          <button type="button" class="keys rec" data-shortcut-recorder {@attach takeFocus} onkeydown={(e) => record(e, c.id)} onblur={() => (recording = null)}>Press the keys…</button>
        {:else}
          <button type="button" class="keys" class:bad={others?.length} title="Change. Backspace removes, Esc keeps it." aria-label="Change shortcut for {c.title}" onclick={() => (recording = c.id)}>
            {#if keys[0]}<Kbd keys={keys[0]} />{:else}<span>None</span>{/if}
          </button>
        {/if}
      </Row>
    {/each}
  </Group>
{:else}
  <p class="none">{pressed ? "Nothing in Hopr uses these keys." : "No command matches."}</p>
{/each}
</div>

<style>
  /* Long lists read better with short rows. */
  .rows {
    --row: 40px;
    --row-pad: 5px;
  }
  .find {
    display: flex;
    gap: 8px;
    margin-bottom: 20px;
  }
  .find label {
    position: relative;
    flex: 1;
    color: var(--text-muted);
  }
  .find label :global(svg) {
    position: absolute;
    top: 50%;
    left: 10px;
    translate: 0 -50%;
  }
  .find input {
    padding-left: 30px;
  }
  .keys {
    min-width: 72px;
    min-height: 28px;
    padding: 2px 6px;
    font-size: 12.5px;
    color: var(--text-muted);
    text-align: right;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
  }
  .keys:hover {
    background: var(--surface-3);
  }
  .keys.bad {
    border-color: var(--danger);
  }
  .keys.rec {
    color: var(--accent);
    border-color: var(--accent);
  }
  .clash {
    font-size: 12.5px;
    color: var(--danger);
  }
  .none {
    padding: 40px 0;
    font-size: 13px;
    color: var(--text-muted);
    text-align: center;
  }
</style>
