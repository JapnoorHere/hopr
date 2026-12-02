<script lang="ts">
import { offerFocus } from "$lib/focus";
import type { AuthPrompt } from "$lib/ipc";
import { shake } from "$lib/motion";
import PasswordInput from "$lib/ui/PasswordInput.svelte";

interface Props {
  prompt: AuthPrompt;
  /** Its pane is the one in use. */
  front: boolean;
  onanswer: (responses: string[] | null, remember: boolean) => void;
}

let { prompt, front, onanswer }: Props = $props();

// The card is re-created per prompt ({#key} in TerminalPane), so the initial value is enough.
// svelte-ignore state_referenced_locally
let values = $state<string[]>(prompt.fields.map(() => ""));
let remember = $state(false);

/** A prompt that comes back after a wrong answer ("That password didn't work…") shakes once. */
function retried(node: HTMLElement) {
  if (/incorrect|didn't work|try again|denied|wrong/i.test(prompt.instructions)) {
    requestAnimationFrame(() => shake(node, 7));
  }
}

function submit(e: SubmitEvent) {
  e.preventDefault();
  const responses = values;
  values = prompt.fields.map(() => "");
  onanswer(responses, remember);
}
</script>

<form onsubmit={submit} aria-label={prompt.title} use:retried>
  <div>
    <h2>{prompt.title}</h2>
    {#if prompt.instructions}<p class="say whitespace-pre-line">{prompt.instructions}</p>{/if}
  </div>
  {#each prompt.fields as field, i (i)}
    <label class="field">
      <span class="text-muted">{field.label.replace(/:\s*$/, "")}</span>
      {#if field.echo}
        <input class="input" type="text" bind:value={values[i]} autocomplete="off" spellcheck="false" {@attach front && i === 0 && offerFocus} />
      {:else}
        <PasswordInput bind:value={values[i]} autocomplete="off" autofocus={front && i === 0} />
      {/if}
    </label>
  {/each}
  {#if prompt.canRemember}
    <label class="check">
      <input type="checkbox" bind:checked={remember} />
      Remember it in the vault
    </label>
  {/if}
  <div class="do">
    <button type="button" class="btn-secondary" onclick={() => onanswer(null, false)}>Cancel</button>
    <button type="submit" class="btn-primary">Continue</button>
  </div>
</form>

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: min(380px, 100%);
  }
  .say {
    margin-inline: auto;
  }
  .do {
    margin-top: 4px;
  }
</style>
