<script lang="ts">
/** Version, updates and what's new; and a problem report you read before it goes anywhere. */
import { openUrl } from "@tauri-apps/plugin-opener";
import { profiles } from "$features/profiles/profiles.svelte";
import { prefs } from "$features/terminal/prefs.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import HopshMark from "$lib/icons/HopshMark.svelte";
import { type AppInfo, commands, inTauri } from "$lib/ipc";
import { problems } from "$lib/problems";
import { ago } from "$lib/time";
import { toast } from "$lib/ui/toast.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import { updates } from "./updates.svelte";

const REPO = "https://github.com/JapnoorHere/hopsh";

let info = $state<AppInfo | null>(null);
let report = $state<string | null>(null);
$effect(() => {
  if (inTauri) void commands.appInfo().then((i) => (info = i));
});

const found = $derived(updates.available);
const working = $derived(updates.phase !== "idle");
const status = $derived(
  updates.phase === "checking"
    ? "Looking for updates…"
    : updates.phase === "downloading"
      ? "Downloading. You can keep working."
      : updates.phase === "installing"
        ? "Installing. Hopsh restarts in a moment."
        : updates.message
          ? updates.message
          : found
            ? `Hopsh ${found.version} is ready`
            : updates.lastChecked
              ? `Up to date, checked ${ago(updates.lastChecked.toISOString()).toLowerCase()}`
              : "Hopsh looks for updates by itself and always asks before installing.",
);

/** Facts about Hopsh and this computer. Never hosts, commands or anything from a terminal. */
function write() {
  const browser = /(Edg|Chrome|Version)\/([\d.]+)/.exec(navigator.userAgent);
  const seen = problems();
  report = [
    `Hopsh ${info?.version ?? "?"}${info?.debug ? " (debug)" : ""} on ${info?.os ?? "?"} ${info?.arch ?? ""}`.trim(),
    `Web view: ${browser ? `${browser[1]} ${browser[2]}` : "unknown"}`,
    `Window: ${window.innerWidth} × ${window.innerHeight} at ${window.devicePixelRatio}×`,
    `Theme: ${appearance.spec.name}, terminal font ${prefs.current.fontFamily} ${prefs.current.fontSize} px`,
    `Profiles: ${profiles.list.length}`,
    "",
    seen.length ? "Errors since Hopsh started:" : "No errors since Hopsh started.",
    ...seen,
  ].join("\n");
}

async function copy() {
  if (report === null) return;
  await navigator.clipboard.writeText(report);
  toast.success("Report copied");
}
</script>

<div class="top" data-group aria-label="Version">
  <HopshMark size={44} />
  <div>
    <p>Hopsh {info?.version ?? ""}</p>
    <span role="status">{status}</span>
  </div>
  {#if found}
    <button type="button" class="btn-primary" disabled={working} onclick={() => updates.install()}>Install and restart</button>
  {:else}
    <button type="button" class="btn-secondary" disabled={working || !inTauri} onclick={() => updates.check()}>Check for updates</button>
  {/if}
</div>

{#if found?.notes}
  <Group title="What's new in {found.version}"><p class="notes">{found.notes}</p></Group>
{/if}

<Group title="Help">
  <Row label="Report a problem" help="Hopsh writes down its version and recent errors. You read it, then copy it or not.">
    <button type="button" class="btn-secondary" onclick={() => (report === null ? write() : (report = null))}>{report === null ? "Write a report" : "Close"}</button>
  </Row>
  {#if report !== null}
    <div class="report" data-row>
      <textarea class="input font-mono" rows="10" bind:value={report} aria-label="Problem report" spellcheck="false"></textarea>
      <p>Error messages can name a server. Take out what you don't want to share.</p>
      <div>
        <button type="button" class="btn-secondary" onclick={copy}>Copy</button>
        <button type="button" class="btn-ghost" onclick={() => void openUrl(`${REPO}/issues/new`)}>Open the issue page</button>
      </div>
    </div>
  {/if}
  <Row label="Source code"><button type="button" class="btn-ghost" onclick={() => void openUrl(REPO)}>View on GitHub</button></Row>
  <Row label="Licence" help="Free to use, change and share (MIT)."><button type="button" class="btn-ghost" onclick={() => void openUrl(`${REPO}/blob/main/LICENSE`)}>Read it</button></Row>
</Group>

<style>
  .top {
    display: flex;
    gap: 16px;
    align-items: center;
    margin-bottom: 28px;
    color: var(--accent);
  }
  .top div {
    flex: 1;
    min-width: 0;
  }
  .top p {
    font-size: 20px;
    color: var(--text);
  }
  .top span {
    font-size: 14px;
    color: var(--text-muted);
  }
  .notes {
    padding: 0;
    font-size: 14px;
    line-height: 1.55;
    color: var(--text);
    white-space: pre-wrap;
    user-select: text;
  }
  .report {
    padding: 0 0 16px;
    font-size: 14px;
    color: var(--text-muted);
  }
  .report textarea {
    font-size: 14px;
  }
  .report p {
    margin: 8px 0;
  }
  .report div {
    display: flex;
    gap: 8px;
  }
</style>
