<script lang="ts">
import { ArrowDown, ArrowUp, SquareHalfBottom, Stack, X } from "phosphor-svelte";
import { untrack } from "svelte";
import type { SearchHighlight } from "$lib/design/highlight";
import { rise, sink } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import type { FastSearch, FindOptions, Rows } from "./fast-search";
import { countMatches, RecentWalk, rememberSearch } from "./finding";
import { sessions } from "./session.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  addon: FastSearch;
  decorations: SearchHighlight;
  /** What to search for on open (the selection, or the last search). */
  initial: string;
  /** The rows of the command in view, when the shell marks its commands. */
  commandRows: () => (() => Rows | null) | null;
  /** The query as it changes, so the next open can start from it. */
  onquery: (query: string) => void;
  onclose: () => void;
}

let { session, addon, decorations, initial, commandRows, onquery, onclose }: Props = $props();

/** Typing pauses this long before the scrollback is searched again. */
const TYPING_MS = 60;
/** …and this long before the other terminals are. */
const OTHERS_MS = 250;

// Read once: the bar is remounted ({#key}) to start from new text.
let query = $state(untrack(() => initial));
let caseSensitive = $state(false);
let wholeWord = $state(false);
let regex = $state(false);
let within = $state.raw<(() => Rows | null) | null>(null);
let count = $state<{ index: number; total: number } | null>(null);
let invalid = $state(false);
let everywhere = $state(false);
let input: HTMLInputElement | undefined = $state();
const walk = new RecentWalk();

const opts = $derived<FindOptions>({
  caseSensitive,
  wholeWord,
  regex,
  decorations,
  within: within ?? undefined,
});
const missing = $derived(!!query && (invalid || count?.total === 0));
const label = $derived.by(() => {
  if (!query || !count) return "";
  if (invalid) return "Invalid pattern";
  if (count.total === 0) return "No results";
  if (count.index < 0) return `${count.total}`;
  return `${count.index + 1} / ${count.total}`;
});

$effect(() => {
  input?.focus();
  input?.select();
  const sub = addon.onDidChangeResults(({ resultIndex, resultCount }) => {
    count = { index: resultIndex, total: resultCount };
  });
  return () => {
    sub.dispose();
    rememberSearch(untrack(() => query));
  };
});

function run(): void {
  invalid = false;
  if (!query) {
    addon.clearDecorations();
    count = null;
    return;
  }
  try {
    addon.search(query, opts);
  } catch {
    invalid = true; // an unfinished regular expression
    count = { index: -1, total: 0 };
  }
}

// Search as the query or options change: at once for the first character and option
// toggles, otherwise when typing pauses. The scan itself runs in small slices.
let timer: ReturnType<typeof setTimeout> | undefined;
let searched = "";
$effect(() => {
  const q = query;
  void opts;
  onquery(q);
  clearTimeout(timer);
  if (q.length <= 1 || q === searched) {
    searched = q;
    run();
    return;
  }
  timer = setTimeout(() => {
    searched = q;
    run();
  }, TYPING_MS);
  return () => clearTimeout(timer);
});

/** The other terminals of this window, with how often each has the text. */
let elsewhere = $state<{ session: TerminalSession; total: number }[]>([]);
const others = $derived(sessions.list.filter((s) => s !== session));
$effect(() => {
  const q = query;
  const o = opts;
  if (!everywhere || !q) {
    elsewhere = [];
    return;
  }
  const list = others;
  const wait = setTimeout(() => {
    try {
      elsewhere = list
        .map((s) => ({ session: s, total: countMatches(s.snapshot(), q, o) }))
        .filter((r) => r.total > 0);
    } catch {
      elsewhere = []; // an unfinished pattern: the bar already says so
    }
  }, OTHERS_MS);
  return () => clearTimeout(wait);
});

function goTo(target: TerminalSession) {
  const q = query;
  onclose();
  sessions.focus(target);
  target.find(q);
}

function step(back: boolean) {
  if (!query) return;
  clearTimeout(timer);
  invalid = false;
  rememberSearch(query);
  try {
    if (back) addon.findPrevious(query, opts);
    else addon.findNext(query, opts);
  } catch {
    invalid = true;
  }
}

function recall(dir: 1 | -1) {
  const text = walk.step(dir, query);
  if (text === null) return;
  query = text;
  requestAnimationFrame(() => input?.setSelectionRange(text.length, text.length));
}

