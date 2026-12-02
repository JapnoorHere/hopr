<script lang="ts">
/** A roomy place to write a command, under the terminal. It is there while the shell says it
 *  waits for one; the terminal itself can always be typed in too. */
import type { Terminal } from "@xterm/xterm";
import { tick } from "svelte";
import { memory } from "$features/history/memory.svelte";
import { ArrowUp, BookmarkSimple, ClockCounterClockwise, Stop } from "$lib/icons";
import { appear, rise, sink } from "$lib/motion";
import type { Assist } from "./assist.svelte";
import { clearKeys, type Offer, offers } from "./commandbox";
import { ghost } from "./ghost";
import type { ShellIntegration } from "./integration";
import { prefs } from "./prefs.svelte";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  term: Terminal;
  shell: ShellIntegration;
  assist: Assist;
  /** Ctrl+R: every past command. */
  onhistory: () => void;
}

let { session, term, shell, assist, onhistory }: Props = $props();

/** Commands that take longer than this get the keyboard, for what they may ask. */
const QUICK_MS = 250;
const ID = $props.id();

let text = $state("");
let input = $state<HTMLTextAreaElement>();
let open = $state(false);
/** The row chosen in the list; -1 is the line itself. */
let at = $state(-1);
/** The box sent the running command: the keyboard comes back here after it. */
let back = false;
/** A command has been running for a while. */
let busy = $state(false);

const known = $derived(open || text ? memory.known(session) : null);
const list = $derived<Offer[]>(open && known ? offers(text, known) : []);
const rest = $derived(
  prefs.current.suggest && known && !text.includes("\n") ? ghost(text, session.cwd, known) : "",
);
const shellId = $derived(session.target.kind === "local" ? session.target.shellId : null);
const place = $derived(session.target.kind === "local" ? "this computer" : session.label);

export const focus = () => input?.focus({ preventScroll: true });
export const focused = () => !!input && document.activeElement === input;
/** Take text in at the cursor, as if it was typed. */
export function insert(more: string) {
  if (!input) return;
  input.setRangeText(more.replace(/\r\n?/g, "\n"), input.selectionStart, input.selectionEnd, "end");
  text = input.value;
}

$effect(() => {
  if (session.running === null) {
    const typing = term.textarea === document.activeElement;
    const was = back;
    back = false;
    busy = false;
    // Once the box is there again.
    if (was && typing) void tick().then(focus);
    return;
  }
  const timer = setTimeout(() => {
    const mine = focused();
    busy = true;
    if (mine) term.focus();
  }, QUICK_MS);
  return () => clearTimeout(timer);
});

// A full-screen program hides the box: its keys are the program's.
$effect(() => {
  if (session.fullScreen && back) term.focus();
});

function close() {
  open = false;
  at = -1;
}

function send(line: string) {
  const command = line.replace(/\s+$/, "");
  close();
  const go = () => {
    // A line begun in the terminal itself would run into this one.
    const begun = shell.line();
    if (begun.exact && begun.text) term.input(clearKeys(shellId));
    back = true;
    text = "";
    term.scrollToBottom();
    if (command.includes("\n")) {
      term.paste(command);
      term.input("\r");
    } else term.input(`${command}\r`);
  };
  if (!assist.asks(command, go)) go();
}

/** The shell finishes the word itself: hand it the line, and the keyboard. */
function complete() {
  const line = text;
  // The keyboard stays there, also when an earlier command ends now.
  back = false;
  text = "";
  close();
  term.focus();
  term.input(`${line}\t`);
}

function take(o: Offer) {
  text = o.command;
  close();
  focus();
}

function onkeydown(e: KeyboardEvent) {
  if (e.isComposing) return;
  const plain = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
  const ctrl = e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey;
  const end = !!input && input.selectionStart === text.length && input.selectionEnd === text.length;
  const one = !text.includes("\n");
  const chosen = list[at];
  if (e.key === "Enter" && plain) send(chosen?.command ?? text);
  else if (e.key === "Tab" && plain) {
    if (chosen) take(chosen);
    else if (rest) text += rest;
    else if (text.trim()) complete();
    else return;
  } else if (rest && end && plain && (e.key === "ArrowRight" || e.key === "End")) text += rest;
  else if (e.key === "ArrowUp" && plain && one) {
    if (!open) open = true;
    at = Math.min(at + 1, Math.max(0, list.length - 1));
  } else if (e.key === "ArrowDown" && plain && one && open) {
    if (at < 0) return;
    at -= 1;
    if (at < 0 && !text) open = false;
  } else if (e.key === "Escape" && plain) {
    if (open) close();
    else if (text) text = "";
    else term.focus();
  } else if (ctrl && e.key === "c" && input?.selectionStart === input?.selectionEnd) {
    if (text) text = "";
    else term.input("\x03");
  } else if (ctrl && e.key === "d" && !text) term.input("\x04");
  else if (ctrl && e.key === "l") term.input("\x0c");
  else if (ctrl && e.key === "r") onhistory();
  else return;
  e.preventDefault();
  e.stopPropagation();
}
</script>

