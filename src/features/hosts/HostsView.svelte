<script lang="ts">
import {
  DotsThree,
  DownloadSimple,
  Export,
  ListBullets,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  SquaresFour,
  Star,
  TerminalWindow,
} from "phosphor-svelte";
import { flip } from "svelte/animate";
import { SvelteSet } from "svelte/reactivity";
import { layout } from "$features/shell/layout.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions, type Tab } from "$features/terminal/session.svelte";
import { workspaces } from "$features/workspace/workspaces.svelte";
import { saveText } from "$lib/download";
import HoprMark from "$lib/icons/HoprMark.svelte";
import { commands, type ExportFormat, type Host, inTauri, type ShellProfile } from "$lib/ipc";
import { blurFade, expand, flash, pop, stagger } from "$lib/motion";
import { motion } from "$lib/platform";
import { readText, scoped, writeText } from "$lib/storage";
import Count from "$lib/ui/Count.svelte";
import InlineRename from "$lib/ui/InlineRename.svelte";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import BulkBar from "./BulkBar.svelte";
import { hostAddress, reachTitle } from "./describe";
import { highlight, sectionHosts } from "./filter";
import HostActionsMenu from "./HostActionsMenu.svelte";
import { library, PING_INTERVAL_MS } from "./library.svelte";
import QuickConnect from "./QuickConnect.svelte";

let { tab }: { tab: Tab } = $props();
let shells = $state<ShellProfile[]>([]);
let shellMenu = $state(false);
let exportMenu = $state(false);
let rowMenu = $state<{ sectionId: string; hostId: string } | null>(null);
let list: HTMLDivElement | undefined = $state();
const selected = new SvelteSet<string>();

// List or grid, remembered on this device.
type HostView = "list" | "grid";
const VIEWS = [
  { id: "list", label: "List", icon: ListBullets },
  { id: "grid", label: "Grid", icon: SquaresFour },
] as const;
const VIEW_KEY = "hopr.hosts.view";
let view = $state<HostView>(readText(scoped(VIEW_KEY)) === "grid" ? "grid" : "list");
function setView(v: HostView) {
  view = v;
  writeText(scoped(VIEW_KEY), v);
}

const sections = $derived(
  sectionHosts(library.hosts, library.groups, tab.query, layout.current.showRecentHosts),
);
const visibleIds = $derived([...new Set(sections.flatMap((s) => s.hosts.map((h) => h.id)))]);
const empty = $derived(library.loaded && library.hosts.length === 0);

$effect(() => {
  void library.refresh();
  if (inTauri) {
    void commands.shellsList().then((r) => {
      if (r.status === "ok") shells = r.data;
    });
  }
});

// Reachability of the visible rows: now, then every minute while this view is up (H9).
$effect(() => {
  const ids = visibleIds;
  void library.ping(ids);
  const timer = setInterval(() => void library.ping(ids), PING_INTERVAL_MS);
  return () => clearInterval(timer);
});

// Selected hosts that were deleted drop out of the selection.
$effect(() => {
  for (const id of selected) if (!library.host(id)) selected.delete(id);
});

// The menu belongs to the rendered row. Selection and host operations still use the saved host.
function isMenuOpen(sectionId: string, hostId: string) {
  return rowMenu?.sectionId === sectionId && rowMenu.hostId === hostId;
}

function setRowMenu(sectionId: string, hostId: string, open: boolean) {
  if (open) rowMenu = { sectionId, hostId };
  else if (isMenuOpen(sectionId, hostId)) rowMenu = null;
}

$effect(() => {
  const active = rowMenu;
  if (
    active &&
    !sections.some(
      (section) =>
        section.id === active.sectionId && section.hosts.some((host) => host.id === active.hostId),
    )
  ) {
    rowMenu = null;
  }
});

function connect(h: Host, row: Element | null | undefined) {
  flash(row);
  library.connect(h);
}

