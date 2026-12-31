/** The audit log as people read it: sentences, filters and a CSV export (X7). */
import type { AuditEvent } from "$lib/ipc";
import { words } from "$lib/platform";

type Say = (host: string, e: AuditEvent) => string;

/** `host` is the host's name, or "a host" when the event has none. */
const SENTENCES: Record<string, Say> = {
  "vault.unlock": () => "Unlocked Hopsh",
  "vault.unlock_failed": () => "Someone tried to unlock Hopsh and failed",
  "vault.lock": (_, e) => (/inactiv/i.test(e.detail) ? "Hopsh locked itself" : "Locked Hopsh"),
  "vault.recover": () => "Set a new password with the recovery key",
  "vault.password_changed": () => "Changed the password",
  "vault.passwords": () => "Changed how profiles open",
  "vault.forget_device": () => "This computer asks for the password again",
  "session.connect": (h) => `Connected to ${h}`,
  "session.auth_failed": (h) => `${h} refused the login`,
  "host_key.trust": (h) => `Trusted ${h} for the first time`,
  "host_key.replace": (h) => `Accepted a changed key of ${h}`,
  "host_key.blocked": (h) => `Stopped: the key of ${h} had changed`,
  "host_key.forget": () => "Forgot a trusted server",
  "host.copy_password": (h) => `Copied the password of ${h}`,
  "host.delete": (h) => `Deleted ${h}`,
  "hosts.export": () => "Exported servers to a file",
  "key.deploy": (h) => `Installed a key on ${h}`,
  "key.deploy_failed": (h) => `Couldn't install a key on ${h}`,
  "key.delete": () => "Deleted a key",
  "key.certificate": () => "Changed a key's certificate",
  "secret.set": () => "Saved a secret for commands",
  "secret.delete": () => "Deleted a secret for commands",
  "group.run": () => "Ran a command on several servers",
  "tunnel.start": (h) => `Opened a tunnel through ${h}`,
  "history.clear": () => "Cleared the history",
  "backup.create": () => "Made a backup",
  "backup.restore": () => "Restored a backup",
  "sync.enable": () => "Turned sync on",
  "sync.disable": () => "Turned sync off",
  "settings.auto_lock": () => "Changed when Hopsh locks",
  "settings.hello": (_, e) =>
    /off$/.test(e.detail) ? `Turned ${words.hello} off` : `Turned ${words.hello} on`,
  "settings.clipboard_clear": () => "Changed when copied passwords are cleared",
  import: () => "Imported servers",
};

export function sentence(e: AuditEvent): string {
  return SENTENCES[e.kind]?.(e.hostLabel || "a server", e) ?? e.kind;
}

/** Details that only repeat the sentence are left out. */
export function detail(e: AuditEvent): string {
  if (e.detail === e.hostLabel) return "";
  return [
    "host.copy_password",
    "host.delete",
    "sync.disable",
    "vault.lock",
    "vault.unlock_failed",
    "settings.hello",
  ].includes(e.kind)
    ? ""
    : e.detail;
}

/** Worth a second look. */
export const isAlarm = (e: AuditEvent) =>
  e.kind.endsWith("failed") || e.kind === "host_key.blocked" || e.kind === "host_key.replace";

export type AuditFilter = "all" | "alarms" | "access" | "sessions" | "secrets" | "settings";

export const AUDIT_FILTERS: { value: AuditFilter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "alarms", label: "Worth a look" },
  { value: "access", label: "Unlocking" },
  { value: "sessions", label: "Connections" },
  { value: "secrets", label: "Passwords and keys" },
  { value: "settings", label: "Settings and data" },
];

export function matchesFilter(e: AuditEvent, f: AuditFilter): boolean {
  const k = e.kind;
  switch (f) {
    case "all":
      return true;
    case "alarms":
      return isAlarm(e);
    case "access":
      return k.startsWith("vault.");
    case "sessions":
      return /^(session|host_key|tunnel|group)\./.test(k);
    case "secrets":
      return k === "host.copy_password" || /^(key|secret)\./.test(k);
    case "settings":
      return (
        /^(settings|hosts|backup|sync|history)\./.test(k) || k === "host.delete" || k === "import"
      );
  }
}

function field(v: string): string {
  // A leading = or @ would run as a formula in a spreadsheet.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function auditCsv(events: AuditEvent[]): string {
  const rows = events.map((e) =>
    [e.at, e.kind, sentence(e), e.hostLabel ?? "", e.detail].map(field).join(","),
  );
  return `${["time,kind,event,host,detail", ...rows].join("\r\n")}\r\n`;
}
