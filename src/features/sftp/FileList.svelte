<script lang="ts">
/**
 * A folder's files. Only the rows on screen are drawn, so a folder with 50,000 files scrolls
 * like one with ten. The keyboard stays on the list; `aria-activedescendant` names the row.
 */
import { CaretDown, CaretUp, FolderOpen, PencilSimple, WarningCircle } from "phosphor-svelte";
import type { Snippet } from "svelte";
import { fileDrop } from "$lib/filedrop.svelte";
import { appear } from "$lib/motion";
import { isWindows } from "$lib/platform";
import type { Mark } from "./compare";
import { type DropTarget, dropAt, filedrag } from "./filedrag.svelte";
import { files } from "./files.svelte";
import { access, fileTime, formatSize, modeString, octal, type SortKey } from "./format";
import { listKey } from "./listkeys";
import NameField from "./NameField.svelte";
import type { Pane } from "./pane.svelte";
import { type FileRow, fileIcon } from "./rows";
import { SelectBox } from "./selectbox.svelte";

interface Props {
  pane: Pane;
  /** Accessible name of the list. */
  label: string;
  onopen: (row: FileRow) => unknown;
  ondropfiles: (target: DropTarget, paths: string[]) => void;
  /** Right-click, on a row (selected by then) or on empty space. */
  oncontext: (x: number, y: number, row: FileRow | null) => void;
  /** Keys the page handles for this list (Delete, F2, Space…). True when used. */
  onkey?: (e: KeyboardEvent, row: FileRow | undefined) => boolean;
  /** Said when the folder is empty. */
  empty: string;
  /** Files from the system may be dropped here. */
  takesFiles?: boolean;
  onsystemdrop?: (paths: string[], dir: string) => void;
  /** How files differ from the other pane, by path. */
  marks?: ReadonlyMap<string, Mark> | null;
  /** Extra under an error, such as "Try again". */
  failed?: Snippet;
}

let {
  pane,
  label,
  onopen,
  ondropfiles,
  oncontext,
  onkey,
  empty,
  takesFiles = false,
  onsystemdrop,
  marks = null,
  failed,
}: Props = $props();

const ROW = 32;
const MARKS: Record<Mark, string> = {
  only: "Only here",
  newer: "Newer",
  older: "Older",
  differs: "Differs",
};
const uid = $props.id();
const remote = $derived(pane.side === "remote");
let area = $state<HTMLElement>();
let top = $state(0);
let height = $state(0);

const making = $derived(pane.naming && pane.naming.kind !== "rename" ? pane.naming.kind : null);
const rows = $derived(pane.shown);
const first = $derived(Math.max(0, Math.floor(top / ROW) - 6));
const visible = $derived(rows.slice(first, first + Math.ceil(height / ROW) + 12));
const cursorAt = $derived(rows.findIndex((r) => r.path === pane.cursor));
const chosen = $derived(new Set(pane.selected));

// A new folder starts at the top, unless you came out of one further down.
$effect(() => {
  void pane.cwd;
  area?.scrollTo({ top: 0 });
});
$effect(() => {
  if (cursorAt < 0 || !area) return;
  const y = cursorAt * ROW;
  if (y < area.scrollTop) area.scrollTop = y;
  else if (y + ROW > area.scrollTop + area.clientHeight)
    area.scrollTop = y + ROW - area.clientHeight;
});
$effect(() => {
  if (making) area?.scrollTo({ top: 0 });
});
// The name field takes the keyboard; the list gets it back when it closes.
let named = false;
$effect(() => {
  const naming = pane.naming !== null;
  if (named && !naming) area?.focus({ preventScroll: true });
  named = naming;
});

const sending = $derived(
  filedrag.active && filedrag.from === pane.side ? new Set(filedrag.paths) : null,
);
const target = $derived.by(() => {
  if (filedrag.over) return filedrag.over;
  return takesFiles && area && fileDrop.over === area ? dropAt(fileDrop.x, fileDrop.y) : null;
});
const here = $derived(target?.side === pane.side && target.dir === pane.cwd);

