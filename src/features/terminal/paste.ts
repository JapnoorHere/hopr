/** Paste safety (HOPSH_PLAN §9.4): multi-line or very long pastes are confirmed first,
 *  because every newline runs a command. */

export const LONG_PASTE_CHARS = 2000;

export interface PasteCheck {
  confirm: boolean;
  lines: number;
}

export function checkPaste(text: string): PasteCheck {
  // A single trailing newline is how most copies end; it still executes, so it counts.
  const lines = text.split(/\r\n|\r|\n/).length - (/(\r\n|\r|\n)$/.test(text) ? 1 : 0);
  const multiline = /[\r\n]/.test(text);
  return { confirm: multiline || text.length > LONG_PASTE_CHARS, lines: Math.max(1, lines) };
}

/** Paths as text a shell reads as separate arguments: quoted when they need it. */
export function quotePaths(paths: string[], shell: string): string {
  const windows = /^(pwsh|powershell|cmd)$/.test(shell);
  return paths
    .map((raw) => {
      // Git Bash and WSL name drives their own way.
      const drive = /^([A-Za-z]):[\\/](.*)$/.exec(raw);
      let p = raw;
      if (drive && shell === "git-bash") p = `/${drive[1]?.toLowerCase()}/${drive[2]}`;
      if (drive && shell.startsWith("wsl:")) p = `/mnt/${drive[1]?.toLowerCase()}/${drive[2]}`;
      if (p !== raw) p = p.replaceAll("\\", "/");
      if (/^[\w@%+=:,./\\~-]+$/.test(p) && (windows || !p.includes("\\"))) return p;
      if (shell === "cmd") return `"${p}"`;
      if (windows) return `'${p.replaceAll("'", "''")}'`;
      return `'${p.replaceAll("'", "'\\''")}'`;
    })
    .join(" ");
}

/**
 * Smart copy and paste, as in Windows Terminal: Ctrl+C copies when text is selected (and
 * clears the selection, so the next Ctrl+C interrupts), otherwise it reaches the shell as
 * an interrupt; Ctrl+V pastes. Returns what the key should do, or null to let it through.
 */
export function smartKey(
  e: {
    type: string;
    key: string;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    metaKey: boolean;
  },
  smart: boolean,
  hasSelection: boolean,
): "copy" | "paste" | null {
  if (!smart || e.type !== "keydown" || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey)
    return null;
  const k = e.key.toLowerCase();
  if (k === "c") return hasSelection ? "copy" : null;
  if (k === "v") return "paste";
  return null;
}
