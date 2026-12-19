/** The theme a terminal is drawn in: the one set for its shell, else the app's. */
import { builtIn, type ThemeSpec } from "$lib/design/themes";
import { shellOptions } from "./shelloptions.svelte";
import type { TabTarget } from "./terminal-session.svelte";

export function sessionSpec(target: TabTarget, app: ThemeSpec): ThemeSpec {
  const own = target.kind === "local" ? shellOptions.of(target.shellId).theme : null;
  return own ? builtIn(own) : app;
}
