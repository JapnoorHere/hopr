<script lang="ts">
/** Each shell on this computer: the default, where it starts, what it runs, its colours. */
import { open as pickFolder } from "@tauri-apps/plugin-dialog";
import { CaretRight } from "phosphor-svelte";
import { shellOptions } from "$features/terminal/shelloptions.svelte";
import { allShells } from "$features/workspace/shells";
import { THEMES, type ThemeId } from "$lib/design/themes";
import type { ShellProfile } from "$lib/ipc";

let shells = $state<ShellProfile[]>([]);
let open = $state<string | null>(null);
$effect(() => {
  void allShells().then((list) => {
    shells = list;
  });
});
const first = $derived(shellOptions.first ?? shells[0]?.id);

function summary(id: string): string {
  const o = shellOptions.of(id);
  const parts = [
    o.cwd && `Starts in ${o.cwd}`,
    o.command && `Runs ${o.command}`,
    o.theme && THEMES.find((t) => t.id === o.theme)?.name,
    o.hidden && "Hidden",
  ];
  return parts.filter(Boolean).join(" · ");
}

async function choose(id: string) {
  const dir = await pickFolder({ directory: true, title: "Start folder" });
  if (typeof dir === "string") shellOptions.update(id, { cwd: dir });
}
</script>

<ul class="list" aria-label="Shells">
  {#each shells as s (s.id)}
    {@const o = shellOptions.of(s.id)}
    <li>
      <button type="button" class="head" aria-expanded={open === s.id} onclick={() => (open = open === s.id ? null : s.id)}>
        <CaretRight size={12} class="shrink-0 text-muted transition-transform {open === s.id ? 'rotate-90' : ''}" />
        <span class="shrink-0 text-sm text-fg">{s.name}</span>
        {#if s.id === first}<span class="badge">Default</span>{/if}
        <span class="min-w-0 flex-1 truncate text-right text-xs text-muted">{summary(s.id)}</span>
      </button>
      {#if open === s.id}
        <div class="body">
          <div class="field">
            <label class="text-xs text-muted" for="shell-dir">Start folder</label>
            <div class="flex gap-2">
              <input id="shell-dir" class="input flex-1 font-mono text-xs" value={o.cwd} placeholder="Your home folder" spellcheck="false" onchange={(e) => shellOptions.update(s.id, { cwd: e.currentTarget.value.trim() })} />
              {#if !s.id.startsWith("wsl:")}
                <button type="button" class="btn-ghost" onclick={() => choose(s.id)}>Browse…</button>
              {/if}
            </div>
          </div>
          <label class="field">
            <span class="text-xs text-muted">Run when it opens</span>
            <input class="input font-mono text-xs" value={o.command} placeholder="Nothing, e.g. claude or npm run dev" spellcheck="false" onchange={(e) => shellOptions.update(s.id, { command: e.currentTarget.value.trim() })} />
          </label>
          <label class="field">
            <span class="text-xs text-muted">Colours</span>
            <select class="input" value={o.theme ?? ""} onchange={(e) => shellOptions.update(s.id, { theme: (e.currentTarget.value || null) as ThemeId | null })}>
              <option value="">Same as Hopr</option>
              {#each THEMES as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
            </select>
          </label>
          <div class="flex items-center justify-between gap-2">
            <label class="check">
              <input type="checkbox" checked={!o.hidden} disabled={s.id === first} onchange={(e) => shellOptions.update(s.id, { hidden: !e.currentTarget.checked })} />
              Show in menus
            </label>
            <button type="button" class="btn-ghost" disabled={s.id === first} onclick={() => { shellOptions.setFirst(s.id); shellOptions.update(s.id, { hidden: false }); }}>
              {s.id === first ? "Opens by default" : "Make default"}
            </button>
          </div>
        </div>
      {/if}
    </li>
  {:else}
    <li class="px-3 py-2 text-sm text-muted">No shells found on this computer.</li>
  {/each}
</ul>

<style>
  .list {
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .head {
    display: flex;
    width: 100%;
    height: 38px;
    align-items: center;
    gap: 10px;
    padding: 0 12px;
  }
  .head:hover {
    background: color-mix(in oklab, var(--text) 5%, transparent);
  }
  .badge {
    flex-shrink: 0;
    padding: 1px 6px;
    font-size: 11px;
    font-weight: 500;
    color: var(--accent);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-radius: 4px;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 4px 12px 14px 34px;
  }
</style>
