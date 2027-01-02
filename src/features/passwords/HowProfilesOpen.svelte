<script lang="ts">
/** Settings > Security: one password or one for each, and which profile has what. */
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import Row from "$features/settings/ui/Row.svelte";
import { nameList, passwords } from "$features/vault/passwords.svelte";
import { vault } from "$features/vault/vault.svelte";
import Segmented from "$lib/ui/Segmented.svelte";

$effect(() => void passwords.load());

const own = $derived(passwords.one ? passwords.with("own") : []);
const shared = $derived(passwords.with("master"));
function choose(way: "one" | "each") {
  if ((way === "one") === passwords.one) return;
  passwords.changing = way === "one" ? { to: "one" } : { to: "own", id: null };
}
</script>

<Row label="How profiles open" help={passwords.one ? `Your master password opens ${nameList(shared) || "new profiles"}.` : "Each profile asks for its own password."}>
  <Segmented label="How profiles open" compact value={passwords.one ? "one" : "each"} options={[{ id: "one", label: "One password for all" }, { id: "each", label: "One for each" }]} onchange={choose} />
</Row>
{#each own as p (p.id)}
  <Row label={profileName(p)} help={passwords.busy(p.id) ? "Has its own password. Another copy of Hopsh has it open." : "Has its own password."} sub>
    <button type="button" class="btn-secondary" disabled={passwords.busy(p.id)} onclick={() => (passwords.changing = { to: "join", id: p.id })}>Use the master password…</button>
  </Row>
{/each}
{#if passwords.one && vault.status?.shared && profiles.list.length > 1}
  <Row label="{profileName(profiles.active)} apart from the others" help="It gets a password only it has." sub>
    <button type="button" class="btn-secondary" onclick={() => (passwords.changing = { to: "own", id: profiles.current })}>Give it its own password…</button>
  </Row>
{/if}
