<script lang="ts">
/** Copies of the vault (made daily or by hand), restoring one, and settings as a file. */
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { closing } from "$features/terminal/closing.svelte";
import { prefs } from "$features/terminal/prefs.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { parseAppearance } from "$lib/design/theme";
import { saveText } from "$lib/download";
import { type BackupInfo, commands, inTauri } from "$lib/ipc";
import { shortcuts } from "$lib/shortcuts";
import { fromHopr } from "$lib/storage";
import { ago, fullTime } from "$lib/time";
import FieldError from "$lib/ui/FieldError.svelte";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";

let backups = $state<BackupInfo[]>([]);
let busy = $state(false);
/** The backup being restored: a saved one by name, or a picked file's bytes. */
let restoring = $state<{ name: string | null; bytes: number[] | null; label: string } | null>(null);
let password = $state("");
let error = $state<string | null>(null);
let pending = $state(false);

$effect(() => {
  void load();
});

async function load() {
  if (!inTauri) return;
  const r = await commands.backupsList();
  if (r.status === "ok") backups = r.data;
  pending = await commands.backupRestorePending();
}

/** Look and keys only: never hosts or secrets (those live in the vault). */
function exportSettings() {
  const data = {
    hopsh: "settings",
    version: 1,
    appearance: appearance.current,
    terminal: prefs.current,
    keybindings: shortcuts.overrides(),
  };
  void saveText("hopsh-settings.json", JSON.stringify(data, null, 2), "application/json").then(
    (saved) => saved && toast.success("Saved hopsh-settings.json"),
  );
}

async function importSettings(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(fromHopr(await file.text())) as Record<string, unknown>;
    if (data.hopsh !== "settings") throw new Error("it isn't a Hopsh settings file");
    appearance.update(parseAppearance(data.appearance));
    prefs.update(data.terminal as object);
    shortcuts.replaceOverrides(data.keybindings);
    toast.success("Settings loaded");
  } catch (err) {
    const why =
      err instanceof Error && !(err instanceof SyntaxError) ? err.message : "it can't be read";
    toast.error(`Couldn't load that file: ${why}`);
  }
}

async function backupNow() {
  busy = true;
  const res = wrap(await commands.backupNow());
  busy = false;
  if (res.ok) toast.success("Backed up");
  else toast.error(res.error.message);
  await load();
}

function ask(r: NonNullable<typeof restoring>) {
  restoring = r;
  password = "";
  error = null;
}

async function pickFile(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  ask({
    name: null,
    bytes: Array.from(new Uint8Array(await file.arrayBuffer())),
    label: file.name,
  });
}

async function restore(e: SubmitEvent) {
  e.preventDefault();
  const r = restoring;
  if (!r) return;
  if (!password) {
    error = "Enter the password it was made with";
    return;
  }
  busy = true;
  const res = wrap(await commands.backupRestore(r.name, r.bytes, password));
  busy = false;
  password = "";
  if (!res.ok) {
    error = res.error.message;
    return;
  }
  restoring = null;
  pending = true;
}

async function showFolder() {
  await revealItemInDir(await commands.backupsDir()).catch(() =>
    toast.error("Couldn't open the folder"),
  );
}

function size(bytes: number): string {
  return bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}
</script>

{#snippet question()}
  {#if restoring}
    <form class="ask" onsubmit={restore} novalidate>
      <p>
        <b>Go back to {restoring.label}?</b> Servers, keys, saved commands, tunnels, history and this profile's settings are
        replaced when this profile opens again. What you have now is kept as a copy beside them. From then on it opens with the password of that time.
      </p>
      <PasswordInput bind:value={password} placeholder="Password it was made with" aria-label="Backup password" autofocus aria-invalid={!!error} oninput={() => (error = null)} />
      <FieldError message={error} />
      <div>
        <button type="button" class="btn-ghost" onclick={() => (restoring = null)}>Cancel</button>
        <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Checking…" : "Restore"}</button>
      </div>
    </form>
  {/if}
{/snippet}

{#if inTauri}
  {#if pending}
    <div class="ready" role="status">
      <span>The backup goes in when this profile opens again.</span>
      <button type="button" class="btn-primary" onclick={() => closing.restore()}>Open it again</button>
    </div>
  {/if}
  <Group title="Your vault" help="Encrypted with your password. Hopsh makes a copy every day and keeps the last 7.">
    {#snippet tools()}
      <button type="button" class="btn-secondary" disabled={busy} onclick={backupNow}>Back up now</button>
    {/snippet}
    <div role="list" aria-label="Backups">
      {#each backups as b (b.name)}
        <div role="listitem" title={fullTime(b.createdAt)}>
          <Row label={ago(b.createdAt)} help="{fullTime(b.createdAt)} · {b.automatic ? 'daily' : 'by hand'} · {size(b.size)}">
            <button type="button" class="btn-ghost" onclick={() => ask({ name: b.name, bytes: null, label: `the backup of ${fullTime(b.createdAt)}` })}>Restore…</button>
          </Row>
          {#if restoring?.name === b.name}{@render question()}{/if}
        </div>
      {:else}
        <p class="none">No backups yet. The first one is made today.</p>
      {/each}
    </div>
  </Group>
  <Group>
    <Row label="From a file" help="A .hopsh file from another computer or folder.">
      <label class="btn-secondary">Restore from a file…<input type="file" accept=".hopsh,.hopr" class="sr-only" onchange={pickFile} aria-label="Restore from a .hopsh file" /></label>
    </Row>
    {#if restoring?.name === null}{@render question()}{/if}
    <Row label="Where backups are"><button type="button" class="btn-ghost" onclick={showFolder}>Show folder</button></Row>
  </Group>
{/if}

<Group title="Settings as a file" help="Appearance, terminal settings and shortcuts. No servers, no passwords.">
  <Row label="Take them to another computer">
    <label class="btn-ghost">Load…<input type="file" accept="application/json,.json" class="sr-only" onchange={importSettings} aria-label="Load a settings file" /></label>
    <button type="button" class="btn-secondary" onclick={exportSettings}>Save to a file</button>
  </Row>
</Group>

<style>
  [role="listitem"] + [role="listitem"] {
    border-top: 1px solid var(--row-line);
  }
  .ask {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 4px 0 16px;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  b {
    font-weight: 400;
    color: var(--text);
  }
  .ask div {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  .ready {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 12px 12px 12px 20px;
    margin-bottom: 20px;
    font-size: 14px;
    color: var(--tonal-fg);
    background: var(--tonal);
    border-radius: var(--radius-lg);
  }
  .ready span {
    flex: 1;
  }
  .none {
    padding: 16px 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  label:focus-within {
    outline: 2px solid var(--text);
    outline-offset: 2px;
  }
</style>
