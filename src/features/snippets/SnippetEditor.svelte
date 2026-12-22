<script lang="ts">
/** One snippet: its command, what it asks for and how it runs. Edits wait as a draft. */
import { Copy, DotsThree, Play, Plus, Trash } from "phosphor-svelte";
import { tick } from "svelte";
import type { RunMode, SnippetInput } from "$lib/ipc";
import ContextItem from "$lib/ui/ContextItem.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import Kbd from "$lib/ui/Kbd.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import CommandText from "./CommandText.svelte";
import { snippets } from "./snippets.svelte";
import { fields, secretsIn } from "./template";

let { id, onsecrets }: { id: string; onsecrets: () => void } = $props();

const MODES: { id: RunMode; label: string }[] = [
  { id: "paste_enter", label: "Run it" },
  { id: "paste", label: "Only type it" },
  { id: "confirm", label: "Ask first" },
];

const saved = $derived(snippets.list.find((s) => s.id === id));
const now = $derived<SnippetInput>(
  snippets.drafts[id] ??
    saved ?? { name: "", folder: "", tags: [], description: "", body: "", runMode: "paste_enter" },
);
const dirty = $derived(id === "new" || !!snippets.drafts[id]);
const asks = $derived(fields(now.body));
const missing = $derived(secretsIn(now.body).filter((n) => !snippets.secrets.includes(n)));
const folders = $derived([...new Set(snippets.list.map((s) => s.folder).filter(Boolean))]);

let errors = $state<FieldErrors<"name" | "body" | "form">>({});
let form = $state<HTMLFormElement>();
let area = $state<HTMLTextAreaElement>();
let insertOpen = $state(false);
let moreOpen = $state(false);
/** Kept as typed, so a comma doesn't vanish while typing. */
let tagText = $state<string | null>(null);

/** Editing back to what is saved is no edit. */
function edit(change: Partial<SnippetInput>) {
  const { name, folder, tags, description, body, runMode } = { ...now, ...change };
  const next = { name, folder, tags, description, body, runMode };
  const same =
    saved &&
    (Object.keys(next) as (keyof SnippetInput)[]).every(
      (k) => String(next[k]) === String(saved[k]),
    );
  if (same) delete snippets.drafts[id];
  else snippets.drafts[id] = next;
}

async function insert(text: string, from: number, to: number) {
  insertOpen = false;
  const at = area?.selectionStart ?? now.body.length;
  const end = area?.selectionEnd ?? at;
  edit({ body: now.body.slice(0, at) + text + now.body.slice(end) });
  await tick();
  area?.focus();
  area?.setSelectionRange(at + from, at + to);
}

async function save(e?: Event) {
  e?.preventDefault();
  if (!dirty) return;
  errors = {};
  if (!now.name.trim()) errors.name = "Give it a name";
  if (!now.body.trim()) errors.body = "Write the command to run";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  const failed = await snippets.save(id === "new" ? null : id, $state.snapshot(now));
  if (failed) errors.form = failed;
  else tagText = null;
}

function discard() {
  delete snippets.drafts[id];
  tagText = null;
  errors = {};
  if (id === "new") snippets.editing = null;
}

function onkeydown(e: KeyboardEvent) {
  if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") {
    e.preventDefault();
    e.stopPropagation();
    void save();
  }
}

