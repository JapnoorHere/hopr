/**
 * Commands that are hard to take back. On a production host Hopsh asks before one runs
 * (Terminal.svelte), and never suggests one. This catches slips, not intent: a script can still
 * do anything.
 */

/** Runs another command: what follows it is what counts. */
const WRAPPERS = new Set([
  "sudo",
  "doas",
  "env",
  "nohup",
  "time",
  "command",
  "exec",
  "nice",
  "xargs",
  "ionice",
  "watch",
]);
/** Options of those that take a value of their own (`sudo -u postgres`). */
const WITH_VALUE = /^-(u|g|n|i|I|P|c|C|p|h)$/;
const SHELLS = /^(ba|z|da|k|fi)?sh$/;
const SQL_CLIENTS = /^(psql|mysql|mariadb|sqlite3|sqlcmd|clickhouse-client|cockroach)$/;

/** Split into words, keeping quoted parts together, and into commands at `;`, `&&`, `|`. */
export function commandsOf(line: string): string[][] {
  const out: string[][] = [[]];
  let word = "";
  let quoted = false;
  let quote = "";
  const push = () => {
    if (word || quoted) out.at(-1)?.push(word);
    word = "";
    quoted = false;
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (quote) {
      if (c === quote) quote = "";
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      quoted = true;
    } else if (c === "\\" && /[\s"'\\;|&]/.test(line[i + 1] ?? "")) word += line[++i];
    else if (c === "#" && !word) break;
    else if (/[;|&\n()]/.test(c)) {
      push();
      out.push([]);
    } else if (/\s/.test(c)) push();
    else word += c;
  }
  push();
  return out.filter((w) => w.length > 0);
}

/** The program and its arguments, without `sudo -u x`, `env A=b` and the like in front. */
function unwrap(words: string[]): string[] {
  let i = 0;
  let wrapped = false;
  while (i < words.length) {
    const w = words[i] as string;
    if (/^\w+=/.test(w)) i++;
    else if (WRAPPERS.has(w)) {
      wrapped = true;
      i++;
    } else if (wrapped && w.startsWith("-")) i += WITH_VALUE.test(w) ? 2 : 1;
    else break;
  }
  return words.slice(i);
}

function sql(text: string): string | null {
  const s = text.replace(/\s+/g, " ").trim();
  if (/^drop (database|schema)\b/i.test(s)) return "deletes a whole database";
  if (/^drop table\b/i.test(s)) return "deletes a table";
  if (/^truncate( table)? [\w".`]+/i.test(s)) return "empties a table";
  if (/^delete from\b/i.test(s) && !/\bwhere\b/i.test(s)) return "deletes every row (no WHERE)";
  if (/^update \S+ set\b/i.test(s) && !/\bwhere\b/i.test(s)) return "changes every row (no WHERE)";
  if (/^flush(all|db)\b/i.test(s)) return "empties Redis";
  return null;
}

/** Any SQL statement in a longer text (`psql -c "begin; drop table x"`). */
const anySql = (text: string) => text.split(";").reduce<string | null>((f, s) => f ?? sql(s), null);

type Rule = (args: string[], all: string) => string | null;
const flag = (args: string[], short: string, long?: string) =>
  args.some(
    (a) => (/^-[a-zA-Z]+$/.test(a) && a.includes(short)) || (long !== undefined && a === long),
  );
const has = (args: string[], ...words: string[]) => words.some((w) => args.includes(w));
const when = (is: boolean, what: string) => (is ? what : null);

const RULES: Record<string, Rule> = {
  rm: (a) =>
    when(
      flag(a, "r", "--recursive") ||
        flag(a, "R") ||
        a.some((x) => /^(\/|~\/?|\*|\.\/\*|\/\*)$/.test(x)),
      "deletes files for good",
    ),
  find: (a) =>
    when(has(a, "-delete") || (has(a, "-exec") && has(a, "rm")), "deletes every file it finds"),
  shred: () => "overwrites files for good",
  truncate: () => "cuts files short",
  dd: (a) =>
    when(
      a.some((x) => /^of=\/dev\//.test(x)),
      "overwrites a disk",
    ),
  fdisk: (a) => when(!has(a, "-l"), "changes disk partitions"),
  parted: (a) => when(!has(a, "-l", "print"), "changes disk partitions"),
  wipefs: (a) => when(flag(a, "a", "--all"), "wipes a disk"),
  shutdown: (a) => when(!has(a, "-c"), "turns this server off"),
  poweroff: () => "turns this server off",
  halt: () => "turns this server off",
  reboot: () => "restarts this server",
  init: (a) => when(has(a, "0", "6"), "turns this server off or restarts it"),
  systemctl: (a) => {
    if (has(a, "poweroff", "halt")) return "turns this server off";
    if (has(a, "reboot")) return "restarts this server";
    return when(has(a, "stop", "disable", "mask", "kill"), "stops a service");
  },
  service: (a) => when(has(a, "stop"), "stops a service"),
  killall: () => "stops every program with that name",
  kill: (a) => when(has(a, "-1") && a.length > 1, "stops every program you may stop"),
  chmod: (a) =>
    when(
      flag(a, "R", "--recursive") && has(a, "/", "/*", "/etc", "/usr", "/var"),
      "changes rights across the system",
    ),
  chown: (a) =>
    when(
      flag(a, "R", "--recursive") && has(a, "/", "/*", "/etc", "/usr", "/var"),
      "changes owners across the system",
    ),
  userdel: () => "deletes a user",
  deluser: () => "deletes a user",
  crontab: (a) => when(has(a, "-r"), "deletes your scheduled jobs"),
  iptables: (a) => when(has(a, "-F", "--flush"), "drops the firewall rules"),
  ufw: (a) =>
    when(has(a, "enable", "reset", "disable"), "changes the firewall, and may lock you out"),
  dropdb: () => "deletes a whole database",
  "redis-cli": (a) =>
    when(
      a.some((x) => /^flush(all|db)$/i.test(x)),
      "empties Redis",
    ),
  git: (a) => {
    if (has(a, "push") && (flag(a, "f", "--force") || has(a, "--mirror")))
      return "overwrites the remote branch";
    if (has(a, "reset") && has(a, "--hard")) return "drops changes that aren't committed";
    return when(has(a, "clean") && flag(a, "f", "--force"), "deletes files git doesn't know");
  },
  docker: (a) => {
    if (has(a, "prune")) return "deletes unused containers, images or volumes";
    if (has(a, "compose") && has(a, "down"))
      return flag(a, "v", "--volumes") ? "stops the app and deletes its data" : "stops the app";
    if (has(a, "volume") && has(a, "rm")) return "deletes a volume";
    return when(a[0] === "rm" && flag(a, "f", "--force"), "stops and deletes containers");
  },
  "docker-compose": (a) =>
    when(
      has(a, "down"),
      flag(a, "v", "--volumes") ? "stops the app and deletes its data" : "stops the app",
    ),
  kubectl: (a) => when(has(a, "delete", "drain"), "deletes or moves things in the cluster"),
  helm: (a) => when(has(a, "uninstall", "delete"), "removes a release"),
  terraform: (a) =>
    when(
      has(a, "destroy") || (has(a, "apply") && has(a, "-auto-approve", "-destroy")),
      "changes the infrastructure",
    ),
  // Windows
  "remove-item": (a) =>
    when(
      a.some((x) => /^-(r|recurse)$/i.test(x)),
      "deletes files for good",
    ),
  rd: (a) =>
    when(
      a.some((x) => /^\/s$/i.test(x)),
      "deletes files for good",
    ),
  rmdir: (a) =>
    when(
      a.some((x) => /^\/s$/i.test(x)),
      "deletes files for good",
    ),
  del: (a) =>
    when(
      a.some((x) => /^\/s$/i.test(x)),
      "deletes files for good",
    ),
  "stop-computer": () => "turns this server off",
  "restart-computer": () => "restarts this server",
  "format-volume": () => "wipes a disk",
};

function one(words: string[], depth: number): string | null {
  const [name, ...args] = unwrap(words);
  if (!name) return null;
  const base = (name.split(/[\\/]/).at(-1) ?? name).toLowerCase().replace(/\.exe$/, "");
  if (base.startsWith("mkfs")) return "wipes a disk";
  // What another shell or server is asked to run counts too.
  if (depth < 3) {
    const inner =
      SHELLS.test(base) && args.includes("-c")
        ? args[args.indexOf("-c") + 1]
        : base === "ssh"
          ? args.filter((a) => /\s/.test(a)).join(" ") || args.slice(1).join(" ")
          : null;
    if (inner) return check(inner, depth + 1);
  }
  if (SQL_CLIENTS.test(base)) return args.reduce<string | null>((f, a) => f ?? anySql(a), null);
  const rule = Object.hasOwn(RULES, base) ? RULES[base] : undefined;
  return rule?.(args, words.join(" ")) ?? null;
}

function check(line: string, depth: number): string | null {
  if (/>\s*\/dev\/(sd|nvme|vd|xvd|disk)/.test(line)) return "overwrites a disk";
  for (const words of commandsOf(line)) {
    const found = one(words, depth);
    if (found) return found;
  }
  return null;
}

/** What makes this line hard to take back ("deletes files for good"), or null. */
export function danger(line: string): string | null {
  const s = line.trim();
  if (!s || s.length > 8192) return null;
  // At a database's own prompt the line is SQL.
  return anySql(s) ?? check(s, 0);
}

/** The command on a screen line, without the prompt in front: `root@db:~# rm x`, `mysql> …`. */
export function afterPrompt(line: string): string {
  return line.replace(/^.*?[$#%>❯»➜]\s+/, "").trim();
}
