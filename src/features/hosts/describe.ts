/** How a saved host is described in lists: its address line and its reachability. */
import type { Host, PingResult, SshKeyInfo } from "$lib/ipc";

/** "deploy@10.0.3.4:2222 · via bastion", "telnet · 10.0.0.9:23", "serial · COM3 · 9600 baud". */
export function hostAddress(h: Host, jumpLabel?: string): string {
  const address =
    h.protocol === "serial"
      ? `serial · ${h.hostname} · ${h.serial?.baud ?? 9600} baud`
      : h.protocol === "telnet"
        ? `telnet · ${h.username ? `${h.username}@` : ""}${h.hostname}:${h.port}`
        : `${h.username}@${h.hostname}${h.port === 22 ? "" : `:${h.port}`}`;
  const via = [
    h.proxyCommand ? "via ProxyCommand" : "",
    h.jumpHostId ? `via ${jumpLabel ?? "jump host"}` : "",
    h.proxy && !h.jumpHostId ? `via ${h.proxy.protocol} proxy` : "",
  ].filter(Boolean);
  return [address, ...via].join(" · ");
}

/** "12 ms"; a host on the same machine or network answers in less than one. */
export function latency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "";
  return ms < 1 ? "< 1 ms" : `${ms} ms`;
}

/** The tooltip on a host's reachability dot. */
export function reachTitle(h: Host, ping: PingResult | undefined): string {
  if (!ping) return "Not checked yet";
  if (ping.status === "reachable") return `Online · ${latency(ping.ms)}`;
  if (ping.status === "unreachable") return "Not reachable";
  return h.jumpHostId ? "Reached through a jump server" : "Reached through a proxy";
}

/** Where a host is, without the user: "10.0.3.4:2222", "COM3 · 9600 baud". */
export function address(h: Host): string {
  if (h.protocol === "serial") return `${h.hostname} · ${h.serial?.baud ?? 9600} baud`;
  const standard = h.protocol === "telnet" ? 23 : 22;
  return h.port === standard ? h.hostname : `${h.hostname}:${h.port}`;
}

/** How Hopsh logs in: "Key: laptop", "Password (saved)", "SSH agent". */
export function signIn(h: Host, keys: SshKeyInfo[]): string {
  const codes = h.hasTotp ? " + one-time code" : "";
  if (h.auth === "key")
    return `Key: ${keys.find((k) => k.id === h.keyId)?.label ?? "missing"}${codes}`;
  if (h.auth === "agent") return `SSH agent${codes}`;
  return `Password (${h.hasPassword ? "saved" : "asked each time"})${codes}`;
}
