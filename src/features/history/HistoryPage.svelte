<script lang="ts">
/** What was done: commands, connections and recorded sessions, by day. */
import { untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
import { t } from "$lib/i18n/i18n.svelte";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import CommandList from "./CommandList.svelte";
import ConnectionList from "./ConnectionList.svelte";
import { type HistoryTab, history } from "./history.svelte";
import RecordingList from "./RecordingList.svelte";

const TABS: HistoryTab[] = ["commands", "connections", "recordings"];

let clearing = $state(false);
let timer: ReturnType<typeof setTimeout> | undefined;

$effect(() => {
  untrack(() => void history.refresh());
});

function search(e: Event) {
  const query = (e.currentTarget as HTMLInputElement).value;
  history.query = query;
  clearTimeout(timer);
  timer = setTimeout(() => void history.filter({ query }), 150);
}

function pickHost(e: Event) {
  const v = (e.currentTarget as HTMLSelectElement).value;
  void history.filter({ host: v === "*" ? null : v });
}
</script>

<PagePanel title={t("history.title")} about="Commands you ran, connections you made, and recorded sessions.">
  {#snippet actions()}
    {#if history.tab === "commands" && history.commands.length}
      <button type="button" class="btn-ghost" onclick={() => (clearing = true)}>{t("history.clear")}</button>
    {/if}
  {/snippet}

  <div class="history">
    <div class="bar">
      <Segmented label="History" options={TABS.map((id) => ({ id, label: t(`history.${id}`) }))} value={history.tab} onchange={(tab) => history.show(tab)} />
      {#if history.tab === "commands"}
        <input type="search" class="input find" value={history.query} oninput={search} placeholder={t("history.search")} aria-label="Search history" spellcheck="false" />
      {/if}
      {#if history.tab !== "recordings"}
        <select class="input host" value={history.host ?? "*"} onchange={pickHost} aria-label="Server filter">
          <option value="*">{t("history.allHosts")}</option>
          {#if history.tab === "commands"}<option value="">Quick connect &amp; local</option>{/if}
          {#each library.hosts as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
        </select>
      {/if}
      {#if history.tab === "commands"}
        <button type="button" class="chip" aria-pressed={history.failed} onclick={() => history.filter({ failed: !history.failed })}>Failed only</button>
        {#if history.folder}
          <button type="button" class="chip" aria-pressed="true" title="Show every folder" onclick={() => history.filter({ folder: null })}>{history.folder} ×</button>
        {/if}
      {/if}
    </div>

    {#if clearing}
      <ConfirmBar tone="danger" label="Clear history" confirmLabel="Clear history" onconfirm={() => ((clearing = false), history.clear())} oncancel={() => (clearing = false)}>
        Forget every command and connection? This can't be undone.
      </ConfirmBar>
    {/if}
    {#if history.error}<p class="text-danger" role="alert">{history.error}</p>{/if}

    {#if history.tab === "commands"}<CommandList />
    {:else if history.tab === "connections"}<ConnectionList />
    {:else}<RecordingList />{/if}

    {#if history.more}
      <button type="button" class="btn-ghost older" onclick={() => history.older()}>Show older</button>
    {/if}
  </div>
</PagePanel>

<style>
  .history {
    display: flex;
    flex-direction: column;
    gap: 12px;
    font-size: 14px;
    color: var(--text-muted);
    container: history / inline-size;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .bar :global(.segmented) {
    flex: 0 0 310px;
  }
  .find {
    flex: 1 1 180px;
    min-width: 0;
  }
  .host {
    width: 160px;
  }
  .chip {
    max-width: 260px;
    height: 32px;
    padding: 0 12px;
    overflow: hidden;
    font-size: 14px;
    text-overflow: ellipsis;
    white-space: nowrap;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
  }
  .chip:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .chip[aria-pressed="true"] {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-color: var(--accent);
  }
  .older {
    align-self: center;
  }
  @container history (max-width: 480px) {
    .bar :global(.segmented) {
      flex: 1 1 100%;
    }
  }
</style>
