<script lang="ts">
/** Home: search or connect, then the saved servers by group. */

import { tick } from "svelte";
import { flip } from "svelte/animate";
import { SvelteSet } from "svelte/reactivity";
import { layout } from "$features/shell/layout.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import type { Tab } from "$features/terminal/session.svelte";
import { workspaces } from "$features/workspace/workspaces.svelte";
import { saveText } from "$lib/download";
import { CaretRight, DotsThree, DownloadSimple, Export, FolderPlus, Plus, Trash } from "$lib/icons";
import type { ExportFormat, Host } from "$lib/ipc";
import { expand, sink } from "$lib/motion";
import { motion, shortcutText } from "$lib/platform";
import ContextMenu from "$lib/ui/ContextMenu.svelte";
import InlineRename from "$lib/ui/InlineRename.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Title from "$lib/ui/Title.svelte";
import BulkBar from "./BulkBar.svelte";
import ConfigHosts from "./ConfigHosts.svelte";
import { configMatches, configs } from "./configs.svelte";
import { matchesQuery, passes, sectionHosts, sortHosts } from "./filter";
import { greeting } from "./greeting";
import HomeActions from "./HomeActions.svelte";
import HostActions from "./HostActions.svelte";
import HostFilters from "./HostFilters.svelte";
import HostRow from "./HostRow.svelte";
import HostSearch from "./HostSearch.svelte";
import HostsEmpty from "./HostsEmpty.svelte";
import { hostdrag } from "./hostdrag.svelte";
import { hostlist } from "./hostlist.svelte";
import { library, PING_INTERVAL_MS } from "./library.svelte";

let { tab }: { tab: Tab } = $props();
let addMenu = $state(false);
/** The row whose ⋯ menu is open (a host can be listed twice: in Favourites and its group). */
let rowMenu = $state<string | null>(null);
let context = $state<{ host: Host; x: number; y: number } | null>(null);
let list = $state<HTMLElement>();
const selected = new SvelteSet<string>();
/** Where a Shift+click range starts. */
let anchor: string | null = null;

const hello = greeting(new Date().getHours());
const narrowed = $derived(!!tab.query.trim() || hostlist.filters.size > 0);
const visible = $derived(
  sortHosts(
    library.hosts.filter((h) => passes(h, hostlist.filters, library.reach)),
    hostlist.sort,
    library.reach,
  ),
);
const sections = $derived(
  sectionHosts(visible, library.groups, tab.query, layout.current.showRecentHosts, narrowed),
);
const outside = $derived(
  hostlist.filters.size ? [] : configs.list.filter((c) => configMatches(c, tab.query)),
);
const empty = $derived(library.loaded && !library.hosts.length && !library.groups.length);
/** Hosts in the order they are listed. */
const order = $derived([
  ...new Set(
    sections.filter((s) => !hostlist.folded.has(s.id)).flatMap((s) => s.hosts.map((h) => h.id)),
  ),
]);
// Everything the search matches is checked, also what a filter hides ("Online" needs it).
const checked = $derived(
  library.hosts
    .filter((h) => matchesQuery(h, tab.query))
    .map((h) => h.id)
    .join(),
);

$effect(() => void library.refresh());
$effect(() => void configs.refresh());

// The highlight on the open host is one shape that glides from row to row.
let glide = $state<{ y: number; h: number } | null>(null);
let block = $state<HTMLElement>();
function placeGlide() {
  const row = block?.querySelector<HTMLElement>(
    `[data-host-id="${hostlist.viewing ?? hostlist.current}"]`,
  );
  if (!block || !row) glide = null;
  else {
    const from = block.getBoundingClientRect().top;
    const box = row.getBoundingClientRect();
    glide = { y: box.top - from, h: box.height };
  }
}
$effect(() => {
  void [hostlist.viewing, hostlist.current, sections, hostlist.folded.size, hostlist.view];
  void tick().then(placeGlide);
});
$effect(() => {
  if (!block) return;
  const watch = new ResizeObserver(placeGlide);
  watch.observe(block);
  return () => watch.disconnect();
});

