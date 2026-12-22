<script lang="ts">
/** Add or change a tunnel. It asks what you want to do, then only for what that needs. */
import { onMount } from "svelte";
import { library } from "$features/hosts/library.svelte";
import { commands, type PortCheck, type TunnelKind } from "$lib/ipc";
import { expand, sink, springIn } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors, parsePort } from "$lib/ui/form";
import Modal from "$lib/ui/Modal.svelte";
import { exposed, reach } from "./format";
import { PRESETS } from "./presets";
import RouteLine from "./RouteLine.svelte";
import { tunnels } from "./tunnels.svelte";

const GOALS: { id: TunnelKind; label: string; hint: string }[] = [
  { id: "local", label: "Reach something", hint: "A database or page only the server can see" },
  { id: "remote", label: "Share something", hint: "Let the server use what runs here" },
  { id: "dynamic", label: "Browse through it", hint: "Websites see the server's address" },
];

const id = tunnels.editing === "new" ? null : tunnels.editing;
const saved = tunnels.list.find((t) => t.id === id);
const start = saved ?? tunnels.prefill;
const hosts = $derived(library.hosts.filter((h) => h.protocol === "ssh"));

let kind = $state<TunnelKind>(start.kind ?? "local");
let hostId = $state(start.hostId ?? library.hosts.find((h) => h.protocol === "ssh")?.id ?? "");
let destHost = $state(start.destHost || "localhost");
let destPort = $state(start.destPort ? String(start.destPort) : "");
let bindAddr = $state(start.bindAddr ?? "127.0.0.1");
let bindPort = $state(start.bindPort ? String(start.bindPort) : "");
let label = $state(start.label ?? "");
let autoStart = $state(start.autoStart ?? false);
/** The port here follows the one it reaches until it is typed by hand. */
let followed = $state(!start.bindPort);
let busy = $state(false);
let port = $state.raw<PortCheck | null>(null);
let form = $state<HTMLFormElement>();
let errors = $state<
  FieldErrors<"hostId" | "destHost" | "destPort" | "bindAddr" | "bindPort" | "label" | "form">
>({});
const fix = (f: keyof typeof errors) => () => {
  errors[f] = undefined;
};

const hostName = $derived(library.host(hostId)?.label ?? "the server");
const entry = $derived(
  followed ? (kind === "dynamic" ? "1080" : kind === "local" ? destPort : "") : bindPort,
);
const wanted = $derived(parsePort(entry));
const mine = $derived(kind === "remote" || !wanted ? undefined : tunnels.onPort(wanted, id));
const taken = $derived(
  port && !port.free
    ? `${mine ? `Your tunnel “${mine.label || reach(mine.bindAddr, wanted ?? 0)}”` : (port.owner ?? "Another program")} already uses port ${wanted}.`
    : null,
);

// Look at the port once typing has paused.
$effect(() => {
  const [p, addr] = [wanted, bindAddr.trim()];
  port = null;
  if (kind === "remote" || !p || !addr) return;
  // It is this tunnel itself that listens there.
  if (saved && tunnels.running(saved.id) && tunnels.statusOf(saved.id).boundPort === p) return;
  let stale = false;
  const timer = setTimeout(async () => {
    const r = await commands.portCheck(addr, p);
    if (!stale && r.status === "ok") port = r.data;
  }, 250);
  return () => {
    stale = true;
    clearTimeout(timer);
  };
});

onMount(() =>
  form?.querySelector<HTMLElement>(kind === "dynamic" ? "select" : "[data-first]")?.focus(),
);

function use(p: number) {
  followed = false;
  bindPort = String(p);
  errors.bindPort = undefined;
}

const close = () => (tunnels.editing = null);

async function save(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  const from = entry.trim() === "" ? 0 : wanted;
  const to = kind === "dynamic" ? 0 : parsePort(destPort);
  if (!hostId) errors.hostId = "Choose a server";
  if (kind !== "dynamic") {
    if (!destHost.trim()) errors.destHost = "Enter an address, such as localhost";
    if (to === null) errors.destPort = "1 to 65535";
  }
  if (!bindAddr.trim()) errors.bindAddr = "Enter an address, such as 127.0.0.1";
  if (from === null) errors.bindPort = "1 to 65535, or empty for any free port";
  else if (taken) errors.bindPort = taken;
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const failed = await tunnels.save(id, {
    hostId,
    label,
    kind,
    bindAddr,
    bindPort: from ?? 0,
    destHost: kind === "dynamic" ? "" : destHost,
    destPort: to ?? 0,
    autoStart,
  });
  busy = false;
  if (failed) errors.form = failed;
}
</script>

