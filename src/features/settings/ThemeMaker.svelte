<script lang="ts">
/**
 * Make a theme: a tint, how strong it is, and an accent; light, dark and everything on screen is
 * worked out from those. Or choose every colour by hand, as in a theme file from someone else.
 */
import { readClipboard } from "$lib/clipboard";
import { appearance } from "$lib/design/appearance.svelte";
import { type Ansi16, hexToOklch, oklchToHex } from "$lib/design/palettes";
import {
  ACCENTS,
  ANSI_KEYS,
  type CustomTheme,
  customSpec,
  type FixedTheme,
  normalizeHex,
  type OwnTheme,
  parseCustom,
  type Shade,
} from "$lib/design/themes";
import { ClipboardText, Copy } from "$lib/icons";
import Segmented from "$lib/ui/Segmented.svelte";
import { toast } from "$lib/ui/toast.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Slider from "./ui/Slider.svelte";

let { custom, shade }: { custom: CustomTheme; shade: Shade } = $props();

const HUES = [0, 25, 50, 75, 110, 145, 175, 205, 235, 265, 295, 330];
const FIELDS = [
  { key: "bg", label: "Background" },
  { key: "text", label: "Text" },
  { key: "accent", label: "Accent" },
] as const;
const NAMES = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];
const WAYS = [
  { id: "own", label: "Simple" },
  { id: "fixed", label: "Every colour" },
] as const;

const set = (next: CustomTheme) => appearance.update({ theme: "custom", custom: next });

/** From one way of making a theme to the other, as close as it gets. */
function turn(way: "own" | "fixed") {
  if (way === "fixed" && !("bg" in custom)) {
    const { bg, text, accent, ansi } = customSpec(custom, shade);
    set({ bg, text, accent, ansi });
  } else if (way === "own" && "bg" in custom) {
    const [, c, h] = hexToOklch(custom.bg);
    set({ hue: Math.round(h), strength: Math.min(1, c / 0.034), accent: custom.accent });
  }
}

/** The hex field takes six digits, with or without the hash; anything else snaps back. */
function typed(e: Event & { currentTarget: HTMLInputElement }, apply: (v: string) => void) {
  const v = normalizeHex(e.currentTarget.value);
  if (v) apply(v);
  else e.currentTarget.value = e.currentTarget.defaultValue;
}

async function copy() {
  await navigator.clipboard.writeText(JSON.stringify(custom, null, 2));
  toast.success("Theme copied. Paste it here on another computer, or send it to someone");
}
async function paste() {
  try {
    const theme = parseCustom(JSON.parse(await readClipboard()));
    if (!theme) throw new Error("not a theme");
    set(theme);
    toast.success("Theme pasted");
  } catch {
    toast.error("There is no Hopr theme on the clipboard");
  }
}
</script>

{#snippet own(c: OwnTheme)}
  <Row label="Tint" help="The colour of the window around your work.">
    <span class="dots" role="radiogroup" aria-label="Tint">
      {#each HUES as hue (hue)}
        <button type="button" role="radio" class="dot" aria-checked={Math.abs(c.hue - hue) < 8} aria-label="Tint {hue}°" style:background={oklchToHex(0.72, 0.13, hue)} onclick={() => set({ ...c, hue })}></button>
      {/each}
    </span>
  </Row>
  <Slider label="Strength" help="None is plain grey." min={0} max={100} step={5} value={Math.round(c.strength * 100)} shown={c.strength ? `${Math.round(c.strength * 100)}%` : "None"} onchange={(v) => set({ ...c, strength: v / 100 })} />
  <Row label="Accent" help="Links, switches and what is selected.">
    <span class="dots" role="radiogroup" aria-label="Accent">
      {#each ACCENTS as accent (accent)}
        <button type="button" role="radio" class="dot" aria-checked={c.accent === accent} aria-label="Accent {accent}" style:background={accent} onclick={() => set({ ...c, accent })}></button>
      {/each}
      <input type="color" class="swatch" aria-label="Another accent" title="Another colour" value={c.accent} oninput={(e) => set({ ...c, accent: e.currentTarget.value })} />
    </span>
  </Row>
{/snippet}

{#snippet fixed(c: FixedTheme)}
  {#each FIELDS as f (f.key)}
    <Row label={f.label}>
      {#key c[f.key]}
        <input class="input hex" value={c[f.key]} spellcheck="false" aria-label="{f.label} as hex" onchange={(e) => typed(e, (v) => set({ ...c, [f.key]: v }))} />
      {/key}
      <input type="color" class="swatch" aria-label={f.label} value={c[f.key]} oninput={(e) => set({ ...c, [f.key]: e.currentTarget.value })} />
    </Row>
  {/each}
  {#each [0, 8] as offset (offset)}
    <Row label={offset ? "Bright terminal colours" : "Terminal colours"} help={offset ? undefined : "The 16 colours programs print in."}>
      {#each ANSI_KEYS.slice(offset, offset + 8) as k, i (k)}
        <input type="color" class="swatch" aria-label="{offset ? 'Bright ' : ''}{NAMES[i]}" title="{offset ? 'Bright ' : ''}{NAMES[i]}" value={c.ansi[k]} oninput={(e) => set({ ...c, ansi: { ...c.ansi, [k]: e.currentTarget.value } as Ansi16 })} />
      {/each}
    </Row>
  {/each}
{/snippet}

<Group title="Your theme">
  {#snippet tools()}
    <span class="flex gap-1">
      <button type="button" class="btn-ghost btn-sm" onclick={copy}><Copy size={16} />Copy</button>
      <button type="button" class="btn-ghost btn-sm" onclick={paste}><ClipboardText size={16} />Paste</button>
    </span>
  {/snippet}
  <Row label="Choose" help={"bg" in custom ? "Looks the same in light and dark." : "Works in light and in dark."}>
    <Segmented label="How to make it" compact options={WAYS} value={"bg" in custom ? "fixed" : "own"} onchange={turn} />
  </Row>
  {#if "bg" in custom}{@render fixed(custom)}{:else}{@render own(custom)}{/if}
</Group>

<style>
  .dots {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: flex-end;
  }
  .dot {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    transition:
      box-shadow var(--dur-fast) var(--ease-out),
      transform var(--dur-fast) var(--ease-out);
  }
  .dot:hover {
    transform: scale(1.1);
  }
  .dot[aria-checked="true"] {
    box-shadow:
      0 0 0 2px var(--bg),
      0 0 0 4px var(--accent);
  }
  .hex {
    width: 118px;
    font-family: var(--font-mono);
  }
  .swatch {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    padding: 0;
    cursor: pointer;
    background: none;
    border: 0;
    border-radius: 50%;
    box-shadow: 0 0 0 1px var(--border-control);
    appearance: none;
  }
  .swatch::-webkit-color-swatch-wrapper {
    padding: 0;
  }
  .swatch::-webkit-color-swatch {
    border: 0;
    border-radius: 50%;
  }
  .swatch:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