// Reachability: now, then every minute while this page is up (H9).
$effect(() => {
  const ids = checked.split(",").filter(Boolean);
  const first = setTimeout(() => void library.ping(ids), 150);
  const timer = setInterval(() => void library.ping(ids), PING_INTERVAL_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
});

// Hosts that were deleted drop out of the selection and the details panel.
$effect(() => {
  for (const id of selected) if (!library.host(id)) selected.delete(id);
  if (library.loaded && hostlist.viewing && !library.host(hostlist.viewing))
    hostlist.viewing = null;
});

const isGroup = (id: string) => library.groups.some((g) => g.id === id);
const dropZone = (id: string) => (isGroup(id) ? id : id === "ungrouped" ? "" : undefined);

function toggle(id: string) {
  if (!selected.delete(id)) selected.add(id);
  anchor = id;
}

function press(e: MouseEvent, h: Host) {
  if (e.shiftKey && order.length) {
    const from = order.indexOf(anchor ?? order[0] ?? h.id);
    const to = order.indexOf(h.id);
    for (const id of order.slice(Math.min(from, to), Math.max(from, to) + 1)) selected.add(id);
  } else if (e.ctrlKey || e.metaKey || selected.size) toggle(h.id);
  else if (e.detail > 1) {
    // The second click may land on another row if the page moved; the first one counts.
    const first = library.host(anchor ?? h.id) ?? h;
    hostlist.cancelOpen();
    if (e.detail === 2) library.connect(first);
  } else if (layout.current.connectOnClick) library.connect(h);
  else {
    anchor = h.id;
    hostlist.select(h.id, e.detail === 1);
  }
}

function openContext(e: MouseEvent) {
  const id = (e.target as Element).closest<HTMLElement>("[data-host-id]")?.dataset.hostId;
  const host = id ? library.host(id) : undefined;
  if (!host) return;
  e.preventDefault();
  context = { host, x: e.clientX, y: e.clientY };
}

const rows = () => [...(list?.querySelectorAll<HTMLElement>("[data-host-row]") ?? [])];

/** Arrow keys move between hosts and the details follow; Enter connects. */
function onkeydown(e: KeyboardEvent) {
  const row = (e.target as Element).closest<HTMLElement>("[data-host-row]");
  const h = library.host(row?.closest<HTMLElement>("[data-host-id]")?.dataset.hostId ?? "");
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === "Escape" && (selected.size || hostlist.viewing)) {
    if (selected.size) selected.clear();
    else hostlist.viewing = null;
  } else if (!row || !h) return;
  else if (e.key === "Enter" && !mod) library.connect(h);
  else if (e.key === " " && mod) toggle(h.id);
  else if (e.key === "F2") library.editing = h.id;
  else if (e.key === "Delete") void library.remove(selected.size ? [...selected] : [h.id]);
  else if (e.key.toLowerCase() === "a" && mod) for (const id of order) selected.add(id);
  else if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].includes(e.key)) {
    const all = rows();
    const i = all.indexOf(row);
    const top = row.getBoundingClientRect().top;
    const columns =
      hostlist.view === "grid"
        ? all.filter((r) => r.getBoundingClientRect().top === top).length
        : 1;
    const step =
      { ArrowDown: columns, ArrowUp: -columns, ArrowRight: 1, ArrowLeft: -1 }[e.key] ?? 0;
    if (
      columns === 1 &&
      hostlist.view === "list" &&
      Math.abs(step) === 1 &&
      /Left|Right/.test(e.key)
    )
      return;
    const next = all[i + step];
    if (!next && step < 0)
      document.querySelector<HTMLElement>('[aria-label="Search or connect"]')?.focus();
    next?.focus();
    const id = next?.closest<HTMLElement>("[data-host-id]")?.dataset.hostId;
    if (id && e.shiftKey) selected.add(h.id).add(id);
    else if (id && hostlist.viewing) hostlist.select(id, false);
  } else return;
  e.preventDefault();
  e.stopPropagation();
}