function openShell(s: ShellProfile) {
  shellMenu = false;
  sessions.open({ kind: "local", shellId: s.id, label: s.name });
}

/** Arrow keys move between host rows; Enter connects (rows are buttons). */
function onListKey(e: KeyboardEvent) {
  if (e.key === "Escape" && selected.size) {
    selected.clear();
    e.stopPropagation();
    return;
  }
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  const rows = [...(list?.querySelectorAll<HTMLElement>("[data-host-row]") ?? [])];
  const i = rows.indexOf(document.activeElement as HTMLElement);
  const next = rows[e.key === "ArrowDown" ? i + 1 : Math.max(0, i - 1)];
  if (next) {
    e.preventDefault();
    next.focus();
  }
}

function onSearchKey(e: KeyboardEvent) {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    list?.querySelector<HTMLElement>("[data-host-row]")?.focus();
  } else if (e.key === "Enter") {
    const first = sections[0]?.hosts[0];
    if (first) connect(first, list?.querySelector("[data-host-id]"));
  }
}

function toggleSelect(id: string) {
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
}

function onRowClick(e: MouseEvent, h: Host) {
  // Ctrl/Cmd+click (or any click while selecting) selects instead of connecting.
  if (e.ctrlKey || e.metaKey || selected.size) {
    toggleSelect(h.id);
    return;
  }
  connect(h, (e.currentTarget as HTMLElement).closest("[data-host-id]"));
}

async function exportHosts(format: ExportFormat, ids: string[]) {
  exportMenu = false;
  const res = await library.exportHosts(format, ids);
  if (!res.ok) {
    library.flash(res.error.message, "error");
    return;
  }
  if (format === "ssh_config") saveText("hopr_ssh_config", res.data);
  else saveText("hopr-hosts.csv", res.data, "text/csv");
  library.flash(`Exported ${ids.length || library.hosts.length} hosts`);
}

const ENV_LABEL = { none: "", dev: "dev", staging: "staging", prod: "prod" } as const;
</script>

