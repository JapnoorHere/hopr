<script lang="ts">
import type { Profile } from "$lib/ipc";
import { initials } from "./initials";
import { profiles } from "./profiles.svelte";

/** A profile's round avatar: its initials on the theme's main colour, like Hopr's logo. */
let { profile, size = 28 }: { profile: Profile; size?: number } = $props();

const text = $derived(initials(profile, profiles.list));
</script>

<span
  class="avatar"
  style:width="{size}px"
  style:height="{size}px"
  style:font-size="{Math.round(size * (text.length > 1 ? 0.38 : 0.44))}px"
  aria-hidden="true"
>
  {text}
</span>

<style>
  .avatar {
    display: inline-grid;
    flex-shrink: 0;
    place-items: center;
    font-weight: 600;
    line-height: 1;
    color: var(--primary-fg);
    background: var(--primary);
    border-radius: 999px;
    user-select: none;
  }
</style>
