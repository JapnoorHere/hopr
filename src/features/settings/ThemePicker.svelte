<script lang="ts">
/** The theme: light or dark, one of ours or your own, and the choices that go with any of them. */
import { appearance } from "$lib/design/appearance.svelte";
import { FAMILIES, type FamilyId, MODES, type Mode } from "$lib/design/theme";
import { customSpec, family, familySpec, isDark, TERMINAL_SETS } from "$lib/design/themes";
import { Desktop, Moon, PaintBrush, Sun } from "$lib/icons";
import Segmented from "$lib/ui/Segmented.svelte";
import ThemeCard from "./ThemeCard.svelte";
import ThemeMaker from "./ThemeMaker.svelte";
import Choice from "./ui/Choice.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";
import Switch from "./ui/Switch.svelte";

const cur = $derived(appearance.current);
// One value each, so picking another theme doesn't work out every preview again.
const dark = $derived(isDark(appearance.spec));
const black = $derived(cur.black);
const safe = $derived(cur.safe);
const shade = $derived({ dark, black, safe });
const previews = $derived(FAMILIES.map((f) => ({ ...f, spec: familySpec(f, shade) })));
/** A theme card can be the chosen one (not while the profile follows Hopr's: that card is). */
const chosen = $derived(appearance.editsApp || appearance.own);

const MODE_NAMES: Record<Mode, { label: string; icon: typeof Sun }> = {
  system: { label: "Same as Windows", icon: Desktop },
  light: { label: "Light", icon: Sun },
  dark: { label: "Dark", icon: Moon },
};
const modes = MODES.map((id) => ({ id, ...MODE_NAMES[id] }));
const terminals = [
  { value: "", label: "Same as the theme" },
  ...TERMINAL_SETS.map((s) => ({ value: s.id as string, label: s.name })),
];

/** Your own theme starts from the one in use. */
function startOwn() {
  const from = family(cur.theme === "custom" ? "hopr" : (cur.theme as FamilyId));
  appearance.update({
    theme: "custom",
    custom: cur.custom ?? { hue: from.hue, strength: from.light, accent: from.accent },
  });
}
</script>

{#snippet cards(known: boolean)}
  {#each previews.filter((f) => "known" in f === known) as f (f.id)}
    <ThemeCard theme={f.spec} note={f.feel} selected={chosen && cur.theme === f.id} onpick={() => appearance.update({ theme: f.id })} />
  {/each}
{/snippet}

<Group plain>
  <Segmented label="Light or dark" compact options={modes} value={cur.mode} onchange={(mode) => appearance.update({ mode })} />
</Group>

<Group title="Theme" help="Colours the whole app and every terminal." plain>
  <div role="radiogroup" aria-label="Theme" class="cards">
    {#if !appearance.editsApp}
      <!-- The profile's theme: following Hopr's is a choice like any other. -->
      <ThemeCard theme={{ ...appearance.appSpec, name: "Same as Hopr" }} selected={!appearance.own} onpick={() => appearance.followApp()} />
    {/if}
    {@render cards(false)}
    {#if cur.custom}
      <ThemeCard theme={customSpec(cur.custom, shade)} note="Made by you" selected={chosen && cur.theme === "custom"} onpick={startOwn} />
    {:else}
      <button type="button" role="radio" aria-checked="false" class="new" onclick={startOwn}>
        <span class="box"><PaintBrush size={22} /></span>
        <span class="name">Make your own</span>
      </button>
    {/if}
    <h3>Well known</h3>
    {@render cards(true)}
  </div>
</Group>

{#if chosen && cur.theme === "custom" && cur.custom}<ThemeMaker custom={cur.custom} {shade} />{/if}

<Group title="Colours">
  <Choice
    label="Terminal colours"
    help="Give terminals a set of their own. A server can have one too, when you edit it."
    value={cur.terminal ?? ""}
    options={terminals}
    onchange={(v) => appearance.update({ terminal: TERMINAL_SETS.find((s) => s.id === v)?.id ?? null })}
  />
  <Switch label="Black in dark mode" help="A true black page, for screens where black is off." checked={cur.black} onchange={(black) => appearance.update({ black })} />
  <Switch label="More contrast" help="Text and edges stand out more." checked={cur.contrast === "high"} onchange={(on) => appearance.update({ contrast: on ? "high" : "normal" })} />
  <Switch label="Blue and orange for good and bad" help="In place of green and red, if those look alike to you." checked={cur.safe} onchange={(safe) => appearance.update({ safe })} />
</Group>

<style>
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(176px, 1fr));
    gap: 14px 16px;
    align-items: start;
  }
  h3 {
    grid-column: 1 / -1;
    margin-top: 6px;
    color: var(--text-muted);
  }
  .new {
    text-align: left;
  }
  .box {
    display: grid;
    place-items: center;
    height: 108px;
    color: var(--text-muted);
    border: 1px dashed var(--border-control);
    border-radius: 16px;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .new:hover .box {
    color: var(--text);
    background: var(--surface-2);
  }
  .name {
    display: block;
    padding: 8px 4px 0;
    font-weight: 500;
  }
</style>
