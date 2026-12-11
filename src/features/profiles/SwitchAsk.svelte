<script lang="ts">
/** Before switching with terminals open: keep them and open a second window, or close them. */
import { sessions } from "$features/terminal/session.svelte";
import { vault } from "$features/vault/vault.svelte";
import type { Profile } from "$lib/ipc";
import { appear } from "$lib/motion";
import { profileName, profiles } from "./profiles.svelte";

let {
  profile,
  onconfirm,
  ondone,
}: {
  profile: Profile;
  /** Close what is open and switch this window. */
  onconfirm: () => void;
  /** Cancelled, or opened in its own window. */
  ondone: () => void;
} = $props();

const NAMED = 3;
/** Locked, what runs isn't named: the screen is for anyone passing by. */
const names = $derived(sessions.list.map((s) => s.label));
const list = $derived(
  !vault.open
    ? `${names.length} terminal${names.length === 1 ? "" : "s"} still running`
    : names.length <= NAMED
      ? names.join(", ")
      : `${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more`,
);

async function apart() {
  if (await profiles.openWindow(profile.id)) ondone();
}
</script>

<div class="frame"><div class="ask" role="alertdialog" aria-label="Switch profile" in:appear={{ y: -2, duration: 140 }}>
  <p>Switching this window to {profileName(profile)} closes <b>{list}</b>.</p>
  <div class="actions">
    <button type="button" class="btn-ghost" onclick={ondone}>Cancel</button>
    <button type="button" class="btn-secondary" onclick={onconfirm}>Close {names.length === 1 ? "it" : "them"} and switch</button>
    <button type="button" class="btn-primary" onclick={apart}>Open in a new window</button>
  </div>
</div></div>

<style>
  .frame {
    container-type: inline-size;
  }
  .ask {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 12px 12px 12px 20px;
    font-size: 14px;
    color: var(--text-muted);
    background: color-mix(in oklab, var(--warning) 10%, transparent);
    border-radius: var(--radius-lg);
  }
  p {
    flex: 1 1 200px;
    min-width: 0;
  }
  b {
    font-weight: 400;
    color: var(--text);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-left: auto;
  }
  /* In the profile menu: one under the other, the safe choice first. */
  @container (max-width: 380px) {
    .ask {
      padding: 10px;
    }
    .actions {
      flex-direction: column-reverse;
      width: 100%;
    }
    .actions button {
      justify-content: center;
      width: 100%;
    }
  }
</style>
