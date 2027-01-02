/** Terminal preferences (HOPSH_PLAN T10, T14, T16). Per device, stored in localStorage. */

/** Fonts that come with Hopsh; any installed one can be used too. */
export const FONTS = [
  "Google Sans Code Variable",
  "JetBrains Mono Variable",
  "Geist Mono Variable",
  "Commit Mono",
] as const;

/** A font family name, safe to put between quotes in CSS. */
const fontName = (v: unknown, d: string): string =>
  typeof v === "string" && /^[^"'\\;{}<>\p{Cc}]{1,80}$/u.test(v) ? v : d;

export interface TerminalPrefs {
  /** One of ours or a font installed on this computer. */
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  cursorStyle: "bar" | "block" | "underline";
  cursorBlink: boolean;
  /** The cursor slides to each new position (full motion only). */
  cursorGlide: boolean;
  scrollback: number;
  copyOnSelect: boolean;
  /** `;;` on an empty line opens the snippet picker. */
  snippetKeys: boolean;
  /** The rest of a command as dim text while you type it. */
  suggest: boolean;
  /** Links, addresses, paths and errors stand out in output the program left plain. */
  colorOutput: boolean;
  /** After a known error, offer the command that helps. */
  quickFixes: boolean;
  /** Ask before a command that is hard to take back runs on a production host. */
  guardProduction: boolean;
  /** Ctrl+R searches Hopsh's history instead of the shell's. */
  historySearch: boolean;
  /** Ctrl+C copies a selection (else interrupts) and Ctrl+V pastes, like Windows Terminal. */
  smartCopyPaste: boolean;
  /** A Mac's Option key acts as Alt in the terminal. Off: it types characters like | and @. */
  optionIsAlt: boolean;
  /** Draw with the graphics card. "auto" leaves it where there is no real one. */
  gpu: "auto" | "on" | "off";
  /** Right-click opens a menu, or copies the selection and else pastes. */
  rightClick: "menu" | "paste";
  /** Copy, Find and Save next to text just selected. */
  selectionBar: boolean;
  /** Show pictures programs draw (Sixel, iTerm2). */
  images: boolean;
  /** Speak the terminal's text through a screen reader (slower on heavy output). */
  screenReader: boolean;
  /** Ask before pasting several lines or a very long text (off: paste straight away). */
  confirmPaste: boolean;
  /** Ctrl + mouse wheel and touchpad pinch change the terminal font size (as in VS Code). */
  wheelZoom: boolean;
  bell: "none" | "visual" | "sound";
  /** Background brightness over the theme's, 0..100 (0 = the theme's own). */
  bgLift: number;
  /** What a remote program writing the clipboard (OSC 52) may do. */
  osc52: "deny" | "ask" | "allow";
  /** Local shells report their folder and commands to Hopsh (nothing is written to disk). */
  shellIntegration: boolean;
  /** Terminals come back with their text after a restart (kept encrypted). */
  restoreText: boolean;
  /** Ctrl+Tab goes through the terminals by last use, or as they are listed. */
  tabOrder: "recent" | "list";
  /** Ask before closing a tab, pane or window that still runs something. */
  confirmClose: boolean;
  /** Lift text colours to at least this contrast; 0 picks by theme, 1 leaves them alone. */
  minContrast: 0 | 1 | 3 | 4.5 | 7;
  /** Around commands (needs shell integration): only a line, or how each one ended, its
   *  actions and the pinned command. */
  blocks: "off" | "separators" | "full";
}

export const DEFAULT_PREFS: TerminalPrefs = {
  fontFamily: FONTS[0],
  fontSize: 15,
  lineHeight: 1.45,
  cursorStyle: "bar",
  cursorBlink: true,
  cursorGlide: true,
  scrollback: 10_000,
  copyOnSelect: false,
  snippetKeys: true,
  suggest: true,
  colorOutput: true,
  quickFixes: true,
  guardProduction: true,
  historySearch: false,
  smartCopyPaste: true,
  optionIsAlt: false,
  gpu: "auto",
  rightClick: "menu",
  selectionBar: false,
  images: true,
  screenReader: false,
  confirmPaste: true,
  wheelZoom: true,
  bell: "visual",
  osc52: "ask",
  shellIntegration: true,
  restoreText: false,
  tabOrder: "recent",
  confirmClose: true,
  minContrast: 0,
  blocks: "full",
  bgLift: 0,
};

export const MIN_CONTRASTS = [0, 1, 3, 4.5, 7] as const;
export const FONT_SIZE = { min: 8, max: 32 };
export const SCROLLBACK = { min: 1_000, max: 100_000 };

const clamp = (n: unknown, lo: number, hi: number, d: number) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
const oneOf = <T extends string>(v: unknown, opts: readonly T[], d: T): T =>
  opts.includes(v as T) ? (v as T) : d;
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

/** Validate anything (stored JSON, an imported file) into complete prefs. */
export function parsePrefs(raw: unknown): TerminalPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_PREFS;
  return {
    fontFamily: fontName(r.fontFamily, d.fontFamily),
    fontSize: Math.round(clamp(r.fontSize, FONT_SIZE.min, FONT_SIZE.max, d.fontSize)),
    lineHeight: Math.round(clamp(r.lineHeight, 1, 2, d.lineHeight) * 100) / 100,
    cursorStyle: oneOf(r.cursorStyle, ["bar", "block", "underline"] as const, d.cursorStyle),
    cursorBlink: bool(r.cursorBlink, d.cursorBlink),
    cursorGlide: bool(r.cursorGlide, d.cursorGlide),
    scrollback: Math.round(clamp(r.scrollback, SCROLLBACK.min, SCROLLBACK.max, d.scrollback)),
    copyOnSelect: bool(r.copyOnSelect, d.copyOnSelect),
    snippetKeys: bool(r.snippetKeys, d.snippetKeys),
    suggest: bool(r.suggest, d.suggest),
    colorOutput: bool(r.colorOutput, d.colorOutput),
    quickFixes: bool(r.quickFixes, d.quickFixes),
    guardProduction: bool(r.guardProduction, d.guardProduction),
    historySearch: bool(r.historySearch, d.historySearch),
    optionIsAlt: bool(r.optionIsAlt, d.optionIsAlt),
    gpu: oneOf(r.gpu, ["auto", "on", "off"] as const, d.gpu),
    smartCopyPaste: bool(r.smartCopyPaste, d.smartCopyPaste),
    rightClick: oneOf(r.rightClick, ["menu", "paste"] as const, d.rightClick),
    selectionBar: bool(r.selectionBar, d.selectionBar),
    images: bool(r.images, d.images),
    screenReader: bool(r.screenReader, d.screenReader),
    confirmPaste: bool(r.confirmPaste, d.confirmPaste),
    wheelZoom: bool(r.wheelZoom, d.wheelZoom),
    bell: oneOf(r.bell, ["none", "visual", "sound"] as const, d.bell),
    osc52: oneOf(r.osc52, ["deny", "ask", "allow"] as const, d.osc52),
    shellIntegration: bool(r.shellIntegration, d.shellIntegration),
    restoreText: bool(r.restoreText, d.restoreText),
    tabOrder: oneOf(r.tabOrder, ["recent", "list"] as const, d.tabOrder),
    confirmClose: bool(r.confirmClose, d.confirmClose),
    minContrast: MIN_CONTRASTS.find((v) => v === r.minContrast) ?? d.minContrast,
    blocks: oneOf(r.blocks, ["off", "separators", "full"] as const, d.blocks),
    bgLift: Math.round(clamp(r.bgLift, 0, 100, d.bgLift)),
  };
}

/** Saved preferences of an older look, without what was only its default. */
export function movedPrefs(saved: Record<string, unknown>, look: number): Record<string, unknown> {
  const p = { ...saved };
  if (look < 2 && p.fontFamily === "Commit Mono") {
    delete p.fontFamily;
    if (p.lineHeight === 1.2) delete p.lineHeight;
  }
  if (p.fontSize === 14) delete p.fontSize;
  if (p.lineHeight === 1.35) delete p.lineHeight;
  return p;
}

/** OSC 52 payload `c;<base64>` → text to copy, or null for queries/invalid data. */
export function decodeOsc52(data: string): string | null {
  const [, payload] = data.split(";", 2);
  if (!payload || payload === "?") return null; // reading the clipboard is never allowed
  try {
    const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}
