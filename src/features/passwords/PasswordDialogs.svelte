<script lang="ts">
/** The dialogs that change how profiles open, wherever they were asked for; and the one offer to
 *  let a profile that was left out join the others. */
import { untrack } from "svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import { passwords } from "$features/vault/passwords.svelte";
import { vault } from "$features/vault/vault.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { isMainWindow } from "$lib/window";
import Join from "./Join.svelte";
import ToOne from "./ToOne.svelte";
import ToOwn from "./ToOwn.svelte";

const close = () => (passwords.changing = null);

$effect(() => {
  if (!isMainWindow || !vault.unlocked || !vault.status?.offerJoin) return;
  untrack(() => {
    const id = profiles.current;
    void vault.noJoin();
    toast.info(`${profileName(profiles.active)} still has its own password.`, {
      label: "Use the master password",
      run: () => (passwords.changing = { to: "join", id }),
    });
  });
});
</script>

{#if vault.unlocked && passwords.changing}
  {@const c = passwords.changing}
  {#if c.to === "one"}<ToOne onclose={close} />
  {:else if c.to === "own"}<ToOwn id={c.id} onclose={close} />
  {:else}<Join id={c.id} onclose={close} />{/if}
{/if}
