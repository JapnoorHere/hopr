<script lang="ts">
/** A few lines of a session in the chosen font, colours and cursor. Stays in view. */
import { prefs } from "$features/terminal/prefs.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { terminalColors } from "$lib/design/themes";

const p = $derived(prefs.current);
const c = $derived(terminalColors(appearance.terminal, p.bgLift));
</script>

<div class="stick" aria-hidden="true">
  <div class="sample" style:background={c.background} style:color={c.foreground} style:font-family={`"${p.fontFamily}", monospace`} style:font-size="{p.fontSize}px" style:line-height={p.lineHeight}>
    <div><span style:color={c.ansi.green}>dev@api</span> <span style:color={c.ansi.blue}>~/app</span> ❯ git status</div>
    <div><span style:color={c.ansi.yellow}>modified:</span> src/server.ts  <span style:color={c.ansi.red}>error</span>: 2 tests failed</div>
    <div><span style:color={c.ansi.green}>dev@api</span> <span style:color={c.ansi.blue}>~/app</span> ❯ <span class="cursor {p.cursorStyle}" class:blink={p.cursorBlink} style:background={c.cursor}></span></div>
  </div>
</div>

<style>
  .stick {
    position: sticky;
    top: 0;
    z-index: 2;
    padding: 4px 0 12px;
    margin-bottom: 16px;
    background: linear-gradient(var(--bg) 85%, transparent);
  }
  .sample {
    max-height: 132px;
    padding: 12px 14px;
    overflow: hidden;
    white-space: pre;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    transition: background var(--dur-slow) var(--ease-out);
  }
  .cursor {
    display: inline-block;
    width: 2px;
    height: 1.1em;
    vertical-align: text-bottom;
  }
  .cursor.block {
    width: 0.6em;
    opacity: 0.7;
  }
  .cursor.underline {
    width: 0.6em;
    height: 2px;
    vertical-align: baseline;
  }
  .blink {
    animation: blink 1.1s steps(2, jump-none) infinite;
  }
  @keyframes blink {
    to {
      opacity: 0;
    }
  }
</style>
