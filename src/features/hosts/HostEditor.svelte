<script lang="ts">
/** The details panel in edit mode: the basics, and four closed sections that say what is set. */

import { untrack } from "svelte";
import { ENCODINGS } from "$features/terminal/encoding";
import { wrap } from "$features/vault/vault.svelte";
import { terminalChoice } from "$lib/design/themes";
import { CheckCircle, Info, PlugsConnected, WarningCircle } from "$lib/icons";
import { commands, type HostTest, inTauri } from "$lib/ipc";
import { expand } from "$lib/motion";
import { shortcutText } from "$lib/platform";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import Drawer from "$lib/ui/Drawer.svelte";
import { focusFirstInvalid, hasErrors } from "$lib/ui/form";
import { toast } from "$lib/ui/toast.svelte";
import AdvancedFields from "./AdvancedFields.svelte";
import BasicFields from "./BasicFields.svelte";
import { latency } from "./describe";
import EditorSection from "./EditorSection.svelte";
import { ENVIRONMENTS } from "./filter";
import { fieldOf, HostForm, NEW_GROUP, type SectionId } from "./hostform.svelte";
import { hostlist } from "./hostlist.svelte";
import LookFields from "./LookFields.svelte";
import { library } from "./library.svelte";
import RouteFields from "./RouteFields.svelte";
import SecurityFields from "./SecurityFields.svelte";

let { id }: { id: string | null } = $props();

// svelte-ignore state_referenced_locally
const existing = id ? library.host(id) : undefined;
const f = new HostForm(existing);
if (existing) hostlist.current = existing.id;
let notes = $state<string[] | null>(null);
if (!existing) {
  const draft = library.draft;
  library.draft = null;
  if (draft) {
    const missing = f.fill(draft, library.hosts, library.keys);
    if (missing.length || draft.jump || draft.identity) notes = missing;
  }
  // A key was named that isn't here: leave the choice open rather than show another one.
  if (!f.keyId && !draft?.identity) f.keyId = library.keys[0]?.id ?? "";
}

let form = $state<HTMLFormElement>();
let opened = $state<SectionId[]>([]);
let busy = $state(false);
/** A save failure that isn't about one field. */
let error = $state<string | null>(null);
let test = $state<
  | { state: "running" }
  | { state: "done"; result: HostTest }
  | { state: "failed"; why: string }
  | null
>(null);
/** Set while asking whether to throw changes away: what to open next. */
let leaving = $state<{ next: string | null } | null>(null);

$effect(() => {
  library.guard = (next) => {
    if (busy || !f.changed || leaving) return false;
    leaving = { next };
    return true;
  };
  return () => (library.guard = null);
});

// A key added from here (New key, Import key) gets chosen; one that was deleted is replaced.
$effect(() => {
  const added = library.addedKeyId;
  const first = library.keys[0]?.id;
  untrack(() => {
    if (added && library.keys.some((k) => k.id === added)) {
      f.keyId = added;
      library.addedKeyId = null;
      f.errors.key = undefined;
    } else if (first && f.keyId && !library.keys.some((k) => k.id === f.keyId)) f.keyId = first;
  });
});

// A test result is about what was in the form then.
let tested = "";
$effect(() => {
  if (f.fingerprint !== tested && untrack(() => test?.state !== "running")) test = null;
});

const isOpen = (s: SectionId) => opened.includes(s) || f.broken.has(s);
function setOpen(s: SectionId, open: boolean) {
  opened = open ? [...opened, s] : opened.filter((x) => x !== s);
}

const list = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" · ");
const says = $derived<Record<SectionId, string>>({
  route: list(
    f.jumpHostId && `via ${library.host(f.jumpHostId)?.label ?? "a jump host"}`,
    f.proxyProtocol && `${f.proxyProtocol === "http" ? "HTTP" : "SOCKS5"} proxy ${f.proxyHost}`,
    f.proxyCommand.trim() && "ProxyCommand",
    f.direct && f.knock.trim() && "Port knocking",
    f.direct && f.wakeMac.trim() && "Wake-on-LAN",
  ),
  security: list(
    ((existing?.hasTotp && !f.clearTotp) || f.totp) && "One-time codes",
    f.agentForwarding && "Agent forwarding",
    f.agentPath.trim() && "Own agent",
  ),
  look: list(
    f.environment !== "none" && ENVIRONMENTS[f.environment],
    f.groupId === NEW_GROUP ? f.newGroup : library.groups.find((g) => g.id === f.groupId)?.name,
    f.tags.trim(),
    terminalChoice(f.theme)?.name,
    f.notes.trim() && "Notes",
  ),
  advanced: list(
    f.startFolder.trim(),
    f.startCommand.trim(),
    f.keepAlive === "0" && "No keep-alive",
    f.encoding && ENCODINGS.find((e) => e.id === f.encoding)?.label,
  ),
});

function check(): boolean {
  error = null;
  f.errors = f.validate(library.keys.length > 0);
  if (!hasErrors(f.errors)) return true;
  void focusFirstInvalid(form);
  return false;
}

function refuse(message: string) {
  const field = fieldOf(message);
  if (field) {
    f.errors = { [field]: message };
    void focusFirstInvalid(form);
  } else error = message;
}

