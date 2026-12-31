<script lang="ts">
/** Sync through a folder you already share: three steps once, then how it is going. */
import { open as pickFolder } from "@tauri-apps/plugin-dialog";
import { syncStore } from "$features/sync/sync.svelte";
import { ArrowsClockwise, CheckCircle, Desktop, Laptop, WarningCircle } from "$lib/icons";
import { isMac, isWindows } from "$lib/platform";
import { ago, fullTime } from "$lib/time";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";

let folder = $state("");
let deviceName = $state("");
let passphrase = $state("");
let repeat = $state("");
let errors = $state<FieldErrors<"folder" | "deviceName" | "passphrase" | "repeat" | "form">>({});
let form = $state<HTMLFormElement>();
let leaving = $state(false);

$effect(() => {
  void syncStore.refresh();
});

async function choose() {
  const picked = await pickFolder({ directory: true, title: "Folder to sync through" });
  if (typeof picked !== "string") return;
  folder = picked;
  errors.folder = undefined;
}

async function enable(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!folder.trim()) errors.folder = "Choose the folder to sync through";
  if (!deviceName.trim()) errors.deviceName = "Name this computer, such as Work laptop";
  if (!passphrase) errors.passphrase = "Enter the sync passphrase";
  else if (passphrase.length < 8) errors.passphrase = "Use at least 8 characters";
  else if (repeat && repeat !== passphrase) errors.repeat = "The passphrases don't match";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  if (await syncStore.enable(folder, passphrase, deviceName)) {
    passphrase = "";
    repeat = "";
    toast.success("Sync is on");
    return;
  }
  const m = syncStore.error ?? "Couldn't turn sync on";
  if (/passphrase/i.test(m)) errors.passphrase = m;
  else if (/folder/i.test(m)) errors.folder = m;
  else if (/device|name/i.test(m)) errors.deviceName = m;
  else errors.form = m;
  void focusFirstInvalid(form);
}

async function syncNow() {
  if (!(await syncStore.now())) return void toast.error(syncStore.error ?? "Sync failed");
  const l = syncStore.last;
  toast.success(
    l && l.applied + l.deleted
      ? `Synced, ${l.applied + l.deleted} changes from your other computers`
      : "Everything is up to date",
  );
}

async function turnOff() {
  leaving = false;
  await syncStore.disable();
  toast.success("Sync is off on this computer");
}
</script>

