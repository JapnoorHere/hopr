<script lang="ts">
/** Named values snippets use as `{{secret:name}}`. They can be replaced, never read back. */
import { Key, Trash } from "$lib/icons";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { snippets } from "./snippets.svelte";
import { secretsIn } from "./template";

let name = $state("");
let value = $state("");
let errors = $state<FieldErrors<"name" | "value">>({});
let form = $state<HTMLFormElement>();
let removing = $state<string | null>(null);

const replaces = $derived(snippets.secrets.includes(name.trim()));
const users = (n: string) => snippets.list.filter((s) => secretsIn(s.body).includes(n)).length;

async function add(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!name.trim()) errors.name = "Name it, such as db_password";
  if (!value) errors.value = "Enter the value";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  const failed = await snippets.setSecret(name.trim(), value);
  if (failed) {
    errors = { name: failed };
    return focusFirstInvalid(form);
  }
  name = "";
  value = "";
}
</script>

<div class="secrets">
  <p>A secret is typed straight into the terminal, so its value never shows here again and is never written in a saved command.</p>
  <form onsubmit={add} novalidate autocomplete="off" bind:this={form}>
    <div class="cell">
      <input class="input font-mono" bind:value={name} placeholder="db_password" aria-label="Secret name" spellcheck="false" aria-invalid={!!errors.name} oninput={() => (errors.name = undefined)} />
      <FieldError message={errors.name} />
    </div>
    <div class="cell">
      <PasswordInput icon="key" bind:value placeholder="Value" aria-label="Secret value" aria-invalid={!!errors.value} oninput={() => (errors.value = undefined)} />
      <FieldError message={errors.value} />
    </div>
    <button type="submit" class="btn-primary">{replaces ? "Replace" : "Add secret"}</button>
  </form>
  {#if snippets.secrets.length}
    <ul>
      {#each snippets.secrets as n (n)}
        {@const used = users(n)}
        <li>
          {#if removing === n}
            <ConfirmBar tone="danger" label="Delete secret {n}" confirmLabel="Delete" onconfirm={() => ((removing = null), snippets.removeSecret(n))} oncancel={() => (removing = null)}>
              Delete {n}? {used ? `${used} command${used === 1 ? " uses" : "s use"} it.` : "Its value can't be brought back."}
            </ConfirmBar>
          {:else}
            <Key size={18} />
            <code>{n}</code>
            <span class="used">{used ? `Used by ${used} command${used === 1 ? "" : "s"}` : "Not used yet"}</span>
            <button type="button" class="drop" aria-label="Delete secret {n}" onclick={() => (removing = n)}><Trash size={18} /></button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .secrets {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 680px;
  }
  form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: flex-start;
  }
  .cell {
    flex: 1 1 180px;
    min-width: 0;
  }
  ul {
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  li {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 52px;
    padding: 0 8px 0 14px;
  }
  li:has(:global([role="alertdialog"])) {
    padding: 4px;
  }
  li :global([role="alertdialog"]) {
    flex: 1;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    text-overflow: ellipsis;
  }
  .used {
    font-size: 14px;
  }
  .drop {
    display: grid;
    width: 30px;
    height: 36px;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    place-items: center;
  }
  .drop:hover {
    color: var(--danger);
    background: var(--surface-2);
  }
</style>
