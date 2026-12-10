<script lang="ts">
/** The questions around pasting: run these lines, or let the server fill the clipboard. */
import AskStrip from "./AskStrip.svelte";
import { danger } from "./danger";
import type { Pasting } from "./pasting.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

let { pasting, session }: { pasting: Pasting; session: TerminalSession } = $props();
const prod = $derived(session.environment === "prod");

/** The prompt is in the upper half: the question goes below it. */
const below = $derived.by(() => {
  void pasting.text;
  void pasting.offered;
  const c = session.cursor;
  return !!c && c.row < c.rows / 2;
});

/** The first lines about to be pasted, so you can see what would run. */
function preview(text: string): string {
  const lines = text.trimEnd().split(/\r\n|\r|\n/);
  // One line more is as short as saying so.
  const shown = lines.length <= 5 ? 5 : 4;
  const more = lines.length - shown;
  return lines.slice(0, shown).join("\n") + (more > 0 ? `\n… and ${more} more` : "");
}
</script>

{#if pasting.text}
  {@const { text, lines } = pasting.text}
  <AskStrip {below} label="Confirm paste" yes="Paste" no="Cancel" onanswer={pasting.answer}>
    Paste {lines} line{lines === 1 ? "" : "s"}{prod ? " into a production server" : ""}? <span class="text-muted">Each line runs as a command.</span>
    {#if prod && danger(text)}<span class="text-danger">One of them {danger(text)}.</span>{/if}
    <pre class="lines">{preview(text)}</pre>
  </AskStrip>
{:else if pasting.offered !== null}
  <AskStrip {below} label="Allow clipboard write" unasked yes="Allow" no="Deny" onanswer={pasting.answerOffer}>
    <span class="block truncate">
      The server wants to copy {pasting.offered.length} characters to your clipboard.
      <span class="text-muted">“{pasting.offered.slice(0, 40)}{pasting.offered.length > 40 ? "…" : ""}”</span>
    </span>
  </AskStrip>
{/if}

<style>
  .lines {
    max-height: 124px;
    margin-top: 6px;
    overflow: hidden;
    font: 14px / 1.55 var(--font-mono);
    color: var(--text-muted);
    text-overflow: ellipsis;
  }
</style>