<!-- A full-screen program has the whole pane; the box comes back as it was. -->
<div class="dock" hidden={session.fullScreen}>
  {#if busy}
    <div class="box busy" role="status" in:appear={{ y: 0, duration: 160 }}>
      <span class="spin" aria-hidden="true"></span>
      <code class="what" title={session.running}>{session.running || "Running"}</code>
      <button type="button" class="btn-secondary btn-sm" title="Ctrl+C" onclick={() => { term.input("\x03"); term.focus(); }}><Stop size={16} />Stop</button>
    </div>
  {:else}
    <div class="box">
      {#if open && list.length}
        <ul id="{ID}-list" role="listbox" aria-label="Commands you ran or saved" in:rise={{ y: 6, duration: 130 }} out:sink={{ y: 4, duration: 90 }}>
          {#each list as o, i (o.command)}
            <!-- The keyboard stays in the box: aria-activedescendant points at the row. -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <li id="{ID}-{i}" role="option" aria-selected={i === at} onmousedown={(e) => e.preventDefault()} onclick={() => take(o)}>
              {#if o.from === "saved"}<BookmarkSimple size={18} />{:else}<ClockCounterClockwise size={18} />{/if}
              <code>{o.command}</code>
            </li>
          {/each}
        </ul>
      {/if}
      <div class="line">
        {#if rest && !open}<span class="rest" aria-hidden="true"><i>{text}</i>{rest}<kbd>Tab</kbd></span>{/if}
        <textarea
          bind:this={input}
          bind:value={text}
          rows="1"
          placeholder="Type a command for {place}"
          aria-label="Command for {place}"
          role="combobox"
          aria-expanded={open && list.length > 0}
          aria-controls="{ID}-list"
          aria-autocomplete="both"
          aria-activedescendant={at >= 0 ? `${ID}-${at}` : undefined}
          spellcheck="false"
          autocomplete="off"
          autocapitalize="off"
          {onkeydown}
          oninput={() => {
            at = -1;
            if (open && !text) open = false;
          }}
          onblur={close}
        ></textarea>
      </div>
      <button type="button" class="round" aria-label="Commands you ran" title="Commands you ran (↑)" aria-expanded={open} onmousedown={(e) => e.preventDefault()} onclick={() => { open = !open; at = -1; focus(); }}><ClockCounterClockwise size={20} /></button>
      <button type="button" class="go" aria-label="Run" title="Run (Enter)" disabled={!text.trim()} onmousedown={(e) => e.preventDefault()} onclick={() => send(text)}><ArrowUp size={20} /></button>
    </div>
  {/if}
</div>

<style>
  /* The room is fixed, so the terminal keeps its size; a longer command grows over it. */
  .dock {
    position: relative;
    flex-shrink: 0;
    height: 80px;
  }
  .dock[hidden] {
    display: none;
  }
  .box {
    position: absolute;
    right: 20px;
    bottom: 16px;
    left: 6px;
    z-index: 8;
    display: flex;
    gap: 4px;
    align-items: flex-end;
    min-height: 56px;
    padding: 7px 7px 7px 22px;
    background: var(--surface-3);
    border-radius: 28px;
    box-shadow: var(--shadow-pop);
    transition: box-shadow var(--dur) var(--ease-out);
  }
  .box:focus-within:not(.busy) {
    box-shadow:
      0 0 0 2px var(--accent),
      0 0 0 6px color-mix(in oklab, var(--accent) 16%, transparent);
  }
  .busy {
    gap: 14px;
    align-items: center;
    background: var(--surface-2);
    box-shadow: none;
  }
  .busy .btn-sm {
    margin-right: 5px;
  }
  .what {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .line {
    position: relative;
    display: grid;
    flex: 1;
    align-self: center;
    min-width: 0;
    padding: 0;
    min-height: 0;
  }
  .line::before {
    display: none;
  }
  .line:hover {
    background: none;
  }
  textarea,
  .rest,
  code {
    font: 15px / 22px var(--font-mono);
  }
  textarea {
    width: 100%;
    max-height: 132px;
    padding: 0;
    color: var(--text);
    resize: none;
    background: none;
    outline: none;
    field-sizing: content;
    user-select: text;
  }
  textarea::placeholder {
    font-family: var(--font-ui);
    color: var(--text-muted);
  }
  .rest {
    position: absolute;
    inset: 0;
    overflow: hidden;
    color: var(--text-faint);
    white-space: pre;
    pointer-events: none;
  }
  .rest i {
    visibility: hidden;
  }
  .rest kbd {
    padding: 1px 7px;
    margin-left: 10px;
    font: 14px / 18px var(--font-ui);
    background: var(--surface-4);
    border-radius: 6px;
  }
  .go {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 42px;
    height: 42px;
    color: var(--primary-fg);
    background: var(--primary);
    border-radius: 50%;
    transition:
      opacity var(--dur) var(--ease-out),
      transform var(--dur-instant) var(--ease-out);
  }
  .go:hover {
    opacity: 0.88;
  }
  .go:active {
    transform: scale(0.93);
  }
  .go:disabled {
    color: var(--text-muted);
    background: var(--surface-4);
  }
  ul {
    position: absolute;
    right: 0;
    bottom: calc(100% + 12px);
    left: 0;
    display: flex;
    /* The best one is next to the box. */
    flex-direction: column-reverse;
    padding: 8px;
    background: var(--surface-3);
    border-radius: 24px;
    box-shadow: var(--shadow-pop);
  }
  li {
    display: flex;
    gap: 14px;
    align-items: center;
    min-height: 44px;
    padding: 0 14px;
    color: var(--text-muted);
    cursor: default;
    border-radius: 16px;
  }
  li:hover {
    background: var(--surface-2);
  }
  li[aria-selected="true"] {
    background: var(--surface-4);
  }
  li code {
    overflow: hidden;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li :global(svg) {
    flex-shrink: 0;
  }
  .spin {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border: 2px solid var(--surface-4);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: box-spin 800ms linear infinite;
  }
  @keyframes box-spin {
    to {
      rotate: 1turn;
    }
  }
  :global(:root:not([data-motion="full"])) .spin {
    animation-duration: 2.4s;
  }
</style>
