/** Pure helpers for the Files page and the transfer queue. */
import type { FileRow } from "./rows";

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  return `${formatSize(Math.round(bytesPerSec))}/s`;
}

/** "8 s left", "3 min left", "2 h left". Empty while there is nothing to go by. */
export function timeLeft(bytes: number, bytesPerSec: number): string {
  if (bytes <= 0 || bytesPerSec <= 0) return "";
  const s = Math.ceil(bytes / bytesPerSec);
  if (s < 60) return `${s} s left`;
  if (s < 3600) return `${Math.round(s / 60)} min left`;
  return `${Math.round(s / 3600)} h left`;
}

/** 0o754 → "rwxr-xr--". */
export function modeString(mode: number): string {
  const bits = "rwxrwxrwx";
  let out = "";
  for (let i = 0; i < 9; i++) out += mode & (1 << (8 - i)) ? bits[i] : "-";
  return out;
}

/** Who can get at a file, in words. The widest access wins. */
export function access(mode: number): string {
  if (mode & 0o002) return "Everyone can change";
  if (mode & 0o004) return "Everyone can read";
  if (mode & 0o020) return "Group can change";
  if (mode & 0o040) return "Group can read";
  return "Private";
}

/** "755" or "0755" → 0o755; null if not an octal permission. */
export function parseOctal(text: string): number | null {
  const t = text.trim();
  if (!/^0?[0-7]{3,4}$/.test(t)) return null;
  return Number.parseInt(t, 8);
}

export function octal(mode: number): string {
  return (mode & 0o7777).toString(8).padStart(3, "0");
}

export interface Crumb {
  name: string;
  path: string;
}

/** "/home/me/src" → [{name: "/", path: "/"}, {name: "home", path: "/home"}, …]. */
export function crumbs(path: string): Crumb[] {
  const parts = path.split("/").filter(Boolean);
  const out = [{ name: "/", path: "/" }];
  let acc = "";
  for (const p of parts) {
    acc += `/${p}`;
    out.push({ name: p, path: acc });
  }
  return out;
}

/** The same for a Windows path (`C:\Users\me`, `\\nas\share\x`); "/" paths as above. */
export function localCrumbs(path: string): Crumb[] {
  if (!path.includes("\\") && !/^[A-Za-z]:/.test(path)) return crumbs(path);
  const share = path.startsWith("\\\\");
  const parts = path.split(/[\\/]/).filter(Boolean);
  // A share starts at \\server\share: the server alone can't be opened.
  const first = share ? `\\\\${parts.splice(0, 2).join("\\")}` : (parts.shift() ?? "");
  const out = [{ name: first, path: share ? first : `${first}\\` }];
  let acc = first;
  for (const p of parts) {
    acc += `\\${p}`;
    out.push({ name: p, path: acc });
  }
  return out;
}

export function parentPath(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  const i = trimmed.lastIndexOf("/");
  return i <= 0 ? "/" : trimmed.slice(0, i);
}

export const baseName = (path: string) =>
  path
    .replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .pop() || path;

export type SortKey = "name" | "size" | "modified" | "access";

/** Folders always first; then by the chosen key. */
export function sortEntries(entries: FileRow[], key: SortKey, asc: boolean): FileRow[] {
  const dir = asc ? 1 : -1;
  return [...entries].sort((a, b) => {
    const ad = a.kind === "dir" ? 0 : 1;
    const bd = b.kind === "dir" ? 0 : 1;
    if (ad !== bd) return ad - bd;
    let c = 0;
    if (key === "size") c = a.size - b.size;
    else if (key === "modified") c = (a.modified ?? 0) - (b.modified ?? 0);
    else if (key === "access") c = ((a.mode ?? 0) & 0o777) - ((b.mode ?? 0) & 0o777);
    if (c === 0) {
      c = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    }
    return c * dir;
  });
}

export function filterEntries(entries: FileRow[], showHidden: boolean, query: string): FileRow[] {
  const q = query.trim().toLowerCase();
  return entries.filter(
    (e) => (showHidden || !e.name.startsWith(".")) && (!q || e.name.toLowerCase().includes(q)),
  );
}

/** Shell-quoted for pasting into a terminal. */
export function shellQuote(path: string): string {
  return /^[\w./~-]+$/.test(path) ? path : `'${path.replaceAll("'", `'\\''`)}'`;
}

/** When a file changed: "Today 13:47", "Yesterday 09:12", "12 Mar 09:12", "12 Mar 2024". */
export function fileTime(sec: number | null, now = Date.now()): string {
  if (!sec) return "";
  const at = new Date(sec * 1000);
  const time = at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const day = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(at.getTime())) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  const date = { day: "numeric", month: "short" } as const;
  return at.getFullYear() === new Date(now).getFullYear()
    ? `${at.toLocaleDateString(undefined, date)} ${time}`
    : at.toLocaleDateString(undefined, { ...date, year: "numeric" });
}

/** "app.zip" or "3 items". */
export const countOf = (paths: string[]) =>
  paths.length === 1 ? baseName(paths[0] ?? "") : `${paths.length} items`;