function onkeydown(e: KeyboardEvent) {
  const row = rows[cursorAt];
  const page = Math.max(1, Math.floor(height / ROW) - 1);
  if (!(!e.altKey && onkey?.(e, row)) && !listKey(e, pane, row, page, onopen)) return;
  e.preventDefault();
  e.stopPropagation();
}

const select = new SelectBox();

function press(e: PointerEvent, row: FileRow) {
  area?.focus({ preventScroll: true });
  filedrag.watch(
    e,
    pane.side,
    () => {
      if (!pane.selected.includes(row.path)) pane.click(row.path, { ctrl: false, shift: false });
      return [...pane.selected];
    },
    (t) => ondropfiles(t, [...filedrag.paths]),
    remote && isWindows ? (paths) => void files.dragOut(paths) : undefined,
  );
}

function context(e: MouseEvent, at: FileRow | null) {
  e.preventDefault();
  e.stopPropagation();
  // The menu key and Shift+F10 mean the row the keyboard is on.
  const byKey = e.button !== 2;
  const row = byKey ? (rows[cursorAt] ?? null) : at;
  const spot =
    byKey && row ? document.getElementById(`${uid}-${cursorAt}`)?.getBoundingClientRect() : null;
  if (row && !pane.selected.includes(row.path)) pane.click(row.path, { ctrl: false, shift: false });
  else if (!row) pane.clearSelection();
  oncontext(spot ? spot.left + 40 : e.clientX, spot ? spot.bottom : e.clientY, row);
}

const sorted = (key: SortKey) =>
  pane.sortKey === key ? (pane.sortAsc ? "ascending" : "descending") : "none";
</script>

