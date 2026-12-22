<script lang="ts">
/** Where a tunnel goes, drawn: from the program that enters it to what it reaches. */
import { Desktop, Globe, HardDrives, PlugsConnected } from "phosphor-svelte";
import type { TunnelKind } from "$lib/ipc";

interface Props {
  kind: TunnelKind;
  host: string;
  /** Address of the entrance, e.g. `localhost:5432`. */
  from: string;
  /** What it reaches, e.g. `db:5432`; empty while it isn't known. */
  to: string;
}

let { kind, host, from, to }: Props = $props();

const stops = $derived(
  kind === "local"
    ? [
        { icon: Desktop, where: "This computer", what: from },
        { icon: HardDrives, where: host, what: "" },
        { icon: PlugsConnected, where: "As the server sees it", what: to || "…" },
      ]
    : kind === "remote"
      ? [
          { icon: HardDrives, where: host, what: from },
          { icon: Desktop, where: "This computer", what: "" },
          { icon: PlugsConnected, where: "As this computer sees it", what: to || "…" },
        ]
      : [
          { icon: Desktop, where: "This computer", what: from },
          { icon: HardDrives, where: host, what: "" },
          { icon: Globe, where: "Any website", what: "Leaves from the server" },
        ],
);
</script>

<ol class="route" aria-label="Route">
  {#each stops as s, i (i)}
    {#if i > 0}<li class="line" aria-hidden="true"></li>{/if}
    <li class="stop">
      <span class="mark"><s.icon size={17} /></span>
      <span class="where">{s.where}</span>
      {#if s.what}<span class="what">{s.what}</span>{/if}
    </li>
  {/each}
</ol>

<style>
  .route {
    display: flex;
    align-items: flex-start;
    padding: 14px 10px 12px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .stop {
    display: flex;
    flex: 0 1 132px;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    font-size: 12px;
    text-align: center;
  }
  .mark {
    display: grid;
    width: 34px;
    height: 34px;
    margin-bottom: 6px;
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 12%, transparent);
    border-radius: 50%;
    place-items: center;
  }
  .where,
  .what {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .where {
    color: var(--text-muted);
  }
  .what {
    font-weight: 500;
    color: var(--text);
  }
  .line {
    flex: 1;
    min-width: 12px;
    height: 2px;
    margin-top: 16px;
    background: linear-gradient(90deg, var(--border-strong) 50%, transparent 0) 0 0 / 8px 2px;
  }
</style>
