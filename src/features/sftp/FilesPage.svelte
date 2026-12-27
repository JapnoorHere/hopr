<script lang="ts">
/**
 * Files: browse a server, or put this computer beside it and move files across. The panel
 * beside a terminal is the same list, shorter.
 */
import { open as pickFiles } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { fileDrop } from "$lib/filedrop.svelte";
import {
  ArrowClockwise,
  CaretDown,
  Copy,
  DownloadSimple,
  Eye,
  EyeSlash,
  FilePlus,
  FolderOpen,
  FolderPlus,
  FolderSimple,
  MagnifyingGlass,
  Plus,
  Scales,
  SlidersHorizontal,
  Star,
  Trash,
  UploadSimple,
  X,
} from "$lib/icons";
import { expand } from "$lib/motion";
import { words } from "$lib/platform";
import ContextItem from "$lib/ui/ContextItem.svelte";
import ContextMenu from "$lib/ui/ContextMenu.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import CompareBar from "./CompareBar.svelte";
import { comparing } from "./comparing.svelte";
import DeleteDialog from "./DeleteDialog.svelte";
import EditsBar from "./EditsBar.svelte";
import FileList from "./FileList.svelte";
import FileMenu from "./FileMenu.svelte";
import FilePreview from "./FilePreview.svelte";
import { type DropTarget, dropAt, filedrag } from "./filedrag.svelte";
import { type FilesView, files } from "./files.svelte";
import { baseName, countOf, crumbs, formatSize, localCrumbs } from "./format";
import HostChoice from "./HostChoice.svelte";
import { local } from "./local.svelte";
import MoveDialog from "./MoveDialog.svelte";
import PathBar from "./PathBar.svelte";
import PermissionsDialog from "./PermissionsDialog.svelte";
import type { FileRow } from "./rows";
import TransferStrip from "./TransferStrip.svelte";
import { transfers } from "./transfers.svelte";

const VIEWS = [
  { id: "browse", label: "Browse" },
  { id: "transfer", label: "Transfer" },
] as const satisfies readonly { id: FilesView; label: string }[];

const beside = $derived(shell.wide && files.view === "transfer");
let menu = $state<"new" | "view" | "saved" | null>(null);
let context = $state.raw<{
  x: number;
  y: number;
  row: FileRow | null;
  side: "local" | "remote";
} | null>(null);
let moving = $state.raw<string[] | null>(null);
const size = $derived(files.chosen.reduce((sum, r) => sum + (r.kind === "file" ? r.size : 0), 0));
const recent = $derived(
  library.hosts
    .filter((h) => h.protocol === "ssh" && h.lastConnectedAt)
    .sort((a, b) => (b.lastConnectedAt ?? "").localeCompare(a.lastConnectedAt ?? ""))
    .slice(0, 5),
);
const rest = $derived(library.hosts.filter((h) => h.protocol === "ssh" && !recent.includes(h)));

// Leaving Files lets the host's SFTP connection go.
$effect(() => () => {
  if (shell.drawer !== "files") files.release();
});

// Follow the terminal in front. Never log in to a host nobody picked.
$effect(() => {
  const t = untrack(() => sessions.active?.target);
  untrack(() => {
    if (!files.hostId && t?.kind === "host") void files.open(t.hostId);
  });
});

$effect(() => {
  if (beside) untrack(() => void local.start());
});

// Comparing belongs to the two panes side by side.
$effect(() => {
  if (!beside) comparing.on = false;
});
$effect(() => {
  const only = comparing.onlyDifferent ? comparing.result : null;
  local.only = only ? new Set(only.local.keys()) : null;
  files.only = only ? new Set(only.remote.keys()) : null;
});

// Files that arrive show up without asking.
$effect(() => {
  if (!transfers.arrived) return;
  const timer = setTimeout(() => {
    if (files.cwd && !files.loading) void files.refresh();
    if (beside && local.cwd) void local.refresh();
  }, 250);
  return () => clearTimeout(timer);
});

async function upload() {
  const picked = await pickFiles({ multiple: true, title: `Upload to ${files.cwd}` });
  if (picked) await files.upload(Array.isArray(picked) ? picked : [picked]);
}

