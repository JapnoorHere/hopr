/** What a glance at a server says, as meters (pure, tested). */
import type { Glance } from "$lib/ipc";

export type Level = "ok" | "high" | "full";

export interface Meter {
  id: string;
  name: string;
  value: string;
  /** 0 to 1; null when there is nothing to measure against. */
  part: number | null;
  level: Level;
}

/** Fullest disks shown; the rest would only push the others away. */
const DISKS = 3;

export const levelOf = (part: number): Level =>
  part >= 0.95 ? "full" : part >= 0.85 ? "high" : "ok";

const percent = (part: number) => `${Math.round(part * 100)}%`;

export function meters(g: Glance, size: (bytes: number) => string): Meter[] {
  const out: Meter[] = [];
  const cores = g.cores ? `${g.cores} core${g.cores === 1 ? "" : "s"}` : "";
  // A Mac tells its load only: a load as high as its cores is a full processor.
  const cpu =
    g.cpu ?? (g.load !== null && g.cores ? Math.min(100, (g.load / g.cores) * 100) : null);
  if (cpu !== null) {
    const part = cpu / 100;
    out.push({
      id: "cpu",
      name: cores ? `Processor · ${cores}` : "Processor",
      value: g.load !== null ? `${percent(part)} · load ${g.load.toFixed(2)}` : percent(part),
      part,
      // A busy processor is doing its job; only a queue behind it is a warning.
      level: g.load !== null && g.cores && g.load > g.cores * 1.5 ? "high" : "ok",
    });
  }
  if (g.memory) {
    const part = g.memoryUsed === null ? null : g.memoryUsed / g.memory;
    out.push({
      id: "memory",
      name: "Memory",
      value: g.memoryUsed === null ? size(g.memory) : `${size(g.memoryUsed)} of ${size(g.memory)}`,
      part,
      level: part === null ? "ok" : levelOf(part),
    });
  }
  for (const d of g.disks.slice(0, DISKS)) {
    const [used, total] = [d.used ?? 0, d.total ?? 0];
    if (!total) continue;
    const part = used / total;
    out.push({
      id: `disk:${d.mount}`,
      name: d.mount === "/" ? "Disk" : `Disk ${d.mount}`,
      value: `${size(used)} of ${size(total)}`,
      part,
      level: levelOf(part),
    });
  }
  return out;
}

/** "3 days", "5 hours", "12 minutes". */
export function since(seconds: number): string {
  const [n, unit] =
    seconds >= 172_800
      ? [seconds / 86_400, "day"]
      : seconds >= 7200
        ? [seconds / 3600, "hour"]
        : [seconds / 60, "minute"];
  const whole = Math.max(1, Math.floor(n));
  return `${whole} ${unit}${whole === 1 ? "" : "s"}`;
}
