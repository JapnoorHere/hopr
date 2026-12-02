/** The colours a terminal is drawn in: the ones set for its host or shell, else everyone's. */
import { appearance } from "$lib/design/appearance.svelte";
import { type ThemeSpec, terminalSpec } from "$lib/design/themes";
import { hostOptions } from "./hostoptions";
import { shellOptions } from "./shelloptions.svelte";
import type { TabTarget } from "./terminal-session.svelte";

export function sessionSpec(target: TabTarget): ThemeSpec {
  const own =
    target.kind === "local" ? shellOptions.of(target.shellId).theme : hostOptions(target)?.theme;
  const { terminal, spec } = appearance;
  const chosen = terminalSpec(own, spec);
  return chosen === spec ? terminal : chosen;
}
