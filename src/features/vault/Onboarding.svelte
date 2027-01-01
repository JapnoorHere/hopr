<script lang="ts">
/**
 * First run of a profile, in short steps: a vault, a look (the first profile's only: all profiles share it), your servers. Or none of
 * them: "Just give me a terminal" starts a shell, and the vault waits until it is needed.
 */

import { Importing, outcome, sourceName } from "$features/hosts/importing.svelte";
import { library } from "$features/hosts/library.svelte";
import ProfileAvatar from "$features/profiles/ProfileAvatar.svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import ThemeCard from "$features/settings/ThemeCard.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { FAMILIES } from "$lib/design/theme";
import { familySpec, isDark } from "$lib/design/themes";
import { CheckCircle, DownloadSimple, HardDrives, Plus } from "$lib/icons";
import HopshMark from "$lib/icons/HopshMark.svelte";
import type { ForeignSource } from "$lib/ipc";
import { appear, stagger } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import Glow from "$lib/ui/Glow.svelte";
import Title from "$lib/ui/Title.svelte";
import VaultForm from "./VaultForm.svelte";
import { vault } from "./vault.svelte";

// The vault is there already when Hopsh reloaded between the steps.
let at = $state(vault.status?.exists ? 1 : 0);
/** Another profile than the first one: say whose this is, with the way back to the others. */
const extra = $derived(profiles.list.length > 1 ? profiles.active : undefined);
const steps = $derived(
  extra ? (["vault", "servers"] as const) : (["vault", "look", "servers"] as const),
);
const step = $derived(steps[at]);
/** Two rows, so that Continue stays in sight. */
const LOOKS = ["hopsh", "ember", "moss", "tide", "plum", "blush", "catppuccin", "tokyo-night"];
const looks = FAMILIES.filter((f) => LOOKS.includes(f.id));

const im = new Importing();
/** Programs with sessions to bring, and what came of each. */
let brought = $state<Partial<Record<ForeignSource, string>>>({});
const found = $derived(im.found?.filter((f) => f.count > 0) ?? []);
$effect(() => {
  if (step === "servers" && im.found === null) void im.look();
});

async function bring(source: ForeignSource) {
  im.step = "choose";
  await im.open(source, null);
  if (im.error) return;
  await im.apply();
  if (im.summary) brought[source] = outcome(im.summary);
}

function finish() {
  vault.showRecovery = false;
}
function addOne() {
  finish();
  library.newHost();
}
</script>

<div class="stage">
  <Glow />
  <div class="scroll">
  <div class="column" class:wide={step === "look"}>
    {#key step}
      <div class="step" in:appear={{ y: 10, duration: 260 }}>
        {#if step === "vault"}
          {#if extra}
            <div class="whose">
              <ProfileAvatar profile={extra} size={52} />
              <button type="button" class="btn-secondary btn-sm" onclick={() => profiles.pick()}>Switch profile</button>
            </div>
          {:else}
            <span class="mark"><HopshMark size={52} animated /></span>
          {/if}
          <Title text={extra ? `Set up ${profileName(extra)}` : "Welcome to Hopsh"} />
          <p>{extra && vault.status?.one ? "It gets its own servers, keys and history, kept apart from your other profiles." : "Your servers, passwords and keys live in a vault on this computer. Only you know what opens it."}</p>
          <div class="form">
            <VaultForm ondone={() => (at = 1)} other={{ label: "Just give me a terminal", run: () => vault.startGuest() }} />
          </div>
        {:else if step === "look"}
          <Title text="Pick a look" />
          <p>Hopsh and its terminals change as you click. There are more in Settings.</p>
          <div class="themes" role="radiogroup" aria-label="Theme">
            {#each looks as f (f.id)}
              <ThemeCard theme={familySpec(f, { dark: isDark(appearance.spec) })} note={f.feel} selected={appearance.current.theme === f.id} onpick={() => appearance.update({ theme: f.id })} />
            {/each}
          </div>
          <footer><button type="button" class="btn-primary" onclick={() => at++}>Continue</button></footer>
        {:else}
          <Title text="Bring your servers" />
          <p>{im.found === null ? "Looking on this computer…" : found.length ? "Hopsh found these on this computer. Passwords stay where they are; Hopsh asks when you first connect." : "Add the first one now, or later from Home."}</p>
          <ul>
            {#each found as f, i (f.source)}
              <li in:appear={{ y: 6, delay: stagger(i) }}>
                <HardDrives size={20} />
                <span>
                  <b>{sourceName(f.source)}</b>
                  {brought[f.source] ?? `${f.count} server${f.count === 1 ? "" : "s"}`}
                </span>
                {#if brought[f.source]}<span class="ok"><CheckCircle size={20} weight="fill" /></span>
                {:else}<button type="button" class="btn-secondary" disabled={im.busy} aria-label="Import from {sourceName(f.source)}" onclick={() => bring(f.source)}><DownloadSimple size={18} /> Import</button>{/if}
              </li>
            {/each}
          </ul>
          <FieldError message={im.error} />
          <footer>
            <button type="button" class="btn-secondary" onclick={addOne}><Plus size={18} /> Add a server</button>
            <button type="button" class="btn-primary" onclick={finish}>Open Hopsh</button>
          </footer>
        {/if}
      </div>
    {/key}
    <ol aria-label="Setup steps">
      {#each steps as s, i (s)}<li class:on={i === at} aria-current={i === at ? "step" : undefined}><span class="sr-only">Step {i + 1} of {steps.length}</span></li>{/each}
    </ol>
  </div>
  </div>
</div>

<style>
  .stage {
    position: relative;
    isolation: isolate;
    width: 100%;
    height: 100%;
    background: var(--bg);
  }
  /* The glow behind stays where it is. */
  .scroll {
    position: absolute;
    inset: 0;
    display: grid;
    padding: 40px 24px 20px;
    overflow: auto;
    place-items: center;
  }
  .column {
    width: min(440px, 100%);
  }
  .column.wide {
    width: min(760px, 100%);
  }
  .step {
    display: flex;
    flex-direction: column;
  }
  .mark {
    margin-bottom: 16px;
    color: var(--accent);
  }
  .whose {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
  }
  .step > :global(h1 + p) {
    max-width: 56ch;
    margin-top: 10px;
    font-size: 16px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  .form {
    margin-top: 20px;
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    gap: 16px;
    margin-top: 28px;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 20px 0 12px;
  }
  ul li {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 64px;
    padding: 10px 12px 10px 20px;
    color: var(--text-muted);
    background: var(--surface-2);
    border-radius: var(--radius-lg);
  }
  ul li > span:not(.ok) {
    flex: 1;
    font-size: 14px;
  }
  b {
    display: block;
    font-size: 14px;
    font-weight: 400;
    color: var(--text);
  }
  .ok {
    margin-right: 6px;
    color: var(--success);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 20px;
  }
  ol {
    display: flex;
    gap: 6px;
    justify-content: center;
    margin-top: 24px;
  }
  ol li {
    width: 6px;
    height: 6px;
    background: var(--border-control);
    border-radius: 99px;
    transition:
      width var(--dur-slow) var(--ease-out),
      background var(--dur) var(--ease-out);
  }
  ol li.on {
    width: 20px;
    background: var(--inverse);
  }
</style>
