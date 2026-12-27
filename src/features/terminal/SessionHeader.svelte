<script lang="ts">
/** On top of the terminal in front: where it is, and what you can do with it. */
import { hostAddress } from "$features/hosts/describe";
import EnvTag from "$features/hosts/EnvTag.svelte";
import { library } from "$features/hosts/library.svelte";
import { files } from "$features/sftp/files.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import {
  ArrowClockwise,
  CopySimple,
  Disconnect,
  DotsThree,
  Eraser,
  FolderSimple,
  Info,
  MagnifyingGlass,
  PencilSimple,
  Record,
  Stop,
} from "$lib/icons";
import { shortcutText } from "$lib/platform";
import ContextItem from "$lib/ui/ContextItem.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { closing } from "./closing.svelte";
import RunTags from "./RunTags.svelte";
import SessionAvatar from "./SessionAvatar.svelte";
import SplitMenu from "./SplitMenu.svelte";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";
import type { TerminalSession } from "./terminal-session.svelte";

let { tab, session: s }: { tab: Tab; session: TerminalSession } = $props();
let more = $state(false);

const host = $derived(s.target.kind === "host" ? library.host(s.target.hostId) : undefined);
const info = $derived(describeState(s.state));
/** Where it is: typed in by hand, or from the saved server. */
const where = $derived(
  host ? hostAddress({ ...host, jumpHostId: null, proxy: null, proxyCommand: null }) : s.address,
);
/** Beside the name; the page below says the rest. */
const says = $derived(
  s.state.kind === "failed"
    ? "Couldn't connect"
    : s.state.kind === "prompting"
      ? "Waiting for you"
      : info.label,
);
const name = $derived(tab.name ?? host?.label ?? s.label);
const local = $derived(s.target.kind === "local");

async function copy() {
  if (!where) return;
  await navigator.clipboard.writeText(where);
  toast.success("Address copied");
}
function browse() {
  if (shell.drawer === "files") return shell.close();
  shell.drawer = "files";
  // Start where the terminal is (shell integration reports its folder).
  if (host) void files.open(host.id, s.cwd);
}
async function record() {
  const wrong = await s.toggleRecording();
  if (wrong) toast.error(wrong);
}
</script>

<header data-tauri-drag-region>
  <SessionAvatar session={s} size={32} />
  <h1 title={name} data-tauri-drag-region>{name}</h1>
  <EnvTag env={s.environment ?? "none"} />
  {#if info.tone !== "live"}
    <span class="says" role="status">{says}</span>
  {:else if where && where !== name}
    <button type="button" class="where" title="Copy the address" onclick={copy}>{where}</button>
  {/if}
  <RunTags session={s} />
  {#if s.recording}<button type="button" class="tag prod" title="Stop recording" onclick={record}><Record size={18} />Recording</button>{/if}
  <span class="flex-1 self-stretch" data-tauri-drag-region></span>
  <div class="tools">
    {#if host?.protocol === "ssh"}
      <button type="button" class="btn-secondary files" aria-pressed={shell.drawer === "files"} title="Files on this server ({shortcutText('Ctrl+Shift+O')})" onclick={browse}><FolderSimple size={20} /><span>Files</span></button>
    {/if}
    <SplitMenu />
    <IconButton label="About this connection" tip="bottom" pressed={shell.details && !shell.drawer} onclick={() => (shell.drawer ? ((shell.drawer = null), (shell.details = true)) : (shell.details = !shell.details))}><Info size={19} /></IconButton>
    <Menu open={more} onopenchange={(o) => (more = o)} label="More for this terminal" width="290px" floating>
      {#snippet trigger(props)}
        <button type="button" class="round" aria-label="More for this terminal" title="More" {...props}><DotsThree size={20} /></button>
      {/snippet}
      <ContextItem label="Find…" icon={MagnifyingGlass} keys="Ctrl+Shift+F" onselect={() => s.find()} />
      <ContextItem label="Clear" icon={Eraser} keys="Ctrl+Shift+K" onselect={() => s.clearBuffer()} />
      <ContextItem label={s.recording ? "Stop recording" : "Record this session"} icon={s.recording ? Stop : Record} disabled={!s.id} onselect={record} />
      <hr class="menu-sep" />
      <ContextItem label="Rename" icon={PencilSimple} onselect={() => (sessions.renaming = tab.key)} />
      <ContextItem label="Open another one here" icon={CopySimple} onselect={() => sessions.duplicate(tab)} />
      {#if host}<ContextItem label="Edit this server" icon={PencilSimple} onselect={() => (library.editing = host.id)} />{/if}
      {#if !local}<ContextItem label="Connect again" icon={ArrowClockwise} onselect={() => sessions.retry(s)} />{/if}
      <hr class="menu-sep" />
      <ContextItem label={local ? "Close" : "Disconnect"} icon={Disconnect} onselect={() => closing.tab(tab)} />
    </Menu>
  </div>
</header>

<style>
  header {
    position: relative;
    z-index: 13;
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 12px;
    height: var(--head);
    padding: 0 calc(var(--wc, 0px) + 10px) 0 calc(var(--wl, 0px) + 18px);
    container: session-head / inline-size;
  }
  h1 {
    flex-shrink: 0;
    max-width: 50%;
    overflow: hidden;
    font-size: 18px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where,
  .says {
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where {
    padding: 3px 8px;
    margin-left: -6px;
    border-radius: 8px;
  }
  .where:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .tools {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 2px;
  }
  .files {
    margin-right: 6px;
  }
  .files[aria-pressed="true"] {
    color: var(--tonal-fg);
    background: var(--tonal);
    box-shadow: none;
  }
  @container session-head (max-width: 640px) {
    .files {
      width: 40px;
      min-height: 40px;
      padding: 0;
      margin: 0;
      box-shadow: none;
    }
    .files span {
      display: none;
    }
  }
  @container session-head (max-width: 560px) {
    .where {
      display: none;
    }
  }
</style>
