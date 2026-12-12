<script lang="ts">
/** A theme to choose: a small Hopsh window in its colours. */
import { type ThemeSpec, themeStyle } from "$lib/design/themes";
import { Check } from "$lib/icons";

let {
  theme: th,
  note = "",
  selected,
  onpick,
}: { theme: ThemeSpec; note?: string; selected: boolean; onpick: () => void } = $props();
</script>

<button type="button" role="radio" aria-checked={selected} class="card" class:selected onclick={onpick}>
  <span class="window" style={themeStyle(th)} aria-hidden="true">
    <span class="side"><i class="on"></i><i></i><i></i></span>
    <span class="sheet">
      <i class="title"></i>
      <span class="term">
        <i style:background={th.ansi.green}></i><i style:background={th.ansi.blue}></i><i style:background={th.ansi.yellow}></i>
      </span>
      <i class="text"></i>
      <i class="button"></i>
    </span>
  </span>
  <span class="caption">
    <span class="min-w-0 flex-1 truncate">{th.name}</span>
    {#if selected}<Check size={17} weight="bold" class="shrink-0 text-accent" />{/if}
  </span>
  {#if note}<span class="feel">{note}</span>{/if}
</button>

<style>
  .card {
    min-width: 0;
    text-align: left;
    border-radius: var(--radius-lg);
  }
  .window {
    display: flex;
    height: 108px;
    padding: 7px 7px 7px 0;
    overflow: hidden;
    background: var(--surface-1);
    border-radius: 16px;
    box-shadow: 0 0 0 1px var(--border-strong);
    transition:
      box-shadow var(--dur-fast) var(--ease-out),
      transform var(--dur) var(--ease-out);
  }
  .card:hover .window {
    transform: translateY(-2px);
  }
  .card:not(.selected):hover .window {
    box-shadow: 0 0 0 1px var(--border-control);
  }
  .card:active .window {
    transform: scale(0.98);
  }
  .selected .window {
    box-shadow: 0 0 0 2px var(--text);
  }
  i {
    display: block;
    height: 6px;
    background: var(--border-strong);
    border-radius: 9px;
  }
  .side {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 34%;
    padding: 9px 8px;
  }
  .side i {
    width: 62%;
    margin-left: 5px;
  }
  .side .on {
    width: 100%;
    height: 14px;
    margin-left: 0;
    background: var(--tonal);
  }
  .sheet {
    position: relative;
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 9px;
    padding: 12px;
    background: var(--bg);
    border-radius: 11px;
  }
  .title {
    width: 46%;
    height: 8px;
    background: var(--text);
  }
  .term {
    display: flex;
    gap: 5px;
  }
  .term i {
    width: 18%;
  }
  .text {
    width: 70%;
  }
  .button {
    position: absolute;
    right: 10px;
    bottom: 10px;
    width: 30%;
    height: 14px;
    background: var(--primary);
  }
  .feel {
    display: block;
    padding: 0 4px;
    margin-top: -2px;
    font-size: 14px;
    color: var(--text-muted);
  }
  .caption {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 4px 4px 0;
    font-size: 15px;
    font-weight: 400;
    color: var(--text);
  }
</style>