async function runTest() {
  if (!check() || !inTauri) return;
  tested = f.fingerprint;
  test = { state: "running" };
  const group = f.groupId === NEW_GROUP ? null : f.groupId || null;
  const res = wrap(await commands.hostTest(id, f.toInput(group)));
  if (f.fingerprint !== tested) test = null;
  else
    test = res.ok
      ? { state: "done", result: res.data }
      : { state: "failed", why: res.error.message };
}

async function save(connect: boolean) {
  if (busy || !check()) return;
  busy = true;
  let group: string | null = f.groupId || null;
  if (f.groupId === NEW_GROUP) {
    const g = await library.createGroup(f.newGroup);
    if (!g.ok) {
      busy = false;
      f.errors = { newGroup: g.error.message };
      return focusFirstInvalid(form);
    }
    group = g.data.id;
    f.groupId = g.data.id;
  }
  const res = await library.save(id, f.toInput(group));
  if (!res.ok) {
    busy = false;
    return refuse(res.error.message);
  }
  f.wipe();
  toast.success(id ? `Saved ${res.data.label}` : `Added ${res.data.label}`);
  hostlist.select(res.data.id, false);
  library.editing = null;
  if (connect) library.connect(res.data);
}

function discard() {
  const next = leaving?.next ?? null;
  library.guard = null;
  library.editing = next;
}

function onkeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    void save(true);
  }
}
</script>

<Drawer title={existing ? `Edit ${existing.label}` : "New server"} widthKey="host" onclose={() => (library.editing = null)}>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <form
    id="host-form"
    class="flex flex-col pt-1"
    onsubmit={(e) => {
      e.preventDefault();
      void save(false);
    }}
    {onkeydown}
    autocomplete="off"
    novalidate
    bind:this={form}
  >
    <div class="flex flex-col gap-[18px] pb-5"><BasicFields form={f} {existing} bind:notes /></div>
    {#if f.protocol === "ssh"}
      <EditorSection title="Route" says={says.route} open={isOpen("route")} onopenchange={(o) => setOpen("route", o)}>
        <RouteFields form={f} {existing} />
      </EditorSection>
      <EditorSection title="Security" says={says.security} open={isOpen("security")} onopenchange={(o) => setOpen("security", o)}>
        <SecurityFields form={f} {existing} />
      </EditorSection>
    {/if}
    <EditorSection title="Look and notes" says={says.look} open={isOpen("look")} onopenchange={(o) => setOpen("look", o)}>
      <LookFields form={f} />
    </EditorSection>
    <EditorSection title="Advanced" says={says.advanced} open={isOpen("advanced")} onopenchange={(o) => setOpen("advanced", o)}>
      <AdvancedFields form={f} />
    </EditorSection>
  </form>

  {#snippet footer()}
    {#if leaving}
      <ConfirmBar label="Discard changes" confirmLabel="Discard" onconfirm={discard} oncancel={() => (leaving = null)}>
        Leave without saving your changes?
      </ConfirmBar>
    {:else}
      {#if test}
        <p class="test" role="status" data-state={test.state === "done" && !test.result.signedIn ? "part" : test.state} transition:expand={{ duration: 160 }}>
          {#if test.state === "running"}
            <span class="spin"></span>Connecting…
          {:else if test.state === "failed"}
            <WarningCircle size={18} weight="fill" />{test.why}
          {:else if test.result.signedIn}
            <CheckCircle size={18} weight="fill" />{f.protocol === "ssh" ? "Signed in" : f.protocol === "telnet" ? "It answers" : "The port is there"} · {latency(test.result.ms)}
          {:else}
            <Info size={18} weight="fill" />It answers. {test.result.note}
          {/if}
        </p>
      {/if}
      {#if error}<p class="test" data-state="failed" role="alert"><WarningCircle size={18} weight="fill" />{error}</p>{/if}
      <div data-foot class="flex items-center gap-2">
        <button type="button" class="btn-ghost" disabled={busy || test?.state === "running"} onclick={runTest}>
          <PlugsConnected size={18} />Test
        </button>
        <span class="flex-1"></span>
        <button type="submit" form="host-form" class="btn-secondary" disabled={busy}>Save</button>
        <button type="button" class="btn-primary" disabled={busy} title={shortcutText("Ctrl+Enter")} onclick={() => save(true)}>Save and connect</button>
      </div>
    {/if}
  {/snippet}
</Drawer>

<style>
  .test {
    display: flex;
    gap: 6px;
    margin-bottom: 10px;
    font-size: 14px;
    line-height: 1.4;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .test :global(svg) {
    flex-shrink: 0;
    margin-top: 1px;
  }
  .test[data-state="done"] :global(svg) {
    color: var(--success);
  }
  .test[data-state="part"] :global(svg) {
    color: var(--warning);
  }
  .test[data-state="failed"] {
    color: var(--danger);
  }
  .spin {
    flex-shrink: 0;
    width: 13px;
    height: 13px;
    margin: 2px 1px;
    border: 1.5px solid var(--border-control);
    border-top-color: var(--text);
    border-radius: 999px;
    animation: test-spin 800ms linear infinite;
  }
  @keyframes test-spin {
    to {
      rotate: 1turn;
    }
  }
</style>
