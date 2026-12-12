<script lang="ts">
/** How a host is sorted and shown: group, tags, environment, terminal theme, notes. */

import { TERMINAL_CHOICES } from "$lib/design/themes";
import { takeFocus } from "$lib/focus";
import type { Environment } from "$lib/ipc";
import { expand } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import Segmented, { type SegmentOption } from "$lib/ui/Segmented.svelte";
import { type HostForm, NEW_GROUP } from "./hostform.svelte";
import { library } from "./library.svelte";

let { form: f }: { form: HostForm } = $props();

const ENVS: SegmentOption<Environment>[] = [
  { id: "none", label: "None" },
  { id: "dev", label: "Dev" },
  { id: "staging", label: "Staging" },
  { id: "prod", label: "Production", danger: true },
];

const typed = $derived(
  f.tags
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean),
);
/** Tags other hosts have, most used first, to add with a click. */
const more = $derived.by(() => {
  const uses = new Map<string, number>();
  for (const h of library.hosts) for (const t of h.tags) uses.set(t, (uses.get(t) ?? 0) + 1);
  return [...uses]
    .filter(([t]) => !typed.includes(t))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([t]) => t);
});
</script>

<div class="field">
  <label class="field">
    <span class="label">Group</span>
    <select class="input" bind:value={f.groupId}>
      <option value="">No group</option>
      {#each library.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
      <option value={NEW_GROUP}>New group…</option>
    </select>
  </label>
  {#if f.groupId === NEW_GROUP}
    <input
      transition:expand
      class="input"
      bind:value={f.newGroup}
      placeholder="Group name"
      aria-label="New group name"
      {@attach takeFocus}
      aria-invalid={!!f.errors.newGroup}
      oninput={f.fix("newGroup")}
    />
    <FieldError message={f.errors.newGroup} />
  {/if}
</div>
<div class="field">
  <label class="field">
    <span class="label">Tags</span>
    <input class="input" bind:value={f.tags} placeholder="db, eu-west" spellcheck="false" autocomplete="off" />
  </label>
  {#if more.length}
    <div class="flex flex-wrap gap-1.5">
      {#each more as t (t)}
        <button type="button" class="tag" onclick={() => (f.tags = [...typed, t].join(", "))}>+ {t}</button>
      {/each}
    </div>
  {/if}
</div>
<div class="field">
  <span class="label">Environment</span>
  <Segmented label="Environment" options={ENVS} value={f.environment} onchange={(e) => (f.environment = e)} />
  <span class="hint">Production gets a red edge everywhere, and Hopsh asks before risky pastes.</span>
</div>
<label class="field">
  <span class="label">Terminal colours</span>
  <select class="input" bind:value={f.theme}>
    <option value="">Same as Hopsh</option>
    {#each TERMINAL_CHOICES as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
  </select>
</label>
<label class="field">
  <span class="label">Notes</span>
  <textarea class="input prose" bind:value={f.notes} rows="3" aria-invalid={!!f.errors.notes} oninput={f.fix("notes")}></textarea>
  <FieldError message={f.errors.notes} />
</label>
<label class="check"><input type="checkbox" bind:checked={f.favorite} /> Show in Favourites</label>

<style>
  .label {
    font-size: 14px;
    color: var(--text-muted);
  }
  .hint {
    font-size: 14px;
    color: var(--text-muted);
  }
  .prose {
    font-family: inherit;
    font-size: 14px;
  }
  .tag {
    height: 22px;
    padding: 0 8px;
    font-size: 14px;
    color: var(--text-muted);
    border: 1px dashed var(--border-control);
    border-radius: 8px;
  }
  .tag:hover {
    color: var(--text);
    border-style: solid;
  }
</style>