<div class="relative flex min-h-0 w-full flex-1 flex-col">
  <header class="flex flex-wrap items-center gap-2 border-b border-border px-6 py-3">
    <div class="relative min-w-48 flex-1">
      <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint">
        <MagnifyingGlass size={14} />
      </span>
      <!-- svelte-ignore a11y_autofocus -->
      <input
        class="input search"
        placeholder="Search hosts, tags, users (tag:db, env:prod)"
        bind:value={tab.query}
        onkeydown={onSearchKey}
        spellcheck="false"
        aria-label="Search hosts"
        autofocus={!empty}
      />
    </div>
    <button type="button" class="btn-ghost" onclick={() => (library.editing = "new")}>
      <Plus size={14} /> New host
    </button>
    <button type="button" class="btn-ghost" onclick={() => shell.toggle("import")}>
      <DownloadSimple size={14} /> Import
    </button>
    <Menu label="Export" width="240px" open={exportMenu} onopenchange={(o) => (exportMenu = o)}>
      {#snippet trigger(props)}
        <button type="button" class="btn-ghost" disabled={empty} {...props}>
          <Export size={14} /> Export
        </button>
      {/snippet}
      <button type="button" role="menuitem" class="menu-item" onclick={() => exportHosts("ssh_config", [])}>
        All hosts as SSH config
      </button>
      <button type="button" role="menuitem" class="menu-item" onclick={() => exportHosts("csv", [])}>
        All hosts as CSV
      </button>
      <p class="menu-note">Passwords and keys are never exported.</p>
    </Menu>
    <Menu label="Local terminal" open={shellMenu} onopenchange={(o) => (shellMenu = o)}>
      {#snippet trigger(props)}
        <button type="button" class="btn-ghost" disabled={shells.length === 0} {...props}>
          <TerminalWindow size={14} /> Local terminal
        </button>
      {/snippet}
      {#each shells as s (s.id)}
        <button type="button" role="menuitem" class="menu-item" onclick={() => openShell(s)}>{s.name}</button>
      {/each}
    </Menu>
  </header>

  <QuickConnect {tab} />
  {#if workspaces.offer}
    <div class="offer" role="status" aria-label="Restore last session">
      <span class="flex-1 text-sm text-fg">
        Pick up where you left off: {workspaces.offer.tabs.length} tab{workspaces.offer.tabs.length === 1
          ? ""
          : "s"} from your last session.
      </span>
      <button type="button" class="btn-ghost" onclick={() => workspaces.dismissOffer()}>Dismiss</button>
      <button type="button" class="btn-primary" onclick={() => workspaces.restoreLast()}>
        Restore <Kbd keys="Ctrl+Shift+R" />
      </button>
    </div>
  {/if}

  {#if !library.loaded}
    <!-- Placeholder rows while the library loads, so nothing jumps. -->
    <div class="flex flex-col gap-2 px-6 py-4" aria-hidden="true">
      {#each [0, 1, 2, 3, 4] as n (n)}
        <div class="flex items-center gap-3 px-2 py-2" style:opacity={1 - n * 0.16}>
          <span class="skeleton h-2 w-2 rounded-full"></span>
          <span class="flex flex-1 flex-col gap-1.5">
            <span class="skeleton h-3" style:width="{38 - n * 4}%"></span>
            <span class="skeleton h-2.5" style:width="{26 + n * 3}%"></span>
          </span>
          <span class="skeleton h-4 w-10"></span>
        </div>
      {/each}
    </div>
  {:else if empty}
    <div class="m-auto flex max-w-sm flex-col items-center gap-4 px-6 text-center" in:blurFade={{ y: 10 }}>
      <span class="text-faint"><HoprMark size={40} animated /></span>
      <p class="text-lg text-fg">No saved hosts yet</p>
      <p class="text-sm text-muted">
        Add a host, import the ones in your <span class="font-mono">~/.ssh/config</span>, or quick
        connect above.
      </p>
      <div class="flex gap-2">
        <button type="button" class="btn-primary" onclick={() => (library.editing = "new")}>Add host</button>
        <button type="button" class="btn-ghost" onclick={() => shell.toggle("import")}>Import</button>
      </div>
    </div>
  {:else}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="hosts min-h-0 flex-1 overflow-y-auto px-6 py-4"
      class:grid-view={view === "grid"}
      class:selecting={selected.size > 0}
      bind:this={list}
      onkeydown={onListKey}
    >
      <div class="viewbar">
        <span class="text-xs text-faint">{library.hosts.length} host{library.hosts.length === 1 ? "" : "s"}</span>
        <Segmented label="Layout" compact options={VIEWS} value={view} onchange={setView} />
      </div>
      {#each sections as section (section.id)}
        <section class="mb-5">
          <h3 class="label-caps mb-2 flex items-center px-1 text-faint">
            {#if library.groups.some((g) => g.id === section.id)}
              <InlineRename
                value={section.title}
                label="group {section.title}"
                onsave={(name) => library.renameGroup(section.id, name)}
              />
            {:else}{section.title}{/if}
            <span class="count">{section.hosts.length}</span>
          </h3>
          <div class="items">
          {#each section.hosts as h, i (h.id)}
            <div
              class="row"
              class:prod={h.environment === "prod"}
              class:picked={selected.has(h.id)}
              data-host-id={h.id}
              in:blurFade={{ delay: stagger(i), y: 6, blur: 2, duration: 220 }}
              out:expand={{ duration: 180 }}
              animate:flip={{ duration: motion(220) }}
            >
              <input
                type="checkbox"
                class="pick"
                checked={selected.has(h.id)}
                onchange={() => toggleSelect(h.id)}
                aria-label="Select {h.label}"
              />
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-3 py-2 pl-2 text-left"
                data-host-row
                onclick={(e) => onRowClick(e, h)}
                title={selected.size ? `Select ${h.label}` : `Connect to ${h.label}`}
              >
                <span
                  class="dot"
                  class:ring-once={library.reach[h.id]?.status === "reachable"}
                  data-reach={library.reach[h.id]?.status ?? "unknown"}
                  title={reachTitle(h, library.reach[h.id])}
                  aria-label={reachTitle(h, library.reach[h.id])}
                  role="img"
                ></span>
                <span class="who min-w-0 flex-1">
                  <span class="block truncate text-sm text-fg">
                    {#each highlight(h.label, tab.query) as part, pi (pi)}{#if part.hit}<mark class="hit">{part.text}</mark>{:else}{part.text}{/if}{/each}
                  </span>
                  <span class="tabular block truncate text-xs text-faint">
                    {hostAddress(h, h.jumpHostId ? library.host(h.jumpHostId)?.label : undefined)}
                  </span>
                </span>
                {#if library.reach[h.id]?.status === "reachable"}
                  <span class="shrink-0 text-xs text-faint" in:blurFade={{ y: 0, blur: 2, duration: 200 }}>
                    <Count value={library.reach[h.id]?.ms ?? 0} format={(v) => `${Math.round(v)} ms`} />
                  </span>
                {/if}
                {#if h.environment !== "none"}
                  <span class="env" data-env={h.environment}>{ENV_LABEL[h.environment]}</span>
                {/if}
                {#each h.tags.slice(0, 3) as tag (tag)}
                  <span class="tag">{tag}</span>
                {/each}
              </button>
              <div class="actions">
              <button
                type="button"
                class="icon"
                class:on={h.favorite}
                aria-label={h.favorite ? `Unpin ${h.label}` : `Pin ${h.label}`}
                aria-pressed={h.favorite}
                onclick={() => library.toggleFavorite(h)}
              >
                {#key h.favorite}
                  <span class="grid" in:pop={{ duration: h.favorite ? 460 : 200 }}>
                    <Star size={14} weight={h.favorite ? "fill" : "regular"} />
                  </span>
                {/key}
              </button>
              <button type="button" class="icon" aria-label="Edit {h.label}" onclick={() => (library.editing = h.id)}>
                <PencilSimple size={14} />
              </button>
              <HostActionsMenu
                host={h}
                open={isMenuOpen(section.id, h.id)}
                onopenchange={(open) => setRowMenu(section.id, h.id, open)}
                onconnect={(e) => connect(h, (e.currentTarget as HTMLElement).closest("[data-host-id]"))}
              >
                {#snippet trigger(props)}
                  <button
                    type="button"
                    class="icon"
                    class:on={isMenuOpen(section.id, h.id)}
                    aria-label="More actions for {h.label}"
                    {...props}
                  >
                    <DotsThree size={16} weight="bold" />
                  </button>
                {/snippet}
              </HostActionsMenu>
              </div>
            </div>
          {/each}
          </div>
        </section>
      {:else}
        <p class="px-2 py-6 text-center text-sm text-muted">No hosts match “{tab.query}”.</p>
      {/each}
      <p class="px-2 text-xs text-faint">
        <Kbd keys="Ctrl+Shift+P" /> palette · <Kbd keys="Ctrl+Shift+L" /> lock · ↑↓ then Enter to connect · Ctrl+click to select
      </p>
    </div>
  {/if}

  {#if selected.size}
    <BulkBar {selected} onexport={(ids) => exportHosts("ssh_config", ids)} />
  {/if}

</div>

<style>
  .search {
    padding-left: 32px;
  }
  .viewbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
    padding: 0 4px;
  }
  .count {
    margin-left: 4px;
    color: var(--text-faint);
    opacity: 0.7;
  }
  .row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 2px 8px;
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out),
      transform var(--dur) var(--ease-out);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  /* List: each section is one card; hosts are separated by hairlines. */
  .hosts:not(.grid-view) .items {
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .hosts:not(.grid-view) .row + .row {
    border-top: 1px solid var(--border);
  }
  .hosts:not(.grid-view) .row:first-child {
    border-top-left-radius: var(--radius);
    border-top-right-radius: var(--radius);
  }
  .hosts:not(.grid-view) .row:last-child {
    border-bottom-left-radius: var(--radius);
    border-bottom-right-radius: var(--radius);
  }
  .row:hover,
  .row:focus-within {
    background: var(--surface-2);
  }
  /* Grid: every host is a card, details wrap under the name, actions sit in the corner. */
  .grid-view .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 10px;
  }
  .grid-view .row {
    display: block;
    min-height: 92px;
    padding: 12px 14px;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .grid-view .row:hover,
  .grid-view .row:focus-within {
    background: var(--surface-2);
    border-color: var(--border-strong);
    transform: translateY(-1px);
  }
  .grid-view .row :global([data-host-row]) {
    flex-wrap: wrap;
    align-content: flex-start;
    width: 100%;
    min-height: 66px;
    padding: 0;
    gap: 6px 8px;
  }
  .grid-view .who {
    flex-basis: calc(100% - 20px);
  }
  /* Only the name line leaves room for the corner buttons. */
  .grid-view .who > :first-child {
    padding-right: 84px;
  }
  .grid-view .actions {
    position: absolute;
    top: 8px;
    right: 8px;
  }
  .grid-view .pick {
    position: absolute;
    right: 12px;
    bottom: 12px;
  }
  .row.picked {
    background: color-mix(in oklab, var(--accent) 12%, transparent);
  }
  .row.prod {
    box-shadow: inset 2px 0 0 var(--danger);
  }
  .grid-view .row.prod {
    box-shadow: inset 3px 0 0 var(--danger);
  }
  .pick {
    flex-shrink: 0;
    opacity: 0;
    accent-color: var(--accent);
  }
  .row:hover .pick,
  .row:focus-within .pick,
  .selecting .pick {
    opacity: 1;
  }
  /* Letters that match the search light up, fading in as you type. */
  .hit {
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-radius: 2px;
    animation: hit-in var(--dur) var(--ease-out);
  }
  @keyframes hit-in {
    from {
      background: transparent;
    }
  }
  .dot {
    width: 7px;
    height: 7px;
    flex-shrink: 0;
    border-radius: 999px;
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--text-faint);
    color: var(--success);
    transition:
      background var(--dur-slow) var(--ease-out),
      box-shadow var(--dur-slow) var(--ease-out);
  }
  .dot[data-reach="reachable"] {
    background: var(--success);
    box-shadow: none;
  }
  .dot[data-reach="unreachable"] {
    background: var(--danger);
    box-shadow: none;
  }
  .dot[data-reach="skipped"] {
    background: var(--text-faint);
    box-shadow: none;
  }
  .env,
  .tag {
    flex-shrink: 0;
    padding: 1px 6px;
    font-size: 11px;
    color: var(--text-muted);
    background: var(--surface-3);
    border-radius: 4px;
  }
  .env[data-env="prod"] {
    color: var(--danger);
    background: color-mix(in oklab, var(--danger) 14%, transparent);
  }
  .env[data-env="staging"] {
    color: var(--warning);
    background: color-mix(in oklab, var(--warning) 14%, transparent);
  }
  .icon {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    color: var(--text-faint);
    border-radius: 4px;
    opacity: 0;
  }
  .row:hover .icon,
  .row:focus-within .icon,
  .icon.on {
    opacity: 1;
  }
  .icon.on {
    color: var(--accent);
  }
  .icon:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .offer {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 12px 24px 0;
    padding: 6px 6px 6px 14px;
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-left: 2px solid var(--accent);
    border-radius: var(--radius);
  }
</style>
