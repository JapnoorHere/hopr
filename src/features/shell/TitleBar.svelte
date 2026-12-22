<script lang="ts">
import ProfileSwitcher from "$features/profiles/ProfileSwitcher.svelte";
import { profiles } from "$features/profiles/profiles.svelte";
import { sessions } from "$features/terminal/session.svelte";
import TabStrip from "$features/terminal/TabStrip.svelte";
import { vault } from "$features/vault/vault.svelte";
import { fullscreen } from "$lib/fullscreen.svelte";
import HoprMark from "$lib/icons/HoprMark.svelte";
import WindowControls from "./WindowControls.svelte";

let {
  showFocusedLabel = false,
  acceptDrop = true,
  plain = false,
}: {
  showFocusedLabel?: boolean;
  acceptDrop?: boolean;
  /** Setting up: no tabs yet. */
  plain?: boolean;
} = $props();
</script>

<header
  class="frame flex h-11 shrink-0 items-stretch border-b border-border bg-surface-1"
  data-tauri-drag-region={fullscreen.on ? undefined : ""}
>
  <div class="grid w-14 shrink-0 place-items-center text-accent" data-tauri-drag-region={fullscreen.on ? undefined : ""}>
    <HoprMark size={20} />
  </div>
  <!-- The profile chip shows outside terminal mode (the hosts and lock screens), once there
       is more than one profile to switch between; Settings → Profiles adds the second. -->
  {#if !profiles.picking && profiles.list.length > 1 && (!vault.open || !sessions.activeTab)}<ProfileSwitcher />{/if}
  {#if vault.open && !plain}<TabStrip {acceptDrop} />{/if}
  <!-- The empty area right of the tabs doubles as the window drag region. -->
  <div class="min-w-20 flex-1" data-tauri-drag-region={fullscreen.on ? undefined : ""}></div>
  {#if showFocusedLabel && sessions.active}
    <span class="my-auto max-w-[22vw] shrink-0 truncate px-3 text-xs text-muted" title={sessions.active.label}>{sessions.active.label}</span>
  {/if}
  <WindowControls />
</header>
