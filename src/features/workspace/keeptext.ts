/** Keep the text of open terminals for the next start (a setting, off by default). It is
 *  encrypted with the vault, and only the terminals of the last session are kept. */
import { prefs } from "$features/terminal/prefs.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { commands, inTauri } from "$lib/ipc";
import type { SavedWorkspace } from "./snapshot";

const EVERY_MS = 20_000;

/** How much of each terminal had arrived when its text was last saved. */
const savedAt = new Map<string, number>();

async function save() {
  await Promise.all(
    sessions.list.map(async (s) => {
      if (savedAt.get(s.key) === s.bytesIn) return;
      const text = s.keepable();
      if (!text) return;
      const size = s.bytesIn;
      const r = await commands.scrollbackSave(s.key, text);
      if (r.status === "ok") savedAt.set(s.key, size);
    }),
  );
}

/** Save now (the window is closing). */
export async function keepText() {
  if (inTauri && prefs.current.restoreText) await save();
}

/** Save now and then while the vault is open. Returns how to stop. */
export function keepTextRunning(): () => void {
  if (!inTauri || !prefs.current.restoreText) return () => {};
  const timer = setInterval(() => void save(), EVERY_MS);
  return () => clearInterval(timer);
}

/** The kept text of a saved layout's terminals, by key. */
export async function keptText(ws: SavedWorkspace): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!inTauri || !prefs.current.restoreText) return out;
  const keys = ws.tabs.flatMap((t) => t.keys ?? []);
  await Promise.all(
    keys.map(async (key) => {
      const r = await commands.scrollbackLoad(key);
      if (r.status === "ok" && r.data) out.set(key, r.data);
    }),
  );
  return out;
}

/** Delete what was kept, except for terminals open now (`all`: those too, the setting was turned
 *  off). */
export async function dropText(all = false) {
  if (all) savedAt.clear();
  if (inTauri) await commands.scrollbackKeep(all ? [] : sessions.list.map((s) => s.key));
}