{#snippet column(key: SortKey, text: string, cls: string)}
  <button type="button" class="col {cls}" aria-label="Sort by {text}{sorted(key) === 'none' ? '' : `, ${sorted(key)}`}" onclick={() => pane.sortBy(key)}>
    {text}{#if pane.sortKey === key}{#if pane.sortAsc}<CaretUp size={10} weight="bold" />{:else}<CaretDown size={10} weight="bold" />{/if}{/if}
  </button>
{/snippet}

<div class="files" class:remote>
  <div class="head">
    {@render column("name", "Name", "name")}
    {@render column("size", "Size", "size")}
    {@render column("modified", "Modified", "time")}
    {#if remote}{@render column("access", "Access", "access")}{/if}
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="area"
    class:here
    class:quiet={pane.loading && rows.length > 0}
    role="listbox"
    aria-label={label}
    aria-multiselectable="true"
    aria-busy={pane.loading}
    aria-activedescendant={cursorAt >= 0 ? `${uid}-${cursorAt}` : undefined}
    tabindex="0"
    data-drop={pane.cwd ? `${pane.side}:${pane.cwd}` : undefined}
    bind:this={area}
    bind:clientHeight={height}
    onscroll={(e) => (top = e.currentTarget.scrollTop)}
    {onkeydown}
    oncontextmenu={(e) => context(e, null)}
    onpointerdown={(e) => {
      if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.space !== undefined) area && select.start(e, area, pane, ROW);
    }}
    use:fileDrop.zone={() => ({
      accepts: () => takesFiles && !!pane.cwd,
      ondrop: (paths, x, y) => onsystemdrop?.(paths, dropAt(x, y)?.dir ?? pane.cwd),
    })}
  >
    {#if pane.error}
      <div class="message" role="alert">
        <WarningCircle size={22} weight="fill" class="text-danger" />
        <p class="text-fg">{pane.error}</p>
        <div class="flex gap-2">
          {#if pane.cwd}
            <button type="button" class="btn-ghost" onclick={() => (pane.dismiss(), area?.focus())}>Go back</button>
          {/if}
          {@render failed?.()}
        </div>
      </div>
    {:else if pane.loading && !pane.cwd}
      {#each [62, 40, 78, 54, 46] as w (w)}<div class="bone"><span class="skeleton" style:width="{w}%"></span></div>{/each}
    {:else}
      {#if making}
        <div class="row">
          <span class="name">
            {#if making === "folder"}<FolderOpen size={17} class="shrink-0 text-accent" />{:else}<PencilSimple size={17} class="shrink-0 text-muted" />{/if}
            <NameField value="" label={making === "folder" ? "Name of the new folder" : "Name of the new file"} onsave={(n) => files.saveName(n)} oncancel={() => (pane.naming = null)} />
          </span>
        </div>
      {/if}
      {#key pane.cwd}
        <div class="all" data-space style:height="{rows.length * ROW}px" in:appear={{ y: 0, duration: 120 }}>
          {#each visible as r, n (r.path)}
            {@const i = first + n}
            {@const Icon = fileIcon(r)}
            {@const edit = remote ? files.editOf(r.path) : undefined}
            {@const mark = marks?.get(r.path)}
            {@const renaming = pane.naming?.kind === "rename" && pane.naming.path === r.path}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div
              id="{uid}-{i}"
              class="row"
              class:chosen={chosen.has(r.path)}
              class:cursor={r.path === pane.cursor}
              class:same={marks && !mark}
              class:sending={sending?.has(r.path)}
              class:lit={r.kind === "dir" && target?.side === pane.side && target.dir === r.path}
              class:hidden-file={r.name.startsWith(".")}
              style:transform="translateY({i * ROW}px)"
              role="option"
              aria-selected={chosen.has(r.path)}
              aria-setsize={rows.length}
              aria-posinset={i + 1}
              tabindex="-1"
              data-path={r.path}
              data-name={r.name}
              data-drop={r.kind === "dir" ? `${pane.side}:${r.path}` : undefined}
              onpointerdown={(e) => press(e, r)}
              onclick={(e) => pane.click(r.path, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })}
              ondblclick={() => void onopen(r)}
              oncontextmenu={(e) => context(e, r)}
            >
              <span class="name">
                <Icon size={17} weight={r.kind === "dir" ? "fill" : "regular"} class="shrink-0 {r.kind === 'dir' ? 'text-accent' : 'text-muted'}" />
                {#if renaming}
                  <NameField value={r.name} label="New name for {r.name}" onsave={(name) => files.saveName(name)} oncancel={() => (pane.naming = null)} />
                {:else}
                  <span class="text" title={r.name}>{r.name}</span>
                  {#if mark}<span class="mark" data-mark={mark}>{MARKS[mark]}</span>{/if}
                  {#if edit}
                    <span class="editing" class:clash={edit.conflict}>
                      {#if edit.conflict}Changed<span class="wide"> on the server too</span>{:else}Editing{#if edit.saved}<span class="wide">{` · saved ${edit.saved}`}</span>{/if}{/if}
                    </span>
                  {/if}
                {/if}
              </span>
              <span class="size tabular">{r.kind === "dir" ? "" : formatSize(r.size)}</span>
              <span class="time tabular">{fileTime(r.modified)}</span>
              {#if remote && r.mode !== null}
                <span class="access" title="{modeString(r.mode)} ({octal(r.mode)}){r.owner ? `, owner ${r.owner}` : ''}{r.group ? `, group ${r.group}` : ''}">{r.kind === "link" ? "" : access(r.mode)}</span>
              {/if}
            </div>
          {/each}
        </div>
      {/key}
      {#if !rows.length && !making && !pane.loading && pane.cwd}
        <div class="message">
          <FolderOpen size={26} class="text-faint" />
          <p>{pane.filter ? `Nothing here matches “${pane.filter}”.` : pane.rows.length ? "Only hidden files here." : empty}</p>
          {#if !pane.filter && pane.rows.length}
            <button type="button" class="btn-ghost" onclick={() => pane.setHidden(true)}>Show hidden files</button>
          {/if}
        </div>
      {/if}
    {/if}
    {#if select.box}
      {@const box = select.box}
      <span class="box" style:left="{box.x}px" style:top="{box.y}px" style:width="{box.w}px" style:height="{box.h}px"></span>
    {/if}
  </div>
</div>

<style>
  .files {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    container: files / inline-size;
  }
  .head,
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 72px 128px;
    gap: 12px;
    align-items: center;
    padding: 0 12px;
  }
  .remote .head,
  .remote .row {
    grid-template-columns: minmax(0, 1fr) 72px 128px 136px;
  }
  .head {
    flex-shrink: 0;
    height: 30px;
    padding-right: 22px;
    border-bottom: 1px solid var(--border);
  }
  .col {
    display: flex;
    gap: 4px;
    align-items: center;
    height: 22px;
    font-size: 12px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
  }
  .col:hover {
    color: var(--text);
  }
  .size {
    justify-content: flex-end;
    text-align: right;
  }
  .area {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    outline: none;
    /* The columns stay under their headings with and without a scrollbar. */
    scrollbar-gutter: stable;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .area.here {
    background: color-mix(in oklab, var(--accent) 8%, transparent);
    box-shadow: inset 0 0 0 2px var(--accent);
  }
  .area.quiet {
    opacity: 0.7;
  }
  .all {
    position: relative;
  }
  .row {
    height: 32px;
    font-size: 12px;
    color: var(--text-muted);
    cursor: default;
    user-select: none;
  }
  .all .row {
    position: absolute;
    inset: 0 0 auto;
  }
  .row .name {
    display: flex;
    gap: 9px;
    align-items: center;
    min-width: 0;
  }
  .text {
    overflow: hidden;
    font-size: 13px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hidden-file .name {
    opacity: 0.72;
  }
  .time,
  .access {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .row:hover {
    background: var(--surface-2);
  }
  .row.chosen {
    background: color-mix(in oklab, var(--accent) 18%, transparent);
  }
  .area:focus-visible .row.cursor {
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .row.sending {
    opacity: 0.45;
  }
  .row.lit {
    background: color-mix(in oklab, var(--accent) 30%, transparent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .editing {
    flex-shrink: 0;
    padding: 1px 7px;
    font-size: 12px;
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-radius: 999px;
  }
  .row.same {
    opacity: 0.55;
  }
  .mark {
    flex-shrink: 0;
    padding: 0 6px;
    font-size: 12px;
    line-height: 18px;
    color: var(--text-muted);
    background: var(--surface-3);
    border-radius: var(--radius-sm);
  }
  .mark[data-mark="only"],
  .mark[data-mark="newer"] {
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
  }
  .editing.clash {
    color: var(--warning);
    background: color-mix(in oklab, var(--warning) 14%, transparent);
  }
  .message {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    padding: 48px 24px;
    font-size: 13px;
    color: var(--text-muted);
    text-align: center;
    pointer-events: none;
  }
  .message :global(button) {
    pointer-events: auto;
  }
  .bone {
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 12px;
  }
  .bone span {
    height: 12px;
    border-radius: 4px;
  }
  .box {
    position: absolute;
    z-index: 3;
    pointer-events: none;
    background: color-mix(in oklab, var(--accent) 16%, transparent);
    border: 1px solid var(--accent);
  }
  @container files (max-width: 600px) {
    .wide {
      display: none;
    }
    .access,
    .col.access {
      display: none;
    }
    .head,
    .row,
    .remote .head,
    .remote .row {
      grid-template-columns: minmax(0, 1fr) 64px 124px;
    }
  }
  @container files (max-width: 380px) {
    .time,
    .col.time {
      display: none;
    }
    .head,
    .row,
    .remote .head,
    .remote .row {
      grid-template-columns: minmax(0, 1fr) 64px;
    }
  }
</style>
