/**
 * Read an `ssh …` command line, as copied from a wiki or a cloud console, into the parts a
 * saved host has. Options that don't belong to a host (-v, -N, -L…) are skipped.
 */
import { parseTarget } from "$features/terminal/target";

export interface SshLine {
  /** Name to save it under. */
  label?: string;
  host: string;
  username?: string;
  port?: number;
  /** The jump host nearest the target, as written ("dev@bastion:2222"). */
  jump?: string;
  /** Path of the private key (-i). */
  identity?: string;
  proxyCommand?: string;
  forwardAgent?: boolean;
  /** What to run after logging in. */
  command?: string;
}

/** Flags that take a value, which may be glued on ("-p2222"). */
const WITH_VALUE = new Set("BbcDEeFIiJLlmOoPpQRSWw".split(""));

/** Split on spaces, keeping quoted parts whole. */
export function words(line: string): string[] {
  const out: string[] = [];
  let word = "";
  let quote = "";
  let open = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = "";
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      open = true;
    } else if (/\s/.test(ch)) {
      if (word || open) out.push(word);
      word = "";
      open = false;
    } else word += ch;
  }
  if (word || open) out.push(word);
  return out;
}

function option(out: Partial<SshLine>, text: string) {
  const [, key = "", value = ""] = /^\s*([A-Za-z]+)\s*[= ]\s*(.*)$/.exec(text) ?? [];
  switch (key.toLowerCase()) {
    case "port":
      out.port = Number(value) || out.port;
      break;
    case "user":
      out.username ??= value;
      break;
    case "identityfile":
      out.identity ??= value;
      break;
    case "proxyjump":
      out.jump ??= value.split(",").at(-1);
      break;
    case "proxycommand":
      out.proxyCommand ??= value;
      break;
    case "forwardagent":
      out.forwardAgent = value.toLowerCase() === "yes";
      break;
  }
}

export function parseSshLine(line: string): SshLine | null {
  const list = words(line.trim().replace(/^[$#>]\s+/, ""));
  if (!/^ssh(\.exe)?$/i.test(list[0] ?? "")) return null;
  const out: Partial<SshLine> = {};
  let i = 1;
  for (; i < list.length; i++) {
    const w = list[i] ?? "";
    if (!w.startsWith("-") || w === "-") break;
    if (w === "--") {
      i++;
      break;
    }
    for (let k = 1; k < w.length; k++) {
      const flag = w[k] ?? "";
      if (flag === "A") out.forwardAgent = true;
      if (!WITH_VALUE.has(flag)) continue;
      const value = w.slice(k + 1) || (list[++i] ?? "");
      if (flag === "p") out.port = Number(value) || undefined;
      else if (flag === "l") out.username = value;
      else if (flag === "i") out.identity = value;
      else if (flag === "J") out.jump = value.split(",").at(-1);
      else if (flag === "o") option(out, value);
      break;
    }
  }
  const target = parseTarget(list[i] ?? "");
  if (!target) return null;
  // ssh also takes options after the address ("ssh dev@web -p 2222").
  const rest = list.slice(i + 1);
  while (rest[0]?.startsWith("-")) {
    const again = parseSshLine(`ssh ${rest.join(" ")} x`);
    if (!again || rest[0].length > 2 || !WITH_VALUE.has(rest[0][1] ?? "")) break;
    const { host: _host, command: _command, ...more } = again;
    for (const [k, v] of Object.entries(more)) {
      if (v !== undefined) Object.assign(out, { [k]: v });
    }
    rest.splice(0, 2);
  }
  const found: SshLine = { ...out, host: target.host };
  if (target.username) found.username = target.username;
  if (target.port) found.port ??= target.port;
  if (rest.length) found.command = rest.join(" ");
  if (found.port !== undefined && (found.port < 1 || found.port > 65535)) delete found.port;
  for (const k of Object.keys(found) as (keyof SshLine)[])
    if (found[k] === undefined) delete found[k];
  return found;
}