function onkeydown(e: KeyboardEvent) {
  if (e.key === "Enter" || e.key === "F3") {
    e.preventDefault();
    step(e.shiftKey);
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    onclose();
  } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
    e.preventDefault();
    recall(e.key === "ArrowUp" ? 1 : -1);
  }
}
</script>

<div class="bar" class:missing role="search" in:rise={{ y: -8 }} out:sink={{ y: -8, duration: 120 }}>
  <div class="row">
    <input
      bind:this={input}
      bind:value={query}
      {onkeydown}
      oninput={() => walk.reset()}
      class="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"
      placeholder="Find in output (↑ recent)"
      spellcheck="false"
      aria-label="Find in terminal output"
      aria-invalid={missing}
    />
    <span class="count tabular shrink-0 text-xs" aria-live="polite">{label}</span>
    <IconButton size={24} label="Match case" active={caseSensitive} pressed={caseSensitive} onclick={() => (caseSensitive = !caseSensitive)}><span class="glyph">Aa</span></IconButton>
    <IconButton size={24} label="Whole word" active={wholeWord} pressed={wholeWord} onclick={() => (wholeWord = !wholeWord)}><span class="glyph underline underline-offset-2">ab</span></IconButton>
    <IconButton size={24} label="Regular expression" active={regex} pressed={regex} onclick={() => (regex = !regex)}><span class="glyph">.*</span></IconButton>
    {#if session.hasPrompts}
      <IconButton size={24} label="Only in this command's output" active={!!within} pressed={!!within} onclick={() => (within = within ? null : commandRows())}><SquareHalfBottom size={14} /></IconButton>
    {/if}
    {#if others.length}
      <IconButton size={24} label="Also look in other terminals" active={everywhere} pressed={everywhere} onclick={() => (everywhere = !everywhere)}><Stack size={14} /></IconButton>
    {/if}
    <span class="sep" aria-hidden="true"></span>
    <IconButton size={24} label="Previous match" shortcut="Shift+Enter" disabled={!count?.total} onclick={() => step(true)}><ArrowUp size={14} /></IconButton>
    <IconButton size={24} label="Next match" shortcut="Enter" disabled={!count?.total} onclick={() => step(false)}><ArrowDown size={14} /></IconButton>
    <IconButton size={24} label="Close" shortcut="Esc" tip="bottom-end" onclick={onclose}><X size={14} /></IconButton>
  </div>
  {#if everywhere && query}
    <ul class="elsewhere" aria-label="Matches in other terminals">
      {#each elsewhere as r (r.session.key)}
        <li>
          <button type="button" onclick={() => goTo(r.session)}>
            <span class="min-w-0 flex-1 truncate">{r.session.title ?? r.session.label}</span>
            <span class="tabular text-muted">{r.total} match{r.total === 1 ? "" : "es"}</span>
          </button>
        </li>
      {:else}
        <li class="px-2.5 py-1.5 text-xs text-muted">Nothing in your other terminals.</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .bar {
    position: absolute;
    top: 6px;
    right: 18px;
    /* Over the exit chips xterm draws on the text. */
    z-index: 9;
    width: min(480px, calc(100% - 36px));
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-pop);
    transition: border-color var(--dur-fast) var(--ease-out);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 4px 4px 10px;
  }
  .bar:focus-within {
    border-color: color-mix(in oklab, var(--accent) 55%, var(--border-strong));
  }
  .bar.missing {
    border-color: color-mix(in oklab, var(--danger) 70%, transparent);
  }
  .count {
    min-width: 52px;
    margin-right: 4px;
    text-align: right;
    color: var(--text-muted);
  }
  .missing .count {
    color: var(--danger);
  }
  .glyph {
    font: 500 12px var(--font-mono);
  }
  .sep {
    width: 1px;
    height: 16px;
    margin: 0 2px;
    background: var(--border-strong);
  }
  .elsewhere {
    max-height: 180px;
    padding: 4px;
    overflow-y: auto;
    border-top: 1px solid var(--border);
  }
  .elsewhere button {
    display: flex;
    width: 100%;
    align-items: center;
    gap: 12px;
    height: 28px;
    padding: 0 8px;
    font-size: 13px;
    text-align: left;
    color: var(--text);
    border-radius: var(--radius-sm);
  }
  .elsewhere button:hover,
  .elsewhere button:focus-visible {
    background: var(--surface-4);
  }
</style>