async function downloadTo(paths: string[]) {
  const dir = await pickFiles({ directory: true, title: "Download to" });
  if (typeof dir === "string") await files.download(paths, dir);
}

function dropped(t: DropTarget, paths: string[]) {
  if (filedrag.from === "local") void files.upload(paths, t.dir);
  else if (t.side === "local") void files.download(paths, t.dir);
  else void files.moveTo(paths, t.dir);
}

function remoteKey(e: KeyboardEvent, row: FileRow | undefined): boolean {
  const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey;
  if (e.key === "Delete" && files.selected.length) files.deleting = files.selected;
  else if (e.key === "F2" && row) files.naming = { kind: "rename", path: row.path };
  else if (e.key === " " && plain && row && row.kind !== "dir") void files.showPreview(row);
  else return false;
  return true;
}

function openLocal(row: FileRow) {
  if (row.kind === "dir") void local.go(row.path);
  else if (files.cwd) void files.upload([row.path]);
}

/** What letting go now would do. */
const promise = $derived.by(() => {
  const t = filedrag.over;
  if (!filedrag.active) return "";
  const what = countOf(filedrag.paths);
  if (!t) return what;
  if (filedrag.from === "local") return `Upload ${what} to ${t.dir}`;
  return t.side === "local"
    ? `Download ${what} to ${baseName(t.dir)}`
    : `Move ${what} to ${baseName(t.dir)}`;
});
const systemDrop = $derived.by(() => {
  if (!fileDrop.over?.dataset.drop?.startsWith("remote:")) return "";
  const dir = dropAt(fileDrop.x, fileDrop.y)?.dir ?? files.cwd;
  return `Upload ${fileDrop.count === 1 ? "1 file" : `${fileDrop.count} files`} to ${dir}`;
});
const summary = $derived(
  files.selected.length
    ? `${files.selected.length} of ${files.shown.length.toLocaleString()} selected${size ? ` · ${formatSize(size)}` : ""}`
    : `${files.shown.length.toLocaleString()} item${files.shown.length === 1 ? "" : "s"}`,
);
</script>

