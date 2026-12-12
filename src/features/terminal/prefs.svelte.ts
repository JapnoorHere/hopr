/** Reactive terminal preferences, saved per device. */
import { readJson, readText, writeJson, writeText } from "$lib/storage";
import { DEFAULT_PREFS, FONT_SIZE, movedPrefs, parsePrefs, type TerminalPrefs } from "./prefs";

const KEY = "hopsh.terminal";
/** Which look the saved preferences were moved to. */
const LOOK_KEY = "hopsh.terminal.look";

/** People who never chose a font or size get the ones of the new look, once. */
function moveToNewLook() {
  const look = Number(readText(LOOK_KEY)) || 1;
  if (look >= 3) return;
  writeText(LOOK_KEY, "3");
  const saved = readJson<Record<string, unknown> | null>(
    KEY,
    (v) => v as Record<string, unknown> | null,
    null,
  );
  if (saved) writeJson(KEY, movedPrefs(saved, look));
}
moveToNewLook();

class PrefsStore {
  current = $state<TerminalPrefs>(readJson(KEY, parsePrefs, parsePrefs(null)));

  /** Read the saved preferences again (another window changed them). */
  reload() {
    this.current = readJson(KEY, parsePrefs, parsePrefs(null));
  }

  update(patch: Partial<TerminalPrefs>) {
    this.current = parsePrefs({ ...this.current, ...patch });
    writeJson(KEY, this.current);
  }

  zoom(step: number) {
    const size = step === 0 ? DEFAULT_PREFS.fontSize : this.current.fontSize + step;
    this.update({ fontSize: Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size)) });
  }
}

export const prefs = new PrefsStore();