$effect(() => {
  // A new one is waiting for its name.
  if (id === "new") form?.querySelector<HTMLElement>(".title")?.focus();
});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form onsubmit={save} {onkeydown} aria-label="Snippet editor" novalidate autocomplete="off" bind:this={form}>
  <div class="top">
    <input class="title" value={now.name} placeholder="Name this snippet" maxlength="120" aria-label="Snippet name" aria-invalid={!!errors.name} oninput={(e) => (edit({ name: e.currentTarget.value }), (errors.name = undefined))} />
    {#if saved}
      <button type="button" class="btn-secondary" onclick={() => snippets.run({ ...saved, ...$state.snapshot(now) })}><Play size={13} weight="fill" /> Run</button>
      <Menu label="More for this snippet" open={moreOpen} onopenchange={(o) => (moreOpen = o)} floating>
        {#snippet trigger(props)}
          <button type="button" class="icon" aria-label="More for {saved.name}" {...props}><DotsThree size={18} weight="bold" /></button>
        {/snippet}
        <ContextItem label="Run in…" icon={Play} onselect={() => snippets.run(saved, undefined, true)} />
        <ContextItem label="Duplicate" icon={Copy} onselect={() => snippets.newFrom("", { ...$state.snapshot(now), name: `${now.name} (copy)` })} />
        <hr class="menu-sep" />
        <ContextItem label="Delete" icon={Trash} danger onselect={() => snippets.remove(saved.id)} />
      </Menu>
    {/if}
  </div>
  <FieldError message={errors.name} />

  <div class="part">
    <div class="head">
      <span class="name">Command</span>
      <Menu label="Add to the command" open={insertOpen} onopenchange={(o) => (insertOpen = o)} width="250px" floating>
        {#snippet trigger(props)}
          <button type="button" class="add" {...props}><Plus size={13} /> Add a blank</button>
        {/snippet}
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{name}}", 2, 6)}>Text to fill in</button>
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{name:value}}", 2, 12)}>Text with a usual value</button>
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{name:one|two}}", 2, 14)}>A choice from a list</button>
        <hr class="menu-sep" />
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{host}}", 8, 8)}>Address of the host</button>
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{user}}", 8, 8)}>User on the host</button>
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{date}}", 8, 8)}>Today's date</button>
        <button type="button" role="menuitem" class="menu-item" onclick={() => insert("{{clipboard}}", 13, 13)}>What is on the clipboard</button>
        <hr class="menu-sep" />
        {#each snippets.secrets as n (n)}
          <button type="button" role="menuitem" class="menu-item" onclick={() => insert(`{{secret:${n}}}`, n.length + 11, n.length + 11)}>Secret: {n}</button>
        {/each}
        <button type="button" role="menuitem" class="menu-item" onclick={onsecrets}>Manage secrets…</button>
      </Menu>
    </div>
    <!-- The text area is see-through: the coloured copy under it is what you read. -->
    <div class="code" class:invalid={!!errors.body}>
      <pre aria-hidden="true"><CommandText body={now.body} />{"\n"}</pre>
      <textarea bind:this={area} value={now.body} placeholder={"systemctl restart {{service:nginx}}"} aria-label="Snippet body" aria-invalid={!!errors.body} spellcheck="false" oninput={(e) => (edit({ body: e.currentTarget.value }), (errors.body = undefined))}></textarea>
    </div>
    <FieldError message={errors.body} />
    {#if missing.length}
      <p class="warn" role="note">
        There is no secret called {missing.join(", ")} yet. <button type="button" class="link" onclick={onsecrets}>Add it</button>
      </p>
    {:else if asks.length}
      <p>Asks for {#each asks as f, i (f.key)}{i ? (i === asks.length - 1 ? " and " : ", ") : ""}<b>{f.label}</b>{#if f.kind === "choice"}{` (${f.options.join(", ")})`}{:else if f.default}{` (usually ${f.default})`}{/if}{/each} when you run it.</p>
    {/if}
  </div>

  <label class="part">
    <span class="name">What it does <em>optional</em></span>
    <input class="input" value={now.description} aria-label="Snippet description" oninput={(e) => edit({ description: e.currentTarget.value })} />
  </label>
  <div class="two">
    <label class="part">
      <span class="name">Folder <em>optional</em></span>
      <input class="input" value={now.folder} placeholder="Ops/Postgres" list="hopr-snippet-folders" aria-label="Snippet folder" oninput={(e) => edit({ folder: e.currentTarget.value })} />
      <datalist id="hopr-snippet-folders">{#each folders as f (f)}<option value={f}></option>{/each}</datalist>
    </label>
    <label class="part">
      <span class="name">Tags <em>optional</em></span>
      <input
        class="input"
        value={tagText ?? now.tags.join(", ")}
        placeholder="database, daily"
        aria-label="Snippet tags"
        oninput={(e) => {
          tagText = e.currentTarget.value;
          edit({ tags: tagText.split(",").map((t) => t.trim()).filter(Boolean) });
        }}
      />
    </label>
  </div>
  <div class="part">
    <span class="name">When you choose it</span>
    <Segmented label="When you choose it" options={MODES} value={now.runMode} onchange={(runMode) => edit({ runMode })} />
  </div>
  <FieldError message={errors.form} />
  {#if dirty}
    <footer>
      <span class="hint"><Kbd keys="Ctrl+S" /></span>
      <button type="button" class="btn-ghost" onclick={discard}>{id === "new" ? "Cancel" : "Undo changes"}</button>
      <button type="submit" class="btn-primary">Save</button>
    </footer>
  {/if}
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    max-width: 680px;
  }
  .top,
  .head {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .title {
    flex: 1;
    min-width: 0;
    height: 34px;
    padding: 0 8px;
    margin-left: -8px;
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
  }
  .title:hover {
    border-color: var(--border);
  }
  .title:focus {
    border-color: var(--accent);
    outline: none;
  }
  .title[aria-invalid="true"] {
    border-color: var(--danger);
  }
  .icon {
    display: grid;
    width: 32px;
    height: 32px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    place-items: center;
  }
  .icon:hover {
    color: var(--text);
    background: var(--surface-3);
  }
  .part {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .name {
    flex: 1;
    font-weight: 500;
    color: var(--text);
  }
  .name em {
    font-style: normal;
    font-weight: 400;
    color: var(--text-muted);
  }
  .add {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
    color: var(--accent);
    border-radius: var(--radius-sm);
  }
  .add:hover {
    background: var(--surface-2);
  }
  .code {
    position: relative;
    min-height: 92px;
    background: var(--bg);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
  }
  .code:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .code.invalid {
    border-color: var(--danger);
  }
  pre,
  textarea {
    padding: 10px 12px;
    font-family: var(--font-mono);
    font-size: 13px;
    font-variant-ligatures: none;
    line-height: 1.6;
    letter-spacing: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    tab-size: 4;
  }
  pre {
    min-height: 90px;
    color: var(--text);
    pointer-events: none;
  }
  textarea {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    color: transparent;
    resize: none;
    caret-color: var(--text);
    background: transparent;
    border: 0;
    outline: none;
  }
  textarea::placeholder {
    color: var(--text-muted);
  }
  textarea::selection {
    background: color-mix(in oklab, var(--accent) 35%, transparent);
  }
  p b {
    font-weight: 500;
    color: var(--text);
  }
  .warn {
    color: var(--warning);
  }
  .link {
    color: var(--accent);
  }
  .two {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
  }
  footer {
    position: sticky;
    bottom: 0;
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-end;
    padding: 12px 0;
    background: var(--bg);
    border-top: 1px solid var(--border);
  }
  .hint {
    margin-right: auto;
  }
</style>
