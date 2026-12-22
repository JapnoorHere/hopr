<script lang="ts">
/**
 * First run of a profile, in three short steps: a vault, a look, your servers. Or none of
 * them: "Just give me a terminal" starts a shell, and the vault waits until it is needed.
 */
import { CheckCircle, DownloadSimple, HardDrives, Plus } from "phosphor-svelte";
import { Importing, outcome, sourceName } from "$features/hosts/importing.svelte";
import { library } from "$features/hosts/library.svelte";
import { profileName, profiles } from "$features/profiles/profiles.svelte";
import ThemeCard from "$features/settings/ThemeCard.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { builtIn, type ThemeId } from "$lib/design/themes";
import HoprMark from "$lib/icons/HoprMark.svelte";
import type { ForeignSource } from "$lib/ipc";
import { appear, stagger } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import VaultForm from "./VaultForm.svelte";
import { vault } from "./vault.svelte";

const STEPS = ["vault", "look", "servers"] as const;
const PICKS: ThemeId[] = [
  "hopr-dark",
  "tokyo-night",
  "catppuccin-mocha",
  "rose-pine",
  "nord",
  "gruvbox-material",
  "hopr-light",
  "catppuccin-latte",
];

// The vault is there already when Hopr reloaded between the steps.
let at = $state(vault.status?.exists ? 1 : 0);
const step = $derived(STEPS[at]);
const extra = $derived(profiles.list.length > 1);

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
  <div class="column" class:wide={step === "look"}>
    {#key step}
      <div class="step" in:appear={{ y: 10, duration: 260 }}>
        {#if step === "vault"}
          <span class="mark"><HoprMark size={52} animated /></span>
          <h1>{extra ? `Set up ${profileName(profiles.active)}` : "Welcome to Hopr"}</h1>
          <p>Your servers, passwords and keys live in a vault on this computer. One password opens it, and only you know it.</p>
          <div class="form">
            <VaultForm ondone={() => (at = 1)} other={{ label: "Just give me a terminal", run: () => vault.startGuest() }} />
          </div>
        {:else if step === "look"}
          <h1>Pick a look</h1>
          <p>Hopr and its terminals change as you click. There are more in Settings.</p>
          <div class="themes" role="radiogroup" aria-label="Theme">
            {#each PICKS as id (id)}
              <ThemeCard theme={builtIn(id)} selected={appearance.current.theme === id} onpick={() => appearance.update({ theme: id })} />
            {/each}
          </div>
          <footer><button type="button" class="btn-primary" onclick={() => (at = 2)}>Continue</button></footer>
        {:else}
          <h1>Bring your servers</h1>
          <p>{im.found === null ? "Looking on this computer…" : found.length ? "Hopr found these on this computer. Passwords stay where they are; Hopr asks when you first connect." : "Add the first one now, or later from the Hosts page."}</p>
          <ul>
            {#each found as f, i (f.source)}
              <li in:appear={{ y: 6, delay: stagger(i) }}>
                <HardDrives size={18} />
                <span>
                  <b>{sourceName(f.source)}</b>
                  {brought[f.source] ?? `${f.count} server${f.count === 1 ? "" : "s"}`}
                </span>
                {#if brought[f.source]}<span class="ok"><CheckCircle size={20} weight="fill" /></span>
                {:else}<button type="button" class="btn-secondary" disabled={im.busy} aria-label="Import from {sourceName(f.source)}" onclick={() => bring(f.source)}><DownloadSimple size={14} /> Import</button>{/if}
              </li>
            {/each}
          </ul>
          <FieldError message={im.error} />
          <footer>
            <button type="button" class="btn-secondary" onclick={addOne}><Plus size={14} /> Add a server</button>
            <button type="button" class="btn-primary" onclick={finish}>Open Hopr</button>
          </footer>
        {/if}
      </div>
    {/key}
    <ol aria-label="Setup steps">
      {#each STEPS as s, i (s)}<li class:on={i === at} aria-current={i === at ? "step" : undefined}><span class="sr-only">Step {i + 1} of {STEPS.length}</span></li>{/each}
    </ol>
  </div>
</div>

<style>
  .stage {
    display: grid;
    width: 100%;
    padding: 32px 24px;
    overflow: auto;
    place-items: center;
  }
  .column {
    width: min(400px, 100%);
  }
  .column.wide {
    width: min(760px, 100%);
  }
  .step {
    display: flex;
    flex-direction: column;
  }
  .mark {
    margin-bottom: 20px;
    color: var(--accent);
  }
  h1 {
    font-size: 24px;
    font-weight: 600;
    color: var(--text);
    letter-spacing: -0.01em;
  }
  h1 + p {
    max-width: 56ch;
    margin-top: 6px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  .form {
    margin-top: 24px;
  }
  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    gap: 12px;
    margin-top: 24px;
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
    min-height: 56px;
    padding: 8px 10px 8px 14px;
    color: var(--text-muted);
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  ul li > span:not(.ok) {
    flex: 1;
    font-size: 12.5px;
  }
  b {
    display: block;
    font-size: 13.5px;
    font-weight: 500;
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
    margin-top: 40px;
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
    background: var(--accent);
  }
</style>
