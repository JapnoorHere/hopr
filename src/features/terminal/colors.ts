/** The theme a terminal is drawn in: the one set for its host or shell, else the app's. */
import { builtIn, THEMES, type ThemeId, type ThemeSpec } from "$lib/design/themes";
import { hostOptions } from "./hostoptions";
import { shellOptions } from "./shelloptions.svelte";
import type { TabTarget } from "./terminal-session.svelte";

export function sessionSpec(target: TabTarget, app: ThemeSpec): ThemeSpec {
  const own =
    target.kind === "local" ? shellOptions.of(target.shellId).theme : hostOptions(target)?.theme;
  const known = THEMES.some((t) => t.id === own);
  return own && known ? builtIn(own as ThemeId) : app;
}
