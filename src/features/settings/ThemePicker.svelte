<script lang="ts">
/**
 * Theme gallery and the custom theme editor. A theme colours the whole app and its
 * terminals; the custom theme starts from any built-in one and every colour can change.
 */
import { ArrowCounterClockwise, ClipboardText, Copy, PaintBrush } from "phosphor-svelte";
import { readClipboard } from "$lib/clipboard";
import { appearance } from "$lib/design/appearance.svelte";
import type { Ansi16 } from "$lib/design/palettes";
import {
  ANSI_KEYS,
  type CustomTheme,
  customFrom,
  customSpec,
  isDark,
  isThemeId,
  normalizeHex,
  parseCustom,
  THEMES,
  type ThemeId,
} from "$lib/design/themes";
import Segmented from "$lib/ui/Segmented.svelte";
import { toast } from "$lib/ui/toast.svelte";
import ThemeCard from "./ThemeCard.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Switch from "./ui/Switch.svelte";

const DARK = THEMES.filter((th) => isDark(th));
const LIGHT = THEMES.filter((th) => !isDark(th));
const cur = $derived(appearance.current);
/** The theme the custom one starts from when there is none yet. */
const startId = $derived<ThemeId>(isThemeId(cur.theme) ? cur.theme : "hopr-dark");
const custom = $derived<CustomTheme>(cur.custom ?? customFrom(startId));
const editing = $derived(cur.theme === "custom" && !cur.match);
/** A theme card can be the chosen one (not while the profile follows Hopr's: that card is). */
const chosen = $derived(appearance.editsApp || appearance.own);

/** Pick a card: the theme itself, or the light or dark one of the pair that follows the system. */
function pick(th: (typeof THEMES)[number]) {
  if (!cur.match) appearance.update({ theme: th.id });
  else appearance.update(isDark(th) ? { dark: th.id } : { light: th.id });
}
const picked = (th: (typeof THEMES)[number]) =>
  chosen && th.id === (cur.match ? (isDark(th) ? cur.dark : cur.light) : cur.theme);

const CONTRASTS = [
  { id: "normal", label: "Normal" },
  { id: "high", label: "High" },
] as const;

const INTERFACE = [
  { key: "bg", label: "Background" },
  { key: "text", label: "Text" },
  { key: "accent", label: "Accent" },
] as const;
const ANSI_NAMES = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];

function useCustom() {
  appearance.update({ theme: "custom", custom });
}

function set(patch: Partial<CustomTheme>) {
  appearance.update({ theme: "custom", custom: { ...custom, ...patch } });
}

function setAnsi(k: keyof Ansi16, v: string) {
  set({ ansi: { ...custom.ansi, [k]: v } });
}

function startFrom(e: Event) {
  const id = (e.currentTarget as HTMLSelectElement).value;
  if (isThemeId(id)) appearance.update({ theme: "custom", custom: customFrom(id) });
}

/** The hex field: takes six hex digits, with or without the hash; anything else snaps back. */
function hexInput(e: Event, apply: (v: string) => void) {
  const el = e.currentTarget as HTMLInputElement;
  const v = normalizeHex(el.value);
  if (v) apply(v);
  else el.value = el.defaultValue;
}

async function copyJson() {
  await navigator.clipboard.writeText(JSON.stringify(custom, null, 2));
  toast.success("Theme copied as JSON");
}

async function pasteJson() {
  try {
    const parsed = parseCustom(JSON.parse(await readClipboard()));
    if (!parsed) throw new Error("not a theme");
    appearance.update({ theme: "custom", custom: parsed });
    toast.success("Theme pasted");
  } catch {
    toast.error("The clipboard doesn't hold a Hopr theme (JSON with bg, text, accent and ansi)");
  }
}
</script>

<Group>
  <Switch label="Match the system" help="Switch between a light and a dark theme with your computer." checked={cur.match} onchange={(match) => appearance.update({ match })} />
  <Row label="Contrast" help="High makes text and edges of any theme stand out more.">
    <Segmented label="Contrast" compact options={CONTRASTS} value={cur.contrast} onchange={(contrast) => appearance.update({ contrast })} />
  </Row>
</Group>

