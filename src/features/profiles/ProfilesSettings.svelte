<script lang="ts">
/** Settings > Profiles: the same tiles as the picker, and what opens when Hopsh starts. */

import Choice from "$features/settings/ui/Choice.svelte";
import Group from "$features/settings/ui/Group.svelte";
import Row from "$features/settings/ui/Row.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { passwords } from "$features/vault/passwords.svelte";
import { Plus } from "$lib/icons";
import { commands, type Profile } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { isQuickWindow } from "$lib/window";
import ProfileDeleteDialog from "./ProfileDeleteDialog.svelte";
import ProfileDialog from "./ProfileDialog.svelte";
import ProfileTile from "./ProfileTile.svelte";
import { profileName, profiles } from "./profiles.svelte";
import SwitchAsk from "./SwitchAsk.svelte";

let editing = $state<Profile | null | "new">(null);
let deleting = $state<Profile | null>(null);
let asking = $state<Profile | null>(null);
let menuFor = $state<string | null>(null);

async function open(p: Profile, sure = false) {
  if (p.id === profiles.current) {
    editing = p;
    return;
  }
  if (isQuickWindow) return void commands.mainShow();
  if (!sure && sessions.sessionTabs.length > 0) {
    asking = p;
    return;
  }
  asking = null;
  const r = await profiles.open(p.id);
  if (!r.ok) toast.error(r.error.message);
}

$effect(() => void passwords.load());

const start = $derived(profiles.askAtStart ? "ask" : (profiles.always ?? "last"));
const starts = $derived([
  { value: "ask", label: "Ask me" },
  { value: "last", label: "The one used last" },
  ...profiles.list.map((p) => ({ value: p.id, label: profileName(p) })),
]);
function setStart(v: string) {
  void profiles.setStart(v === "ask", v === "ask" || v === "last" ? null : v);
}
</script>

<Group title="Your profiles" help="Each has its own servers, keys and history." plain>
  {#snippet tools()}
    <button type="button" class="btn-secondary" onclick={() => (editing = "new")}><Plus size={18} /> New profile</button>
  {/snippet}
  {#if asking}
    <div class="ask">
      <SwitchAsk profile={asking} onconfirm={() => asking && open(asking, true)} ondone={() => (asking = null)} />
    </div>
  {/if}
  <div class="tiles">
    {#each profiles.list as p (p.id)}
      <ProfileTile
        profile={p}
        menuOpen={menuFor === p.id}
        onmenu={(o) => (menuFor = o ? p.id : null)}
        onpick={() => open(p)}
        onedit={() => (editing = p)}
        ondelete={() => (deleting = p)}
      />
    {/each}
  </div>
</Group>

<Group>
  <Row label="How profiles open" help={passwords.one ? "One password for all" : "One password for each"}>
    <button type="button" class="btn-secondary" onclick={() => shell.openSettings("security")}>Change…</button>
  </Row>
  <Choice label="When Hopsh starts, open" help={profiles.list.length < 2 ? "With one profile there is nothing to ask." : undefined} name="Profile at start" value={start} options={starts} onchange={setStart} />
</Group>

{#if editing}
  <ProfileDialog profile={editing === "new" ? null : editing} onclose={() => (editing = null)} />
{/if}
{#if deleting}
  <ProfileDeleteDialog profile={deleting} onclose={() => (deleting = null)} />
{/if}

<style>
  .tiles {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    padding: 4px 0;
  }
  .ask {
    margin-bottom: 14px;
  }
</style>