<Modal label={id ? "Edit tunnel" : "New tunnel"} onclose={close} layer={55}>
  <form class="dialog" onsubmit={save} novalidate autocomplete="off" bind:this={form} in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>{id ? "Edit tunnel" : "What do you want to do?"}</h2>
    <div class="goals" role="radiogroup" aria-label="What the tunnel does">
      {#each GOALS as g (g.id)}
        <label class="goal" class:on={kind === g.id}>
          <input type="radio" name="goal" value={g.id} bind:group={kind} />
          <b>{g.label}</b>
          <span>{g.hint}</span>
        </label>
      {/each}
    </div>

    <RouteLine {kind} host={hostName} from={wanted ? reach(bindAddr, wanted) : "Any free port"} to={kind === "dynamic" || !destPort ? "" : `${destHost || "?"}:${destPort}`} />

    <div class="fields">
      <label class="item">
        <span class="name">Through</span>
        <select class="input" bind:value={hostId} aria-label="Through this server" aria-invalid={!!errors.hostId} onchange={fix("hostId")}>
          {#each hosts as h (h.id)}<option value={h.id}>{h.label}</option>{/each}
        </select>
        <FieldError message={errors.hostId} />
      </label>

      {#if kind !== "dynamic"}
        <div class="item" transition:expand={{ duration: 160 }}>
          <span class="name">{kind === "local" ? `What to reach, as ${hostName} sees it` : "What to share, as this computer sees it"}</span>
          <div class="pair">
            <input class="input" data-first bind:value={destHost} aria-label="Address" spellcheck="false" aria-invalid={!!errors.destHost} oninput={fix("destHost")} />
            <input class="input tabular" bind:value={destPort} inputmode="numeric" placeholder="Port" aria-label="Port" aria-invalid={!!errors.destPort} oninput={fix("destPort")} />
          </div>
          <FieldError message={errors.destHost ?? (errors.destPort && `Port: ${errors.destPort}`)} />
          {#if kind === "local"}
            <div class="presets" role="group" aria-label="Common ports">
              {#each PRESETS as p (p.port)}
                <button type="button" class="chip" aria-pressed={destPort === String(p.port)} onclick={() => ((destPort = String(p.port)), (errors.destPort = undefined))}>{p.name}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <label class="item">
        <span class="name">{kind === "remote" ? `Port on ${hostName}` : "Port on this computer"}</span>
        <input
          class="input port tabular"
          value={entry}
          inputmode="numeric"
          placeholder="Any free port"
          aria-label={kind === "remote" ? "Port on the server" : "Port on this computer"}
          aria-invalid={!!errors.bindPort || !!taken}
          oninput={(e) => {
            followed = false;
            bindPort = e.currentTarget.value;
            errors.bindPort = undefined;
          }}
        />
        {#if taken}
          <span class="taken" role="alert">
            {taken}
            {#if port?.suggestion}<button type="button" class="btn-ghost" onclick={() => use(port?.suggestion ?? 0)}>Use {port.suggestion}</button>{/if}
          </span>
        {:else}
          <FieldError message={errors.bindPort} />
        {/if}
      </label>

      <label class="item">
        <span class="name">Name <em>optional</em></span>
        <input class="input" bind:value={label} maxlength="100" placeholder={PRESETS.find((p) => String(p.port) === destPort)?.name ?? (kind === "dynamic" ? "Office network" : "Shop database")} aria-label="Name" aria-invalid={!!errors.label} oninput={fix("label")} />
        <FieldError message={errors.label} />
      </label>

      <details open={bindAddr !== "127.0.0.1"}>
        <summary>Who can use it</summary>
        <label class="item">
          <span class="name">Listen on this address{kind === "remote" ? " of the server" : ""}</span>
          <input class="input" bind:value={bindAddr} aria-label="Listen on" spellcheck="false" aria-invalid={!!errors.bindAddr} oninput={fix("bindAddr")} />
          <FieldError message={errors.bindAddr} />
        </label>
        <p class:warn={exposed(bindAddr)}>
          {#if exposed(bindAddr)}
            Everyone on the {kind === "remote" ? "server's network" : "same network"} can use this tunnel, not only {kind === "remote" ? "the server" : "you"}.
          {:else}
            127.0.0.1 is only {kind === "remote" ? "the server itself" : "this computer"}. 0.0.0.0 lets others in{kind === "remote" ? ", if the server allows it (GatewayPorts)" : ""}.
          {/if}
        </p>
      </details>

      <label class="switch-row">
        <span class="text-fg">Start when Hopr opens</span>
        <input type="checkbox" role="switch" bind:checked={autoStart} />
      </label>
    </div>

    <FieldError message={errors.form} />
    <footer>
      <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Starting…" : id ? "Save" : "Save and start"}</button>
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(540px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
    padding: 20px;
    overflow-y: auto;
    font-size: 13px;
    color: var(--text-muted);
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  h2 {
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }
  .goals {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  .goal {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    font-size: 12px;
    line-height: 1.4;
    cursor: pointer;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out);
  }
  .goal:hover {
    background: var(--surface-2);
  }
  .goal b {
    font-size: 13px;
    font-weight: 500;
    color: var(--text);
  }
  .goal input {
    position: absolute;
    opacity: 0;
  }
  .goal.on {
    background: color-mix(in oklab, var(--accent) 10%, transparent);
    border-color: var(--accent);
  }
  .goal:has(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .fields {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .item {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .name {
    font-weight: 500;
    color: var(--text);
  }
  .name em {
    font-style: normal;
    font-weight: 400;
    color: var(--text-muted);
  }
  .pair {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 110px;
    gap: 8px;
  }
  .port {
    width: 160px;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .chip {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--text-muted);
    border: 1px solid var(--border);
    border-radius: 999px;
  }
  .chip:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .chip[aria-pressed="true"] {
    color: var(--text);
    background: color-mix(in oklab, var(--accent) 14%, transparent);
    border-color: var(--accent);
  }
  .taken {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: center;
    color: var(--danger);
  }
  details {
    padding: 0;
  }
  summary {
    width: fit-content;
    color: var(--text-muted);
    cursor: pointer;
  }
  summary:hover {
    color: var(--text);
  }
  details[open] summary {
    margin-bottom: 10px;
  }
  details p {
    margin-top: 8px;
    font-size: 12px;
  }
  details p.warn {
    color: var(--warning);
  }
  footer {
    position: sticky;
    bottom: -20px;
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    padding: 12px 20px 20px;
    margin: 0 -20px -20px;
    background: var(--surface-1);
    border-top: 1px solid var(--border);
  }
  @media (max-width: 560px) {
    .goals {
      grid-template-columns: 1fr;
    }
  }
</style>