<div aria-label="Sync" role="group">
  {#if syncStore.status?.enabled}
    {@const s = syncStore.status}
    <Group>
      <div class="state" data-row role="status">
        {#if s.lastError}<span class="bad"><WarningCircle size={22} weight="fill" /></span>
        {:else}<span class="good"><CheckCircle size={22} weight="fill" /></span>{/if}
        <div>
          <p>{s.lastError ? "Sync needs a look" : "In sync"}</p>
          <span title={s.lastSync ? fullTime(s.lastSync) : undefined}>{s.lastSync ? `Last synced ${ago(s.lastSync).toLowerCase()}` : "Not synced yet"}</span>
        </div>
        <button type="button" class="btn-secondary" disabled={syncStore.busy} onclick={syncNow}><ArrowsClockwise size={18} class={syncStore.busy ? "spin" : ""} /> {syncStore.busy ? "Syncing…" : "Sync now"}</button>
      </div>
      {#if s.lastError}<p class="note bad" role="alert">{s.lastError}</p>{/if}
      {#each syncStore.last?.warnings ?? [] as w, i (i)}<p class="note warn">{w}</p>{/each}
      <Row label="Folder" help={s.folder ?? ""}>
        <button type="button" class="btn-ghost" onclick={() => (leaving = true)}>Turn off</button>
      </Row>
      {#if leaving}
        <div class="note"><ConfirmBar label="Turn off sync" confirmLabel="Turn off" onconfirm={turnOff} oncancel={() => (leaving = false)}>This computer stops syncing. Its servers and keys stay, and so does the folder.</ConfirmBar></div>
      {/if}
    </Group>
    <Group title="Your computers">
      <Row label={s.deviceName ?? "This computer"}><span class="when"><Laptop size={18} /> This one</span></Row>
      {#each s.devices as d (d.name)}
        <Row label={d.name}><span class="when" title={fullTime(d.writtenAt)}><Desktop size={18} /> {ago(d.writtenAt)}</span></Row>
      {/each}
      {#if !s.devices.length}<p class="note">Turn sync on with the same folder and passphrase on another computer, and it shows up here.</p>{/if}
    </Group>
  {:else}
    <p class="intro">
      Hopsh writes one encrypted file per computer into a folder that OneDrive, Dropbox or a network drive already
      shares. Whoever runs that folder can't read it.
    </p>
    <form onsubmit={enable} novalidate bind:this={form}>
      <ol>
        <li>
          <h3>Choose a shared folder</h3>
          <div class="together">
            <input class="input font-mono" bind:value={folder} placeholder={isWindows ? "C:\\Users\\you\\OneDrive\\Hopsh" : isMac ? "/Users/you/Dropbox/Hopsh" : "/home/you/Dropbox/Hopsh"} aria-label="Sync folder" spellcheck="false" aria-invalid={!!errors.folder} oninput={() => (errors.folder = undefined)} />
            <button type="button" class="btn-secondary" onclick={choose}>Choose…</button>
          </div>
          <FieldError message={errors.folder} />
        </li>
        <li>
          <h3>Name this computer</h3>
          <input class="input" bind:value={deviceName} placeholder="Work laptop" aria-label="Device name" aria-invalid={!!errors.deviceName} oninput={() => (errors.deviceName = undefined)} />
          <FieldError message={errors.deviceName} />
        </li>
        <li>
          <h3>Set the passphrase</h3>
          <p>The same one on every computer. It isn't the password that opens Hopsh, and nobody can recover it.</p>
          <PasswordInput icon="key" bind:value={passphrase} placeholder="Sync passphrase" aria-label="Sync passphrase" aria-invalid={!!errors.passphrase} oninput={() => (errors.passphrase = undefined)} />
          <FieldError message={errors.passphrase} />
          <PasswordInput icon="key" bind:value={repeat} placeholder="Again, on the first computer" aria-label="Repeat sync passphrase" aria-invalid={!!errors.repeat} oninput={() => (errors.repeat = undefined)} matches={repeat === passphrase} />
          <FieldError message={errors.repeat} />
        </li>
      </ol>
      <FieldError message={errors.form} />
      <button type="submit" class="btn-primary" disabled={syncStore.busy}>{syncStore.busy ? "Setting up…" : "Turn on sync"}</button>
    </form>
  {/if}
</div>

<style>
  .state {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 16px 0;
    font-size: 14px;
    color: var(--text-muted);
  }
  .state div {
    flex: 1;
  }
  .state p {
    font-size: 14px;
    font-weight: 400;
    color: var(--text);
  }
  .good {
    color: var(--success);
  }
  .bad {
    color: var(--danger);
  }
  .warn {
    color: var(--warning);
  }
  .note {
    padding: 12px 0;
    font-size: 14px;
    border-top: 1px solid var(--row-line);
  }
  .note:not(.bad, .warn) {
    color: var(--text-muted);
  }
  .when {
    display: flex;
    gap: 7px;
    align-items: center;
    font-size: 14px;
    color: var(--text-muted);
  }
  .intro,
  li p {
    max-width: 62ch;
    font-size: 14px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  ol {
    margin: 20px 0;
    counter-reset: step;
  }
  li {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 520px;
    padding: 0 0 24px 44px;
    counter-increment: step;
  }
  li::before {
    position: absolute;
    top: -2px;
    left: 0;
    display: grid;
    width: 32px;
    height: 32px;
    font-size: 14px;
    font-weight: 400;
    color: var(--tonal-fg);
    content: counter(step);
    background: var(--tonal);
    border-radius: 50%;
    place-items: center;
  }
  li:not(:last-child)::after {
    position: absolute;
    top: 36px;
    bottom: 8px;
    left: 15px;
    width: 1px;
    content: "";
    background: var(--border);
  }
  h3 {
    font-size: 16px;
    font-weight: 400;
    color: var(--text);
  }
  .together {
    display: flex;
    gap: 8px;
  }
  .together input {
    font-size: 14px;
  }
  form > button {
    margin-left: 44px;
  }
  :global(.spin) {
    animation: sync-spin 0.9s linear infinite;
  }
  @keyframes sync-spin {
    to {
      transform: rotate(360deg);
    }
  }
  :global(:root[data-motion="reduced"] .spin) {
    animation: none;
  }
</style>
