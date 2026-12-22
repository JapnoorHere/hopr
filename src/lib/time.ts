/** Times as people say them: "5 min ago", "Yesterday", "12 Mar". */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

/** How long ago `iso` was, short enough for a table column. "" for nothing or a bad date. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  const at = iso ? Date.parse(iso) : Number.NaN;
  if (Number.isNaN(at)) return "";
  const past = now - at;
  if (past < MIN) return "Just now";
  if (past < HOUR) return `${Math.floor(past / MIN)} min ago`;
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days === 0) return `${Math.floor(past / HOUR)} h ago`;
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Date(at).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** The full date and time, for tooltips. */
export function fullTime(iso: string | null | undefined): string {
  const at = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(at)
    ? ""
    : new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A length of time: "45 s", "12 min", "3 h 5 min". */
export function span(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

/** The day `iso` was on, as a heading: "Today", "Yesterday", "Monday 21 December". */
export function day(iso: string, now = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Date(at).toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

/** The time of day: "14:05". */
export function clockTime(iso: string): string {
  const at = Date.parse(iso);
  return Number.isNaN(at)
    ? ""
    : new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** Items under a heading for each day, in the order given. */
export function byDay<T>(items: T[], at: (item: T) => string, now = Date.now()) {
  const out: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const d = day(at(it), now);
    const last = out.at(-1);
    if (last?.day === d) last.items.push(it);
    else out.push({ day: d, items: [it] });
  }
  return out;
}
