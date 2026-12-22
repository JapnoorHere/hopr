<script lang="ts">
/** Before switching with terminals open: which ones close, by name. */
import { sessions } from "$features/terminal/session.svelte";
import type { Profile } from "$lib/ipc";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import { profileName } from "./profiles.svelte";

let {
  profile,
  onconfirm,
  oncancel,
}: { profile: Profile; onconfirm: () => void; oncancel: () => void } = $props();

const NAMED = 3;
const names = $derived(sessions.list.map((s) => s.label));
const list = $derived(
  names.length <= NAMED
    ? names.join(", ")
    : `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more`,
);
</script>

<ConfirmBar label="Switch profile" confirmLabel="Close them and switch" {onconfirm} {oncancel}>
  Opening {profileName(profile)} closes what runs here: <b>{list}</b>.
</ConfirmBar>

<style>
  b {
    font-weight: 500;
    color: var(--text);
  }
</style>
