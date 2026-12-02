<script lang="ts">
/** The look: whose theme, which one, spacing and motion. */
import { appearance } from "$lib/design/appearance.svelte";
import { DENSITIES, type Density, MOTIONS } from "$lib/design/theme";
import { t } from "$lib/i18n/i18n.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import ThemePicker from "./ThemePicker.svelte";
import ThemeScope from "./ThemeScope.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";

const densities = $derived(
  (Object.keys(DENSITIES) as Density[]).map((d) => ({ id: d, label: t(`density.${d}`) })),
);
const motions = $derived(MOTIONS.map((m) => ({ id: m, label: t(`motion.${m}`) })));

/** Which end the sample is at; a change of motion sends it across. */
let there = $state(false);
</script>

<Group plain><ThemeScope /></Group>
<ThemePicker />
<Group title="Spacing and motion">
  <Row label={t("settings.density")} help="How much room lists and buttons take.">
    <Segmented compact label="Density" options={densities} value={appearance.current.density} onchange={(density) => appearance.update({ density })} />
  </Row>
  <Row label={t("settings.motion")} help={t("settings.motionHint")}>
    <Segmented compact label="Motion" options={motions} value={appearance.current.motion} onchange={(motion) => (appearance.update({ motion }), setTimeout(() => (there = !there), 60))} />
  </Row>
  <Row label="Sample" help="How things move with this choice." sub>
    <button type="button" class="sample" class:there aria-label="Play the sample" onclick={() => (there = !there)}><i></i></button>
  </Row>
</Group>

<style>
  .sample {
    position: relative;
    width: 200px;
    height: 36px;
    background: var(--surface-2);
    border-radius: 999px;
  }
  .sample i {
    position: absolute;
    top: 6px;
    left: 6px;
    width: 44px;
    height: 24px;
    background: var(--accent);
    border-radius: 999px;
    transition: transform var(--dur-slow) var(--ease-spring);
  }
  .sample.there i {
    transform: translateX(144px);
  }
</style>