function connectFirst() {
  const h = sections[0]?.hosts[0];
  if (h) library.connect(h);
  else if (outside[0]) configs.connect(outside[0]);
}

async function newGroup() {
  const id = await library.newGroup();
  if (!id) return;
  hostlist.naming = id;
  await tick();
  list?.querySelector(`[data-group-drop="${id}"]`)?.scrollIntoView({ block: "nearest" });
}

async function exportHosts(format: ExportFormat, ids: string[]) {
  const res = await library.exportHosts(format, ids);
  if (!res.ok) return library.flash(res.error.message, "error");
  if (format === "ssh_config") saveText("hopsh_ssh_config", res.data);
  else saveText("hopsh-hosts.csv", res.data, "text/csv");
  const n = ids.length || library.hosts.length;
  library.flash(`Exported ${n} server${n === 1 ? "" : "s"}`);
}
</script>

<!-- The file may have been edited in the meantime. -->
<svelte:window onfocus={() => void configs.refresh()} />

<div class="page">
  <div class="grab" data-tauri-drag-region></div>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="scroll" bind:this={list} {onkeydown} oncontextmenu={openContext}>
    <div class="frame">
      <Title text={hello} />

      <HostSearch
        {tab}
        autofocus={!library.loaded || !empty}
        onfirst={connectFirst}
        ondown={() => rows()[0]?.focus()}
      />

      {#if !tab.query}<HomeActions />{/if}

      {#if workspaces.offer && !tab.query}
        <div class="restore" role="status" aria-label="Restore last session" out:expand={{ duration: 160 }}>
          <span class="flex-1">
            You had {workspaces.offer.tabs.length} terminal{workspaces.offer.tabs.length === 1 ? "" : "s"} open last time.
          </span>
          <button type="button" class="btn-ghost btn-sm" onclick={() => workspaces.dismissOffer()}>Not now</button>
          <button type="button" class="btn-secondary btn-sm" title={shortcutText("Ctrl+Shift+R")} onclick={() => workspaces.restoreLast()}>Open {workspaces.offer.tabs.length === 1 ? "it" : "them"} again</button>
        </div>
      {/if}

      {#if library.hosts.length || library.groups.length}
        <header>
          <h2>Servers</h2>
          <span class="count">{library.hosts.length}</span>
          <span class="flex-1"></span>
          <button type="button" class="btn-secondary" onclick={() => library.newHost()}><Plus size={18} />New server</button>
          <Menu label="Import, export and groups" width="280px" open={addMenu} onopenchange={(o) => (addMenu = o)} floating>
            {#snippet trigger(props)}
              <button type="button" class="round" aria-label="Import, export and groups" title="Import, export and groups" {...props}><DotsThree size={20} /></button>
            {/snippet}
            <button type="button" role="menuitem" class="menu-item" onclick={() => shell.toggle("import")}><DownloadSimple size={18} />Import…</button>
            <button type="button" role="menuitem" class="menu-item" onclick={newGroup}><FolderPlus size={18} />New group</button>
            <hr class="menu-sep" />
            <button type="button" role="menuitem" class="menu-item" disabled={!library.hosts.length} onclick={() => exportHosts("ssh_config", [])}><Export size={18} />Export as SSH config</button>
            <button type="button" role="menuitem" class="menu-item" disabled={!library.hosts.length} onclick={() => exportHosts("csv", [])}><Export size={18} />Export as CSV</button>
            <p class="menu-note">Passwords and keys are never exported.</p>
          </Menu>
        </header>
        <HostFilters />
      {/if}

      {#if !library.loaded && library.failed}
        <HostsEmpty {tab} kind="failed" />
      {:else if !library.loaded}
        <!-- Placeholder rows while the library loads, so nothing jumps. -->
        <div class="mt-5" aria-hidden="true">
          {#each [0, 1, 2, 3, 4] as n (n)}
            <div class="ghost" style:opacity={1 - n * 0.16}>
              <span class="skeleton h-3" style:width="{22 - n * 2}%"></span>
              <span class="skeleton h-3" style:width="{26 + n}%"></span>
            </div>
          {/each}
        </div>
      {:else if empty}
        <HostsEmpty {tab} kind="none" />
      {:else if !sections.length && !outside.length}
        <HostsEmpty {tab} kind="nomatch" />
      {:else}
        <div class="hosts" bind:this={block} class:grid-view={hostlist.view === "grid"} class:selecting={selected.size > 0}>
          {#if glide && hostlist.view === "list" && !selected.size}
            <span class="glide" style:translate="0 {glide.y}px" style:height="{glide.h}px" aria-hidden="true"></span>
          {/if}
          {#each sections as section (section.id)}
            {@const folded = hostlist.folded.has(section.id) && !narrowed}
            <section
              data-group-drop={dropZone(section.id)}
              class:target={hostdrag.active && hostdrag.over !== null && hostdrag.over === dropZone(section.id)}
              aria-label={section.title}
            >
              <div class="head" class:lone={sections.length === 1 && section.id === "ungrouped"}>
                <button
                  type="button"
                  class="fold"
                  aria-expanded={!folded}
                  aria-label="{folded ? 'Show' : 'Hide'} {section.title}"
                  onclick={() => hostlist.fold(section.id)}
                >
                  <span class="caret" class:down={!folded}><CaretRight size={16} /></span>
                </button>
                <h3>
                  {#if isGroup(section.id)}
                    <InlineRename
                      value={section.title}
                      label="group {section.title}"
                      begin={hostlist.naming === section.id}
                      ondone={() => (hostlist.naming = null)}
                      onsave={(name) => library.renameGroup(section.id, name)}
                    />
                  {:else}{section.title}{/if}
                </h3>
                <span class="count">{section.hosts.length}</span>
                {#if isGroup(section.id)}
                  <button type="button" class="del" aria-label="Delete the group {section.title}" title="Delete the group (its servers are kept)" onclick={() => library.deleteGroup(section.id)}>
                    <Trash size={17} />
                  </button>
                {/if}
              </div>
              {#if !folded}
                <div class="items" transition:expand={{ duration: 160 }}>
                  {#each section.hosts as h (h.id)}
                    {@const key = `${section.id}:${h.id}`}
                    <div animate:flip={{ duration: motion(180) }} class:lifted={hostdrag.ids.includes(h.id)}>
                      <HostRow
                        host={h}
                        query={tab.query}
                        picked={selected.has(h.id)}
                        open={(hostlist.viewing ?? hostlist.current) === h.id}
                        menuOpen={rowMenu === key}
                        onmenu={(o) => (rowMenu = o ? key : null)}
                        onpick={() => toggle(h.id)}
                        onpress={(e) => press(e, h)}
                        onconnect={() => library.connect(h)}
                        onpointerdown={(e) => hostdrag.watch(e, () => (selected.has(h.id) ? [...selected] : [h.id]))}
                      />
                    </div>
                  {:else}
                    <p class="hint">Drag servers here, or pick this group when you edit one.</p>
                  {/each}
                </div>
              {/if}
            </section>
          {/each}
        </div>
      {/if}
      {#if library.loaded && outside.length}<ConfigHosts hosts={outside} query={tab.query} />{/if}
    </div>
  </div>

  {#if selected.size}
    <BulkBar {selected} onexport={(ids) => exportHosts("ssh_config", ids)} />
  {/if}
</div>

{#if context}
  {@const { host, x, y } = context}
  <ContextMenu {x} {y} width={270} label="Actions for {host.label}" onclose={() => (context = null)}>
    <HostActions {host} />
  </ContextMenu>
{/if}
{#if hostdrag.active}
  <div class="drag" style:left="{hostdrag.x + 12}px" style:top="{hostdrag.y + 10}px" out:sink={{ duration: 100 }}>
    {hostdrag.ids.length === 1 ? library.host(hostdrag.ids[0] ?? "")?.label : `${hostdrag.ids.length} servers`}
  </div>
{/if}

<style>
  .page {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    container: hosts / inline-size;
  }
  /* The window moves by the empty top of the page. */
  .grab {
    position: absolute;
    inset: 0 0 auto;
    z-index: 2;
    height: 44px;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    /* Rows never slide under the window's buttons. */
    margin-top: 48px;
    overflow: hidden auto;
    scrollbar-gutter: stable;
  }
  .frame {
    width: min(924px, calc(100% - 68px));
    margin-inline: auto;
    padding: calc(clamp(8px, calc(13vh - 48px), 80px) + var(--wl, 0px) / 2) 2px 96px;
  }
  .frame :global(h1) {
    margin-bottom: 26px;
    font-size: 42px;
    font-weight: 400;
    line-height: 1.15;
    letter-spacing: -0.035em;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 40px 0 10px;
  }
  h2 {
    font-size: 20px;
  }
  h3 {
    min-width: 0;
    font-size: 15px;
  }
  .count {
    font-variant-numeric: tabular-nums;
    color: var(--text-muted);
  }
  .restore {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 9px 10px 9px 20px;
    margin-top: 16px;
    background: var(--surface-2);
    border-radius: 26px;
  }
  .glide {
    position: absolute;
    top: 0;
    right: -14px;
    left: -14px;
    background: var(--tonal);
    border-radius: var(--radius);
    opacity: 0.6;
    transition:
      translate var(--dur) var(--ease-out),
      height var(--dur-fast) var(--ease-out);
    pointer-events: none;
  }
  .hosts {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 18px;
    margin-top: 14px;
  }
  .hosts.grid-view .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
    gap: 12px;
  }
  .hosts:not(.grid-view) .items {
    margin-inline: -14px;
  }
  /* The line between two rows belongs to the lower one; each row sits in a box of its own here. */
  .hosts:not(.grid-view) .items > :global(:first-child .line::before),
  .hosts:not(.grid-view) .items > :global(:hover + * .line::before) {
    opacity: 0;
  }
  .hosts:not(.grid-view) .items > :global(:not(:first-child):not(:hover) .line::before) {
    opacity: 1;
  }
  .hosts:not(.grid-view) .items > :global(:hover + * .line::before) {
    opacity: 0;
  }
  section {
    border-radius: var(--radius);
  }
  .target {
    outline: 2px solid var(--text);
    outline-offset: 6px;
  }
  .lifted {
    opacity: 0.45;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 40px;
  }
  .head.lone {
    display: none;
  }
  .fold,
  .del {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    color: var(--text-muted);
    border-radius: 50%;
  }
  .fold {
    margin-left: -6px;
  }
  .fold:hover,
  .del:hover {
    color: var(--text);
    background: var(--surface-4);
  }
  .caret {
    transition: rotate var(--dur) var(--ease-out);
  }
  .caret.down {
    rotate: 90deg;
  }
  .del {
    opacity: 0;
  }
  .head:hover .del,
  .del:focus-visible {
    opacity: 1;
  }
  .hint {
    grid-column: 1 / -1;
    padding: 12px 14px 16px;
    color: var(--text-muted);
  }
  .ghost {
    display: flex;
    gap: 12%;
    align-items: center;
    height: 58px;
  }
  .drag {
    position: fixed;
    z-index: 90;
    padding: 8px 18px;
    font-weight: 400;
    color: var(--inverse-fg);
    pointer-events: none;
    background: var(--inverse);
    border-radius: 999px;
    box-shadow: var(--shadow-pop);
  }
  @container hosts (max-width: 640px) {
    .frame :global(h1) {
      margin-bottom: 18px;
      font-size: 32px;
    }
  }
  @media (max-width: 760px) {
    .frame {
      width: calc(100% - 44px);
    }
  }
  @media (max-height: 600px) {
    .frame {
      padding-top: calc(8px + var(--wl, 0px) / 2);
    }
    .frame :global(h1) {
      margin-bottom: 16px;
      font-size: 28px;
    }
    header {
      margin-top: 24px;
    }
  }
</style>
