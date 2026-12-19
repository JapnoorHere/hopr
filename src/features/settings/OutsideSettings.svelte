<script lang="ts">
/** Opening Hopr from Explorer and from other terminals (Windows, this user only). */
import { wrap } from "$features/vault/vault.svelte";
import { commands, inTauri, type Outside } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";

let now = $state<Outside | null>(null);

async function read() {
  now = await commands.outsideGet();
}
$effect(() => {
  if (inTauri) void read();
});

async function set(what: "explorer" | "command", e: Event) {
  const on = (e.currentTarget as HTMLInputElement).checked;
  const change = what === "explorer" ? commands.outsideSetExplorer : commands.outsideSetCommand;
  const res = wrap(await change(on));
  if (!res.ok) toast.error(res.error.message);
  await read();
}
</script>

{#if now?.supported}
  <div class="flex flex-col gap-3">
    <h3 class="section-label text-faint">Open Hopr from anywhere</h3>
    <label class="check">
      <input type="checkbox" checked={now.explorer} onchange={(e) => set("explorer", e)} />
      “Open in Hopr” when you right-click a folder in Explorer
    </label>
    <p class="-mt-1 pl-6 text-xs text-muted">On Windows 11 it is under “Show more options”.</p>
    <label class="check">
      <input type="checkbox" checked={now.command} onchange={(e) => set("command", e)} />
      A <code class="font-mono">hopr</code> command in other terminals
    </label>
    <p class="-mt-1 pl-6 text-xs text-muted">
      <code class="font-mono">hopr .</code> opens this folder, <code class="font-mono">hopr ssh web-01</code> connects to a saved host.
    </p>
  </div>
{/if}