<Group title="Theme" help="Colours the whole app and every terminal." plain>
  <div role="radiogroup" aria-label="Theme" class="flex flex-col gap-5">
    {#if !appearance.editsApp}
      <!-- The profile's theme: following Hopr's is a choice like any other. -->
      <div>
        <p class="sub">Follow Hopr</p>
        <div class="cards">
          <ThemeCard theme={{ ...appearance.appSpec, name: "Same as Hopr", feel: appearance.appSpec.name }} selected={!appearance.own} onpick={() => appearance.followApp()} />
        </div>
      </div>
    {/if}
    <div>
      <p class="sub">{cur.match ? "When the system is dark" : "Dark"}</p>
      <div class="cards">
        {#each DARK as th (th.id)}
          <ThemeCard theme={th} selected={picked(th)} onpick={() => pick(th)} />
        {/each}
      </div>
    </div>
    <div>
      <p class="sub">{cur.match ? "When the system is light" : "Light"}</p>
      <div class="cards">
        {#each LIGHT as th (th.id)}
          <ThemeCard theme={th} selected={picked(th)} onpick={() => pick(th)} />
        {/each}
      </div>
    </div>
    <div>
      <p class="sub">Your own</p>
      <div class="cards">
        {#if cur.custom}
          <ThemeCard theme={customSpec(cur.custom)} selected={chosen && editing} onpick={useCustom} />
        {:else}
          <button type="button" role="radio" aria-checked="false" class="new" onclick={useCustom}>
            <PaintBrush size={18} class="text-accent" />
            <span class="mt-2 block text-sm font-medium text-fg">Custom</span>
            <span class="block text-xs text-muted">Start from {THEMES.find((x) => x.id === startId)?.name}</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
</Group>

{#if editing}
  <Group title="Your theme" help="Change any colour; the rest is worked out from these.">
    {#snippet tools()}
      <span class="flex gap-1">
        <button type="button" class="btn-ghost" onclick={copyJson}><Copy size={14} /> Copy</button>
        <button type="button" class="btn-ghost" onclick={pasteJson}><ClipboardText size={14} /> Paste</button>
      </span>
    {/snippet}
    <div class="flex flex-col gap-4 p-4">
      <label class="field">
        <span class="text-xs text-muted">Start from</span>
        <div class="flex gap-2">
          <select class="input flex-1" value="" onchange={startFrom} aria-label="Start from a theme">
            <option value="" disabled>Pick a theme to copy its colours…</option>
            {#each THEMES as th (th.id)}<option value={th.id}>{th.name}</option>{/each}
          </select>
          <button
            type="button"
            class="btn-ghost"
            title="Reset to {THEMES.find((x) => x.id === startId)?.name}"
            onclick={() => set(customFrom(startId))}
          >
            <ArrowCounterClockwise size={14} /> Reset
          </button>
        </div>
      </label>

      <div>
        <p class="sub">Interface</p>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {#each INTERFACE as f (f.key)}
            <div class="colour">
              <input
                type="color"
                class="swatch"
                aria-label={f.label}
                value={custom[f.key]}
                oninput={(e) => set({ [f.key]: (e.currentTarget as HTMLInputElement).value })}
              />
              <span class="min-w-0 flex-1">
                <span class="block text-xs text-muted">{f.label}</span>
                {#key custom[f.key]}
                  <input
                    class="hex"
                    value={custom[f.key]}
                    spellcheck="false"
                    aria-label="{f.label} hex"
                    onchange={(e) => hexInput(e, (v) => set({ [f.key]: v }))}
                  />
                {/key}
              </span>
            </div>
          {/each}
        </div>
        <p class="mt-2 text-xs text-faint">
          Light or dark follows the background. Surfaces, borders and status colours are worked out from these.
        </p>
      </div>

      <div>
        <p class="sub">Terminal colours</p>
        <div class="ansi">
          {#each [0, 8] as offset (offset)}
            <span class="row-label">{offset ? "Bright" : "Normal"}</span>
            {#each ANSI_KEYS.slice(offset, offset + 8) as k, i (k)}
              <label class="ansi-cell" title="{offset ? 'Bright ' : ''}{ANSI_NAMES[i]} · {custom.ansi[k]}">
                <input
                  type="color"
                  class="swatch"
                  aria-label="{offset ? 'Bright ' : ''}{ANSI_NAMES[i]}"
                  value={custom.ansi[k]}
                  oninput={(e) => setAnsi(k, (e.currentTarget as HTMLInputElement).value)}
                />
                <span class="text-xs text-faint">{ANSI_NAMES[i]}</span>
              </label>
            {/each}
          {/each}
        </div>
      </div>
    </div>
  </Group>
{/if}

<style>
  .sub {
    margin-bottom: 6px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .new {
    min-height: 118px;
    padding: 14px;
    text-align: left;
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius);
  }
  .new:hover {
    border-color: var(--accent);
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    gap: 10px;
  }
  .colour {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .hex {
    width: 100%;
    font-family: var(--font-mono);
    font-size: 12.5px;
    color: var(--text);
    background: transparent;
    outline: none;
  }
  /* Colour inputs drawn as rounded swatches; clicking opens the colour picker. */
  .swatch {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    padding: 0;
    cursor: pointer;
    background: none;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    appearance: none;
    transition: transform var(--dur-fast) var(--ease-spring);
  }
  .swatch:hover {
    transform: scale(1.08);
  }
  .swatch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .swatch::-webkit-color-swatch-wrapper {
    padding: 0;
  }
  .swatch::-webkit-color-swatch {
    border: none;
    border-radius: calc(var(--radius-sm) - 1px);
  }
  .ansi {
    display: grid;
    grid-template-columns: auto repeat(8, minmax(0, 1fr));
    gap: 8px 6px;
    align-items: center;
  }
  .row-label {
    padding-right: 6px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .ansi-cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    min-width: 0;
  }
  .ansi-cell .swatch {
    width: 100%;
    max-width: 40px;
    height: 26px;
  }
</style>
