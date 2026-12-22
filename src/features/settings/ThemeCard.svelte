<script lang="ts">
/** A theme to choose: a piece of a real session in its own colours. */
import { type ThemeSpec, themeStyle } from "$lib/design/themes";

let {
  theme: th,
  selected,
  onpick,
}: { theme: ThemeSpec; selected: boolean; onpick: () => void } = $props();
</script>

<button type="button" role="radio" aria-checked={selected} class="card" class:selected style={themeStyle(th)} onclick={onpick}>
  <span class="screen" aria-hidden="true">
    <span><b style:color={th.ansi.green}>dev@web</b> <b style:color={th.ansi.blue}>~/app</b> git status</span>
    <span style:color={th.ansi.yellow}>modified: server.ts</span>
    <span><b style:color={th.ansi.red}>error</b> 2 tests failed</span>
    <span><b style:color={th.ansi.cyan}>https://docs.dev</b> <i></i></span>
  </span>
  <span class="caption">
    <span class="truncate">{th.name}</span>
    <span class="truncate">{th.feel}</span>
  </span>
</button>

<style>
  .card {
    min-width: 0;
    overflow: hidden;
    text-align: left;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition:
      border-color var(--dur-fast) var(--ease-out),
      transform var(--dur-instant) var(--ease-out);
  }
  .card:hover {
    border-color: var(--border-strong);
  }
  .card:active {
    transform: scale(0.98);
  }
  .card.selected {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .screen {
    display: grid;
    padding: 9px 10px;
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.5;
    color: var(--text);
    white-space: pre;
    background: var(--bg);
  }
  .screen b {
    font-weight: 400;
  }
  .screen i {
    display: inline-block;
    width: 5px;
    height: 10px;
    vertical-align: -1px;
    background: var(--accent);
  }
  .caption {
    display: block;
    padding: 7px 10px 8px;
    background: var(--surface-1);
    border-top: 1px solid var(--border);
  }
  .caption span {
    display: block;
    font-size: 12px;
    color: var(--text-muted);
  }
  .caption span:first-child {
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
  }
</style>
