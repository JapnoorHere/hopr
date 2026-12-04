/** What a tab is called: the name you gave it, else what the program says, else the target. */

/** Longest title kept from a program. */
const MAX = 120;

/**
 * A title set by a program (OSC 0/2) as a tab can show it, or null when it says nothing new.
 * Windows consoles announce the shell's own path ("C:\…\pwsh.exe"), which isn't a title.
 */
export function cleanTitle(raw: string): string | null {
  const t = [...raw]
    .filter((c) => c >= " " && c !== "\x7f")
    .join("")
    .trim()
    .replace(/^(Administrator|Select): /, "")
    // Git Bash puts the name of its system before the folder.
    .replace(/^(MINGW32|MINGW64|UCRT64|CLANG64|MSYS):(?=\/)/, "")
    .slice(0, MAX);
  if (!t || /^("?[a-z]:\\|\/).*\.exe"?$/i.test(t)) return null;
  // "C:\WINDOWS\system32\cmd.exe - ping -n 5 host": the command is the useful part.
  const running = /\.exe"? +- (.+)$/i.exec(t);
  return running?.[1] ?? t;
}

/** The last part of a path, for "where is this shell": "~" at home, "/" at the root. */
export function folderName(path: string | null): string | null {
  if (!path) return null;
  const clean = path.replace(/[\\/]+$/, "");
  if (!clean) return "/";
  return clean.split(/[\\/]/).pop() || clean;
}
