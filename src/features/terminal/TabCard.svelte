<script lang="ts">
/** What a tab is, under the pointer: its full title, where it is, and since when. */
import { appear } from "$lib/motion";
import { span } from "$lib/time";
import StateDot from "./StateDot.svelte";
import { sessions, type Tab } from "./session.svelte";
import { describeState } from "./state";

let { tab, anchor }: { tab: Tab; anchor: HTMLElement } = $props();

const WIDTH = 280;
const panes = $derived(sessions.panesOf(tab));
const s = $derived(sessions.session(tab.focused));
const info = $derived(s ? describeState(s.state) : null);
const label = $derived(sessions.nameOf(tab));
const where = $derived(
  s
    ? [...new Set([s.hops.join(" › "), s.address])].filter((w) => w && w !== label).join(" · ")
    : "",
);
const running = $derived(s?.running ?? null);
const at = $derived.by(() => {
  const r = anchor.getBoundingClientRect();
  return { x: Math.max(8, Math.min(r.left, window.innerWidth - WIDTH - 8)), y: r.bottom + 6 };
});

let now = $state(Date.now());
$effect(() => {
  const timer = setInterval(() => (now = Date.now()), 1000);
  return () => clearInterval(timer);
});
const lasted = $derived.by(() => {
  const until = s?.endedAt ?? now;
  return s?.readyAt ? span(until - s.readyAt) : "";
});
</script>

<div class="card" role="tooltip" style:left="{at.x}px" style:top="{at.y}px" style:width="{WIDTH}px" in:appear={{ y: -3, duration: 120 }}>
  <p class="title">{label}</p>
  {#if where}<p class="line">{where}</p>{/if}
  {#if s?.cwd}<p class="line mono">{s.cwd}</p>{/if}
  {#if running}<p class="line">Running <span class="mono">{running}</span></p>{/if}
  {#if info}
    <p class="state">
      <StateDot tone={info.tone} label="" />
      <span>{info.label}{lasted ? ` · ${lasted}` : ""}{panes.length > 1 ? ` · ${panes.length} panes` : ""}</span>
    </p>
  {/if}
</div>

<style>
  .card {
    position: fixed;
    z-index: 60;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px;
    font-size: 12px;
    color: var(--text-muted);
    pointer-events: none;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
  }
  .title {
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .line {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .mono {
    font-family: var(--font-mono);
  }
  .state {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-top: 3px;
  }
</style>
