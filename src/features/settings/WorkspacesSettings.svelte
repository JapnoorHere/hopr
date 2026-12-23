<script lang="ts">
/** Saved layouts as small pictures: open one, or have it open when Hopr starts. */
import { DotsThree, Trash } from "phosphor-svelte";
import { library } from "$features/hosts/library.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { tunnels } from "$features/tunnels/tunnels.svelte";
import {
  type Extras,
  paneCount,
  parseWorkspace,
  type SavedWorkspace,
} from "$features/workspace/snapshot";
import { workspaces } from "$features/workspace/workspaces.svelte";
import type { Workspace } from "$lib/ipc";
import { ago } from "$lib/time";
import ContextItem from "$lib/ui/ContextItem.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import Menu from "$lib/ui/Menu.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { isMainWindow } from "$lib/window";
import LayoutPicture from "./LayoutPicture.svelte";
import Group from "./ui/Group.svelte";

const PICTURES = 4;

let name = $state("");
let error = $state<string | null>(null);
let menu = $state<string | null>(null);
const open = $derived(sessions.sessionTabs.length);
/** Things open now that can go along. */
const along = $derived(workspaces.extras());
let withTunnels = $state(true);
let withFolder = $state(true);
const chosen = $derived<Extras>({
  ...(withTunnels && along.tunnels && { tunnels: along.tunnels }),
  ...(withFolder && along.folder && { folder: along.folder }),
});
const all = $derived(
  workspaces.list
    .map((w) => ({ w, layout: parseWorkspace(w.layoutJson) }))
    // The last session is kept even when nothing was open: nothing to open there.
    .filter(({ w, layout }) => !w.autosave || !!layout?.tabs.length),
);

$effect(() => {
  void workspaces.refresh();
  void tunnels.refresh();
});

async function save(e: SubmitEvent) {
  e.preventDefault();
  if (!name.trim()) {
    error = "Give it a name, such as Deploy day";
    return;
  }
  const r = await workspaces.save(name, chosen);
  if (!r.ok) {
    error = r.error.message;
    return;
  }
  toast.success(`Saved “${r.data.name}”`);
  name = "";
}

/** Save what is open now under a name that exists. */
async function replace(w: Workspace) {
  const r = await workspaces.save(w.name, workspaces.extras());
  if (r.ok) toast.success(`“${w.name}” now opens what is open here`);
  else toast.error(r.error.message);
}

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const folderName = (f: NonNullable<Extras["folder"]>) =>
  `${library.host(f.hostId)?.label ?? "a deleted host"}:${f.path}`;

function summary(w: Workspace, ws: SavedWorkspace): string {
  const tabs = ws.tabs.length;
  const panes = paneCount(ws);
  return [
    tabs > 0 && plural(tabs, "tab") + (panes > tabs ? `, ${panes} panes` : ""),
    ws.tunnels && plural(ws.tunnels.length, "tunnel"),
    ws.folder && folderName(ws.folder),
    `saved ${ago(w.updatedAt).toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
</script>

{#if isMainWindow}
  <Group title="Save what is open now" plain>
    <form onsubmit={save} novalidate>
      <input class="input" bind:value={name} disabled={!open} placeholder={open ? "Name this layout" : "Open some terminals first"} aria-label="Workspace name" aria-invalid={!!error} oninput={() => (error = null)} />
      <button type="submit" class="btn-secondary" disabled={!open}>Save {open ? `${open} tab${open === 1 ? "" : "s"}` : ""}</button>
    </form>
    <FieldError message={error} />
    {#if along.tunnels || along.folder}
      <div class="along">
        {#if along.tunnels}<label class="check"><input type="checkbox" bind:checked={withTunnels} /> Start {plural(along.tunnels.length, "tunnel")}</label>{/if}
        {#if along.folder}<label class="check"><input type="checkbox" bind:checked={withFolder} /> Open {folderName(along.folder)} in Files</label>{/if}
      </div>
    {/if}
  </Group>

  <Group title="Saved" plain>
    <ul>
      {#each all as { w, layout } (w.id)}
        <li data-row>
          <span class="pictures" aria-hidden="true">
            {#each layout?.tabs.slice(0, PICTURES) ?? [] as t, i (i)}<span class="picture"><LayoutPicture layout={t.layout} /></span>{/each}
            {#if (layout?.tabs.length ?? 0) > PICTURES}<span class="rest">+{(layout?.tabs.length ?? 0) - PICTURES}</span>{/if}
          </span>
          <span class="text">
            <span class="name">{w.autosave ? "Last time" : w.name}{#if w.startup}<em>Opens at start</em>{/if}</span>
            <span>{layout ? summary(w, layout) : "Can't be read"}</span>
          </span>
          <button type="button" class="btn-secondary" onclick={() => workspaces.open(w)}>Open</button>
          {#if !w.autosave}
            <Menu label="More for {w.name}" floating open={menu === w.id} onopenchange={(o) => (menu = o ? w.id : null)}>
              {#snippet trigger(props)}
                <button type="button" class="more" aria-label="More for {w.name}" {...props}><DotsThree size={18} weight="bold" /></button>
              {/snippet}
              <ContextItem label={w.startup ? "Don't open at start" : "Open when Hopr starts"} onselect={() => workspaces.setStartup(w.startup ? null : w.id)} />
              <ContextItem label="Replace with what is open now" disabled={!open} onselect={() => replace(w)} />
              <ContextItem label="Delete" icon={Trash} danger onselect={() => workspaces.remove(w.id)} />
            </Menu>
          {/if}
        </li>
      {:else}
        <li class="none">Hopr keeps your tabs and splits as you work and offers them back next time. Named layouts show up here.</li>
      {/each}
    </ul>
  </Group>
{:else}
  <p class="none">Workspaces open from Hopr's main window.</p>
{/if}

<style>
  form {
    display: flex;
    gap: 8px;
    margin-bottom: 4px;
  }
  form input {
    flex: 1;
  }
  .along {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin-top: 8px;
    font-size: 13px;
    color: var(--text-muted);
  }
  ul {
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    gap: 14px;
    align-items: center;
    min-height: 64px;
    padding: 10px 12px 10px 14px;
    font-size: 13px;
    color: var(--text-muted);
    background: var(--surface-1);
  }
  li:first-child {
    border-radius: var(--radius) var(--radius) 0 0;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .pictures {
    display: flex;
    gap: 5px;
    min-width: 105px;
  }
  .picture {
    width: 50px;
    height: 34px;
    padding: 3px;
    background: var(--bg);
    border: 1px solid var(--border-strong);
    border-radius: 5px;
  }
  .rest {
    align-self: center;
    font-size: 12px;
  }
  .text {
    flex: 1;
    min-width: 0;
  }
  .text span {
    display: block;
    font-size: 12.5px;
  }
  .text .name {
    font-size: 13px;
    color: var(--text);
  }
  em {
    padding: 1px 7px;
    margin-left: 8px;
    font-size: 11.5px;
    font-style: normal;
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-radius: 999px;
  }
  .more {
    display: grid;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    place-items: center;
  }
  .more:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .none {
    line-height: 1.5;
  }
  @container settings (max-width: 600px) {
    .pictures {
      width: auto;
    }
    .picture:nth-child(n + 2),
    .rest {
      display: none;
    }
  }
</style>
