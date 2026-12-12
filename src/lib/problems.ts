/**
 * What went wrong since Hopsh started, kept in memory for "Report a problem" in Settings. It is
 * never written to disk or sent anywhere: the person reads it and copies it themselves.
 */
const MAX = 40;
const list: { at: Date; text: string }[] = [];

export function noteProblem(text: string) {
  const line = text.replace(/\s+/g, " ").trim().slice(0, 400);
  if (!line) return;
  list.push({ at: new Date(), text: line });
  if (list.length > MAX) list.shift();
}

/** Oldest first, each with its time of day. */
export function problems(): string[] {
  return list.map((p) => `${p.at.toLocaleTimeString([], { hour12: false })}  ${p.text}`);
}

/** Errors nobody caught count too. */
export function watchProblems() {
  window.addEventListener("error", (e) => noteProblem(`${e.message} (${e.filename}:${e.lineno})`));
  window.addEventListener("unhandledrejection", (e) => {
    const r: unknown = e.reason;
    noteProblem(r instanceof Error ? r.message : typeof r === "string" ? r : JSON.stringify(r));
  });
}
