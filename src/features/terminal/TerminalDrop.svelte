<script lang="ts">
/**
 * Files dropped on a terminal. A local shell gets their paths typed in; a saved SSH host
 * offers to upload them to the folder the shell is in, or to type the paths.
 */
import { ClipboardText, UploadSimple } from "phosphor-svelte";
import { fade } from "svelte/transition";
import { files } from "$features/sftp/files.svelte";
import { fileDrop } from "$lib/filedrop.svelte";
import { motion } from "$lib/platform";
import { quotePaths } from "./paste";
import type { TerminalSession } from "./terminal-session.svelte";

let { session, paste }: { session: TerminalSession; paste: (text: string) => void } = $props();

let overlay = $state<HTMLDivElement>();
/** The whole pane takes the drop; this overlay only shows what will happen. */
const zone = $derived(overlay?.parentElement ?? undefined);
$effect(() => {
  if (!zone) return;
  return fileDrop.zone(zone, () => ({
    ondrop: drop,
    accepts: () => session.state.kind === "ready",
  })).destroy;
});
const over = $derived(!!zone && fileDrop.over === zone);
const canUpload = $derived(session.target.kind === "host" && session.state.kind === "ready");
const where = $derived(session.cwd ?? "its home folder");
const what = $derived(fileDrop.count === 1 ? "1 file" : `${fileDrop.count} files`);
/** The right third types the paths; the rest uploads. */
const typing = $derived.by(() => {
  if (!canUpload) return true;
  const r = over ? zone?.getBoundingClientRect() : undefined;
  return !!r && fileDrop.x > r.left + r.width * (2 / 3);
});

function drop(paths: string[]) {
  const { target } = session;
  if (typing || target.kind !== "host") {
    const shell = target.kind === "local" ? target.shellId : "sh";
    paste(`${quotePaths(paths, shell)} `);
    return;
  }
  void files.sendTo(target.hostId, paths, session.cwd);
}
</script>

<div class="zone" bind:this={overlay}>
  {#if over}
    <div class="choices" transition:fade={{ duration: motion(100) }}>
      {#if canUpload}
        <div class="choice wide" class:on={!typing}>
          <UploadSimple size={22} />
          <b>Upload {what}</b>
          <span class="max-w-full truncate">to {where} on {session.label}</span>
        </div>
      {/if}
      <div class="choice" class:on={typing}>
        <ClipboardText size={22} />
        <b>Type the path{fileDrop.count === 1 ? "" : "s"}</b>
      </div>
    </div>
  {/if}
</div>

<style>
  .zone {
    position: absolute;
    inset: 0;
    z-index: 9;
    pointer-events: none;
  }
  .choices {
    position: absolute;
    inset: 8px;
    display: flex;
    gap: 8px;
  }
  .choice {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 0;
    padding: 16px;
    font-size: 13px;
    color: var(--text-muted);
    background: color-mix(in oklab, var(--surface-2) 94%, transparent);
    border: 2px dashed var(--border-strong);
    border-radius: var(--radius-lg);
    transition:
      background var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .choice b {
    font-size: 14px;
    font-weight: 600;
    color: var(--text);
  }
  .choice.wide {
    flex: 2;
  }
  .choice.on {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 16%, var(--surface-2));
    border-color: var(--accent);
  }
</style>
