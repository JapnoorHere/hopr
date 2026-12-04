<script lang="ts">
/** Something wants to be saved, and there is no vault yet: make one here and carry on. */
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import VaultForm from "./VaultForm.svelte";
import { vault } from "./vault.svelte";

let { oncancel }: { oncancel: () => void } = $props();

/** Once it exists there is nothing to cancel: the recovery key must be seen first. */
function close() {
  if (!vault.unlocked) oncancel();
}
</script>

<Modal label="Create a vault" onclose={close} layer={60}>
  <div class="dialog" in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    {#if !vault.unlocked}
      <h2>This needs a vault</h2>
      <p>Servers, keys and history are kept encrypted. Choose the password that opens them; your terminals stay as they are.</p>
    {/if}
    <VaultForm ondone={() => vault.endGuest()} other={{ label: "Not now", run: oncancel }} />
  </div>
</Modal>

<style>
  .dialog {
    width: min(520px, 100%);
    padding: 28px;
    background: var(--surface-3);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-pop);
  }
  h2 {
    font-size: 22px;
    color: var(--text);
  }
  h2 + p {
    margin: 8px 0 22px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
</style>
