/** How keys and trusted servers are named (pure, tested). */
import type { CertificateInfo, Host, KnownHost } from "$lib/ipc";

const TYPES: [RegExp, string][] = [
  [/ed25519/i, "Ed25519"],
  [/ecdsa.*nistp(\d+)/i, "ECDSA P-$1"],
  [/rsa/i, "RSA"],
  [/dss|dsa/i, "DSA"],
];

/** "ssh-ed25519" as people know it: "Ed25519". */
export function keyType(algorithm: string): string {
  for (const [re, name] of TYPES) {
    const m = re.exec(algorithm);
    if (m) return (/^sk-/.test(algorithm) ? "Security key, " : "") + name.replace("$1", m[1] ?? "");
  }
  return algorithm;
}

/** Address of a trusted server; hashed names in an imported file can't be read back. */
export function serverName(k: KnownHost): string {
  if (k.hostPattern.startsWith("|1|")) return "Hidden name";
  return k.port === 22 ? k.hostPattern : `${k.hostPattern}:${k.port}`;
}

/** The saved hosts a trusted key belongs to. */
export function hostsFor(k: KnownHost, hosts: Host[]): Host[] {
  return hosts.filter(
    (h) => h.port === k.port && h.hostname.toLowerCase() === k.hostPattern.toLowerCase(),
  );
}

export function certificateUntil(c: CertificateInfo): string {
  if (c.validBefore === null) return "never expires";
  const when = new Date(c.validBefore * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  return c.expired ? `expired ${when}` : `valid until ${when}`;
}
