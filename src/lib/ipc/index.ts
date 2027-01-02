import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { events as all } from "./bindings";

export * from "./bindings";

/** False when the UI runs in a plain browser (vite dev without Tauri, tests). */
export const inTauri: boolean = isTauri();

/**
 * Every event as this window gets it: what is sent to all windows, and what is sent to this one.
 * Tauri's plain `listen` also hears what was meant for other windows, which here may belong to
 * another profile.
 */
export const events: typeof all = inTauri
  ? (Object.fromEntries(
      Object.entries(all).map(([name, event]) => {
        const here = event(getCurrentWindow());
        const to = (target: Parameters<typeof event>[0]) => event(target);
        return [name, Object.assign(to, here)];
      }),
    ) as unknown as typeof all)
  : all;
