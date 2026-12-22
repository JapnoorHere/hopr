<script lang="ts">
/** The keys you log in with, and the servers you trust. */
import { Plus } from "phosphor-svelte";
import { tick, untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import PagePanel from "$features/shell/PagePanel.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { flash } from "$lib/motion";
import Segmented from "$lib/ui/Segmented.svelte";
import { toast } from "$lib/ui/toast.svelte";
import CreateKey from "./CreateKey.svelte";
import ImportKey from "./ImportKey.svelte";
import KeyRow from "./KeyRow.svelte";
import TrustedServers from "./TrustedServers.svelte";

let view = $state<"keys" | "servers">("keys");
let dialog = $state<"create" | "import" | null>(null);

// Asked for from the host editor: its dialog opens straight away.
$effect(() => {
  const intent = shell.keysIntent;
  if (intent === "list") return;
  dialog = intent === "generate" ? "create" : "import";
  shell.keysIntent = "list";
});
$effect(() => {
  untrack(() => void library.refresh());
});

/** A key arrived. The host editor that asked for it gets it selected. */
async function added(label: string, id: string) {
  dialog = null;
  library.addedKeyId = id;
  await library.refresh();
  if (shell.overEditor) {
    toast.success(`Key “${label}” added and selected`);
    return shell.close();
  }
  toast.success(`Key “${label}” added`);
  view = "keys";
  await tick();
  const row = document.querySelector(`[data-key-id="${id}"]`);
  row?.scrollIntoView({ block: "nearest" });
  flash(row);
}

function cancel() {
  dialog = null;
  if (shell.overEditor) shell.close();
}
</script>

<PagePanel title="Keys" about="Log in without a password, and know which servers you trust.">
  {#snippet actions()}
    <button type="button" class="btn-secondary" onclick={() => (dialog = "import")}>Import key</button>
    <button type="button" class="btn-primary" onclick={() => (dialog = "create")}><Plus size={15} /> Create key</button>
  {/snippet}

  <div class="keys">
    <div class="tabs">
      <Segmented label="Show" options={[{ id: "keys", label: "Your keys" }, { id: "servers", label: "Trusted servers" }]} value={view} onchange={(v) => (view = v)} />
    </div>
    {#if view === "servers"}
      <TrustedServers />
    {:else if library.keys.length}
      <ul>
        {#each library.keys as k (k.id)}<KeyRow key={k} />{/each}
      </ul>
    {:else}
      <div class="none">
        <h2>Stop typing passwords</h2>
        <p>
          Create a key, then install it on a server. Hopr keeps the private half in your vault; the server only gets the
          public half.
        </p>
        <button type="button" class="btn-primary" onclick={() => (dialog = "create")}>Create key</button>
      </div>
    {/if}
  </div>
</PagePanel>

{#if dialog === "create"}
  <CreateKey onadded={added} oncancel={cancel} />
{:else if dialog === "import"}
  <ImportKey onadded={added} oncancel={cancel} />
{/if}

<style>
  .keys {
    display: flex;
    flex-direction: column;
    gap: 14px;
    font-size: 13px;
    color: var(--text-muted);
    container: keys / inline-size;
  }
  .tabs {
    width: min(300px, 100%);
  }
  ul {
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .none {
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    max-width: 420px;
    padding: 40px 0;
    margin: 0 auto;
    line-height: 1.5;
    text-align: center;
  }
  .none h2 {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }
  .none button {
    margin-top: 6px;
  }
</style>
