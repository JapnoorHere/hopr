/** Reactive terminal preferences, saved per device. */
import { readJson, readText, writeJson, writeText } from "$lib/storage";
import { FONT_SIZE, parsePrefs, type TerminalPrefs } from "./prefs";

const KEY = "hopr.terminal";
/** Set once the new look's font has had its turn. */
const LOOK_KEY = "hopr.terminal.look";

/** Someone who never chose a font gets the new one, once; a font they chose stays. */
function moveToNewLook() {
  if (readText(LOOK_KEY) === "2") return;
  writeText(LOOK_KEY, "2");
  const saved = readJson<Record<string, unknown> | null>(
    KEY,
    (v) => v as Record<string, unknown> | null,
    null,
  );
  if (!saved || (saved.fontFamily !== undefined && saved.fontFamily !== "Commit Mono")) return;
  const { fontFamily: _font, lineHeight, ...kept } = saved;
  writeJson(KEY, lineHeight === undefined || lineHeight === 1.2 ? kept : { ...kept, lineHeight });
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
    const size = step === 0 ? 14 : this.current.fontSize + step;
    this.update({ fontSize: Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size)) });
  }
}

export const prefs = new PrefsStore();
