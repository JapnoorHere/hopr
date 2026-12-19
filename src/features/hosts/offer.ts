/** What the search box can do with text that isn't a saved host: connect to it, or save it. */
import { parseTarget } from "$features/terminal/target";
import type { Host } from "$lib/ipc";
import { parseSshLine, type SshLine } from "./sshline";

export type Offer =
  /** Ready to connect. */
  | { kind: "connect"; text: string; line: SshLine & { username: string } }
  /** A whole ssh command with a jump host, key or command: worth saving. */
  | { kind: "save"; text: string; line: SshLine }
  /** An address without a user. */
  | { kind: "user"; host: string; line: SshLine };

const show = (l: SshLine) =>
  `${l.username ? `${l.username}@` : ""}${l.host.includes(":") ? `[${l.host}]` : l.host}${
    l.port && l.port !== 22 ? `:${l.port}` : ""
  }`;

export function offerFor(query: string, hosts: Host[]): Offer | null {
  const command = parseSshLine(query);
  const line: SshLine | null = command ?? parseTarget(query);
  if (!line) return null;
  const { username } = line;
  if (command && (line.jump || line.identity || line.proxyCommand || line.command)) {
    return { kind: "save", text: show(line), line };
  }
  if (username) {
    const saved = hosts.some(
      (h) =>
        h.protocol === "ssh" &&
        h.username === username &&
        h.hostname.toLowerCase() === line.host.toLowerCase() &&
        h.port === (line.port ?? 22),
    );
    return saved ? null : { kind: "connect", text: show(line), line: { ...line, username } };
  }
  const address = command !== null || /[.:]/.test(line.host) || line.host === "localhost";
  // "env:prod" and "tag:db" are searches.
  if (!address || /^(tag|env|user):/i.test(query.trim())) return null;
  return { kind: "user", host: show(line), line };
}
