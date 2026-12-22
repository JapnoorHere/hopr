<script lang="ts">
/** The right-click menu of the server's list: for the selected files, or for the folder. */
import {
  ArrowClockwise,
  Copy,
  DownloadSimple,
  Eye,
  FilePlus,
  FolderOpen,
  FolderPlus,
  FolderSimple,
  LockSimple,
  PencilSimple,
  Textbox,
  Trash,
  UploadSimple,
} from "phosphor-svelte";
import ContextItem from "$lib/ui/ContextItem.svelte";
import { files } from "./files.svelte";
import { shellQuote } from "./format";
import type { FileRow } from "./rows";

interface Props {
  /** Null for the folder itself. */
  row: FileRow | null;
  /** Transfer view: downloads go to the folder on the left. */
  localDir: string | null;
  onmove: (paths: string[]) => void;
  onupload: () => void;
  ondownloadto: (paths: string[]) => void;
}

let { row, localDir, onmove, onupload, ondownloadto }: Props = $props();
const paths = $derived(files.selected);
const many = $derived(paths.length > 1);
const n = $derived(many ? ` ${paths.length} items` : "");

async function copy(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  files.flash(`${what} copied`);
}

function scp(): string {
  const h = files.host;
  if (!h) return "";
  const port = h.port === 22 ? "" : `-P ${h.port} `;
  const from = paths.map((p) => shellQuote(`${h.username}@${h.hostname}:${p}`)).join(" ");
  return `scp -r ${port}${from} .`;
}
</script>

{#if row}
  {#if !many}
    {#if row.kind === "dir"}
      <ContextItem label="Open" icon={FolderOpen} keys="Enter" onselect={() => files.activate(row)} />
    {:else}
      <ContextItem label="Preview" icon={Eye} keys="Space" onselect={() => files.showPreview(row)} />
      {#if row.kind === "file"}
        <ContextItem label="Edit" icon={PencilSimple} onselect={() => files.edit(row)} />
      {/if}
    {/if}
  {/if}
  <ContextItem label="Download{n}" icon={DownloadSimple} onselect={() => files.download(paths, localDir)} />
  <ContextItem label="Download to…" onselect={() => ondownloadto(paths)} />
  <hr class="menu-sep" />
  {#if !many}
    <ContextItem label="Rename" icon={Textbox} keys="F2" onselect={() => (files.naming = { kind: "rename", path: row.path })} />
  {/if}
  <ContextItem label="Move to…" icon={FolderSimple} onselect={() => onmove(paths)} />
  {#if !many}
    <ContextItem label="Permissions…" icon={LockSimple} onselect={() => (files.permissions = row)} />
  {/if}
  <hr class="menu-sep" />
  <ContextItem label={many ? "Copy paths" : "Copy path"} icon={Copy} onselect={() => copy(paths.join("\n"), many ? "Paths" : "Path")} />
  <ContextItem label="Copy as scp command" onselect={() => copy(scp(), "Command")} />
  <hr class="menu-sep" />
  <ContextItem label="Delete{n}…" icon={Trash} keys="Delete" danger onselect={() => (files.deleting = paths)} />
{:else}
  <ContextItem label="New folder" icon={FolderPlus} onselect={() => (files.naming = { kind: "folder" })} />
  <ContextItem label="New file" icon={FilePlus} onselect={() => (files.naming = { kind: "file" })} />
  <ContextItem label="Upload files…" icon={UploadSimple} onselect={onupload} />
  <hr class="menu-sep" />
  <ContextItem label="Refresh" icon={ArrowClockwise} keys="F5" onselect={() => files.refresh()} />
  <ContextItem label="Copy path" icon={Copy} onselect={() => copy(files.cwd, "Path")} />
{/if}
