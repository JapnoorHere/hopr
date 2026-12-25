<script lang="ts">
/** Everything you can do with one saved host: the items of its ⋯ menu and right-click menu. */
import {
  ArrowsClockwise,
  Copy,
  CopySimple,
  FolderOpen,
  Info,
  Key,
  PencilSimple,
  Power,
  Star,
  TerminalWindow,
  Trash,
} from "phosphor-svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands, type Host } from "$lib/ipc";
import ContextItem from "$lib/ui/ContextItem.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { sshCommand } from "./chain";
import { hostlist } from "./hostlist.svelte";
import { library } from "./library.svelte";

let { host: h, details = true }: { host: Host; details?: boolean } = $props();

async function copy(text: string, what: string) {
  await navigator.clipboard.writeText(text);
  library.flash(`${what} copied`);
}

async function duplicate() {
  const r = await library.duplicate(h);
  if (r.ok) library.flash(`Created “${r.data.label}”`);
  else library.flash(r.error.message, "error");
}

async function wake() {
  const r = wrap(await commands.hostWake(h.id));
  if (r.ok) library.flash(`Sent ${h.label} a wake-up packet. Starting can take a minute or two.`);
  else library.flash(r.error.message, "error");
}

async function remove() {
  const r = await library.remove([h.id]);
  if (!r.ok) toast.error(r.error.message);
}
</script>

<ContextItem label="Connect" icon={TerminalWindow} onselect={() => library.connect(h)} />
{#if h.protocol === "ssh"}
  <ContextItem label="Files" icon={FolderOpen} onselect={() => library.browse(h)} />
{/if}
{#if details}
  <ContextItem label="Details" icon={Info} onselect={() => (hostlist.viewing = h.id)} />
{/if}
<ContextItem label="Edit" icon={PencilSimple} keys="F2" onselect={() => (library.editing = h.id)} />
<ContextItem label="Duplicate" icon={CopySimple} onselect={duplicate} />
<ContextItem
  label={h.favorite ? "Remove from Favourites" : "Add to Favourites"}
  icon={Star}
  onselect={() => library.toggleFavorite(h)}
/>
<hr class="menu-sep" />
{#if h.protocol !== "serial"}
  <ContextItem label="Copy address" icon={Copy} onselect={() => copy(h.hostname, "Address")} />
  <ContextItem label="Copy as a command" onselect={() => copy(sshCommand(h, library.hosts), "Command")} />
{/if}
{#if h.hasPassword}
  <ContextItem label="Copy password" onselect={() => library.copyPassword(h)} />
{/if}
{#if h.protocol === "ssh"}
  <ContextItem label="Set up key login…" icon={Key} onselect={() => (library.deploying = { hostId: h.id, keyId: null })} />
{/if}
{#if h.protocol !== "serial"}
  {#if h.options.wakeMac}<ContextItem label="Wake up" icon={Power} onselect={wake} />{/if}
  <ContextItem label="Check again" icon={ArrowsClockwise} onselect={() => library.ping([h.id])} />
{/if}
<hr class="menu-sep" />
<ContextItem label="Delete" icon={Trash} keys="Delete" danger onselect={remove} />