{#snippet hostPicker()}
  <select class="input host" value={files.hostId ?? ""} onchange={(e) => void files.open(e.currentTarget.value)} aria-label="Server">
    <option value="" disabled>Choose a server</option>
    {#if recent.length}
      <optgroup label="Recent">{#each recent as h (h.id)}<option value={h.id}>{h.label}</option>{/each}</optgroup>
      <optgroup label="All servers">{#each rest as h (h.id)}<option value={h.id}>{h.label}</option>{/each}</optgroup>
    {:else}
      {#each rest as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
    {/if}
  </select>
{/snippet}

{#snippet filter(pane: typeof files | typeof local, label: string)}
  <label class="filter">
    <MagnifyingGlass size={18} class="shrink-0 text-muted" />
    <input
      bind:value={pane.filter}
      placeholder="Filter"
      aria-label={label}
      spellcheck="false"
      autocomplete="off"
      onkeydown={(e) => {
        if (e.key !== "Escape" || !pane.filter) return;
        e.stopPropagation();
        pane.filter = "";
      }}
    />
  </label>
{/snippet}

<PagePanel title="Files" about={files.host ? `On ${files.host.label}` : "Browse, edit and move the files on your servers."} wide>
  {#snippet actions()}
    {@render hostPicker()}
    {#if shell.wide}
      {#if beside && files.cwd && local.cwd}
        <button type="button" class={comparing.on ? "btn-secondary" : "btn-ghost"} aria-pressed={comparing.on} onclick={() => (comparing.on = !comparing.on)}><Scales size={18} weight={comparing.on ? "fill" : "regular"} class={comparing.on ? "text-accent" : ""} /> Compare</button>
      {/if}
      <Segmented label="View" compact options={VIEWS} value={files.view} onchange={(v) => files.setView(v)} />
    {/if}
    {#if !beside}
      <button type="button" class="btn-primary" disabled={!files.cwd} onclick={upload}><UploadSimple size={18} /> Upload</button>
    {/if}
  {/snippet}

  <div class="page">
    {#if !files.hostId}
      <HostChoice />
    {:else}
      <EditsBar />
      {#if beside && comparing.result}<CompareBar result={comparing.result} />{/if}
      <div class="panes" class:beside>
        {#if beside}
          <!-- The whole pane takes a drop, not only its list: the list gets shorter when the strip below appears. -->
          <section class="pane" aria-label="This computer" data-drop={local.cwd ? `local:${local.cwd}` : undefined}>
            <div class="bar">
              <select class="input place" value="" aria-label="Places on this computer" onchange={(e) => { const to = e.currentTarget.value; e.currentTarget.value = ""; void local.go(to); }}>
                <option value="" disabled>This computer</option>
                {#each local.places as p (p.path)}<option value={p.path}>{p.name}</option>{/each}
              </select>
              {@render filter(local, "Filter files on this computer")}
              <button type="button" class="btn-ghost" aria-label="Upload" title="Upload the selected files" disabled={!local.selected.length || !files.cwd} onclick={() => files.upload(local.selected)}>
                <UploadSimple size={18} /><span class="word">Upload</span>{local.selected.length > 1 ? local.selected.length : ""}
              </button>
            </div>
            <div class="bar"><PathBar pane={local} crumbs={localCrumbs(local.cwd)} label="Path on this computer" ontyped={(t) => local.goTyped(t)} /></div>
            <FileList
              pane={local}
              label="Files on this computer"
              marks={beside ? comparing.result?.local : null}
              onopen={openLocal}
              ondropfiles={dropped}
              oncontext={(x, y, row) => (context = { x, y, row, side: "local" })}
              empty="This folder is empty."
            />
            <p class="foot tabular">{local.selected.length ? `${local.selected.length} of ` : ""}{local.shown.length.toLocaleString()} item{local.shown.length === 1 ? "" : "s"}{local.selected.length ? " selected" : ""}</p>
          </section>
        {/if}
        <section class="pane" aria-label="Files on {files.host?.label ?? 'the server'}" data-drop={files.cwd ? `remote:${files.cwd}` : undefined}>
          {#if files.selected.length > 0 && !files.naming}
            <div class="bar picked" role="toolbar" aria-label="Selected files">
              <IconButton label="Clear selection" size={36} tip="bottom-start" onclick={() => files.clearSelection()}><X size={18} /></IconButton>
              <span class="count tabular">{files.selected.length} selected</span>
              <button type="button" class="btn-ghost" onclick={() => files.download(files.selected, beside ? local.cwd : null)}><DownloadSimple size={18} /> Download</button>
              <button type="button" class="btn-ghost" onclick={() => (moving = files.selected)}><FolderSimple size={18} /> Move to…</button>
              <button type="button" class="btn-ghost" onclick={() => (files.deleting = files.selected)}><Trash size={18} /> Delete</button>
            </div>
          {:else}
            <div class="bar">
              {@render filter(files, "Filter files")}
              <Menu label="Saved folders" open={menu === "saved"} onopenchange={(o) => (menu = o ? "saved" : null)} width="260px" floating>
                {#snippet trigger(props)}
                  <button type="button" class="btn-ghost" {...props} aria-label="Saved folders" disabled={!files.cwd}>
                    <Star size={18} weight={files.hostBookmarks.includes(files.cwd) ? "fill" : "regular"} /><CaretDown size={16} />
                  </button>
                {/snippet}
                <button type="button" role="menuitem" class="menu-item" onclick={() => files.toggleBookmark(files.cwd)}>
                  <Star size={18} /> {files.hostBookmarks.includes(files.cwd) ? "Forget this folder" : "Save this folder"}
                </button>
                {#if files.hostBookmarks.length}
                  <hr class="menu-sep" />
                  {#each files.hostBookmarks as b (b)}
                    <button type="button" role="menuitem" class="menu-item" title={b} onclick={() => files.go(b)}><FolderSimple size={18} /><span class="truncate">{b}</span></button>
                  {/each}
                {/if}
              </Menu>
              <Menu label="New" open={menu === "new"} onopenchange={(o) => (menu = o ? "new" : null)} floating>
                {#snippet trigger(props)}
                  <button type="button" class="btn-ghost" {...props} aria-label="New" disabled={!files.cwd}><Plus size={18} /> <span class="word">New</span> <CaretDown size={16} /></button>
                {/snippet}
                <button type="button" role="menuitem" class="menu-item" onclick={() => (files.naming = { kind: "folder" })}><FolderPlus size={18} /> Folder</button>
                <button type="button" role="menuitem" class="menu-item" onclick={() => (files.naming = { kind: "file" })}><FilePlus size={18} /> File</button>
              </Menu>
              <Menu label="View" open={menu === "view"} onopenchange={(o) => (menu = o ? "view" : null)} floating>
                {#snippet trigger(props)}
                  <button type="button" class="btn-ghost" {...props} aria-label="View"><SlidersHorizontal size={18} /> <span class="word">View</span> <CaretDown size={16} /></button>
                {/snippet}
                <button type="button" role="menuitem" class="menu-item" onclick={() => files.refresh()}><ArrowClockwise size={18} /> Refresh</button>
                <button type="button" role="menuitem" class="menu-item" onclick={() => { files.setHidden(!files.showHidden); local.setHidden(files.showHidden); }}>
                  {#if files.showHidden}<EyeSlash size={18} />{:else}<Eye size={18} />{/if}
                  {files.showHidden ? "Hide hidden files" : "Show hidden files"}
                </button>
              </Menu>
            </div>
          {/if}
          <div class="bar"><PathBar pane={files} crumbs={files.cwd ? crumbs(files.cwd) : []} label="Path" ontyped={(t) => files.goTyped(t)} /></div>
          <FileList
            pane={files}
            label="Files"
            marks={beside ? comparing.result?.remote : null}
            onopen={(r) => files.activate(r)}
            ondropfiles={dropped}
            oncontext={(x, y, row) => (context = { x, y, row, side: "remote" })}
            onkey={remoteKey}
            empty="This folder is empty. Drop files here."
            takesFiles
            onsystemdrop={(paths, dir) => void files.upload(paths, dir)}
          >
            {#snippet failed()}
              {#if files.asks && !files.cwd && files.host}
                {@const host = files.host}
                <button type="button" class="btn-primary" onclick={() => (library.connect(host), shell.close())}>Open a terminal to {files.asks === "key" ? "check the key" : "sign in"}</button>
              {/if}
              <button type="button" class={files.asks ? "btn-ghost" : "btn-primary"} onclick={() => (files.cwd ? files.refresh() : files.open(files.hostId ?? ""))}>Try again</button>
            {/snippet}
          </FileList>
          <p class="foot tabular" role="status">
            {#if files.connecting}Connecting to {files.host?.label}…{:else if systemDrop}<b transition:expand>{systemDrop}</b>{:else if files.cwd}{summary}{/if}
          </p>
        </section>
      </div>
    {/if}
    <TransferStrip />
  </div>
</PagePanel>

{#if context}
  {@const c = context}
  <ContextMenu x={c.x} y={c.y} width={230} label={c.row ? `Actions for ${c.row.name}` : "Folder"} onclose={() => (context = null)}>
    {#if c.side === "remote"}
      <FileMenu row={c.row} localDir={beside ? local.cwd : null} onmove={(p) => (moving = p)} onupload={upload} ondownloadto={downloadTo} />
    {:else}
      {@const at = c.row?.path ?? local.cwd}
      {#if c.row?.kind === "dir"}<ContextItem label="Open" icon={FolderOpen} keys="Enter" onselect={() => local.go(at)} />{/if}
      {#if c.row}<ContextItem label="Upload" icon={UploadSimple} disabled={!files.cwd} onselect={() => files.upload(local.selected)} />{/if}
      <ContextItem label="Show in {words.files}" onselect={() => revealItemInDir(at)} />
      <ContextItem label="Copy path" icon={Copy} onselect={() => navigator.clipboard.writeText(at).then(() => files.flash("Path copied"))} />
      {#if !c.row}<ContextItem label="Refresh" icon={ArrowClockwise} keys="F5" onselect={() => local.refresh()} />{/if}
    {/if}
  </ContextMenu>
{/if}
{#if filedrag.active}
  <div class="ghost" class:on={!!filedrag.over} class:left={filedrag.x > innerWidth - 280} style:left="{filedrag.x + 12}px" style:top="{filedrag.y + 12}px">{promise}</div>
{/if}
{#if files.deleting}<DeleteDialog paths={files.deleting} />{/if}
{#if files.permissions}<PermissionsDialog row={files.permissions} />{/if}
{#if moving}<MoveDialog paths={moving} onclose={() => (moving = null)} />{/if}
<FilePreview />

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 10px;
    height: 100%;
    min-height: 0;
    container: page / inline-size;
  }
  .panes {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    min-height: 0;
  }
  .beside .pane {
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
  }
  .panes.beside {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
  .pane {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    container: pane / inline-size;
  }
  .bar {
    display: flex;
    flex-shrink: 0;
    gap: 6px;
    align-items: center;
    padding: 8px 8px 0;
  }
  .panes:not(.beside) .bar {
    padding-inline: 0;
  }
  /* Side by side, the two bars are equally tall. */
  .bar :global(.input) {
    min-height: 38px;
  }
  .bar + .bar {
    padding-bottom: 8px;
  }
  .picked {
    padding: 4px 6px;
    margin-top: 4px;
    color: var(--tonal-fg);
    background: var(--tonal);
    border-radius: 999px;
  }
  .beside .picked {
    margin: 4px 6px 0;
  }
  .count {
    flex: 1;
    overflow: hidden;
    font-size: 14px;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .filter {
    display: flex;
    flex: 1;
    gap: 9px;
    align-items: center;
    min-width: 60px;
    height: 36px;
    padding: 0 14px;
    background: var(--surface-2);
    border-radius: 999px;
  }
  .filter:focus-within {
    outline: 2px solid var(--text);
    outline-offset: -1px;
  }
  .filter input {
    flex: 1;
    width: 0;
    min-width: 0;
    font-size: 14px;
    color: var(--text);
    background: transparent;
    outline: none;
  }
  .filter input::placeholder {
    color: var(--text-faint);
  }
  .host {
    width: auto;
    min-width: 150px;
    max-width: 240px;
  }
  .place {
    height: 36px;
    width: 150px;
    flex-shrink: 0;
  }
  @container pane (max-width: 420px) {
    .word,
    .picked .count,
    .picked .btn-ghost > :global(svg) {
      display: none;
    }
    .picked {
      justify-content: space-between;
    }
    .picked .btn-ghost {
      padding-inline: 12px;
    }
    .place {
      width: 134px;
    }
  }
  /* Two lists in the smallest window: the menus are icons only. */
  @container pane (max-width: 340px) {
    .bar:not(.picked) .btn-ghost {
      gap: 0;
      padding-inline: 10px;
    }
    .bar:not(.picked) .btn-ghost > :global(svg + svg),
    .bar:not(.picked) .btn-ghost > .word + :global(svg) {
      display: none;
    }
    .place {
      width: 112px;
    }
  }
  @media (max-width: 760px) {
    .host {
      min-width: 100px;
      max-width: 136px;
    }
  }
  .foot {
    flex-shrink: 0;
    height: 36px;
    padding: 0 12px;
    font-size: 14px;
    line-height: 36px;
    color: var(--text-muted);
  }
  .foot b {
    font-weight: 400;
    color: var(--accent);
  }
  .ghost {
    position: fixed;
    z-index: 80;
    max-width: 360px;
    padding: 9px 16px;
    overflow: hidden;
    font-size: 14px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    background: var(--surface-3);
    border-radius: 999px;
    box-shadow: var(--shadow-pop);
  }
  /* Near the right edge it hangs on the other side of the pointer. */
  .ghost.left {
    translate: calc(-100% - 24px) 0;
  }
  .ghost.on {
    color: var(--accent-fg, var(--bg));
    background: var(--live);
    border-color: transparent;
  }
</style>
