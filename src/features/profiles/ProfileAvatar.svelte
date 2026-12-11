<script lang="ts">
import type { Profile } from "$lib/ipc";
import { initials } from "./initials";
import { profiles } from "./profiles.svelte";

/** A profile's round picture: its initials in a thin ring (see avatar.css). */
let { profile, size = 28 }: { profile: Profile; size?: number } = $props();

const text = $derived(initials(profile, profiles.list));
</script>

<span
  class="avatar"
  style:--av-size="{size}px"
  aria-hidden="true"
>
  {text}
</span>

