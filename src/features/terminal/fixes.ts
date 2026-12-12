/**
 * Quick fixes: when a command fails with a message Hopsh knows, the command that helps. Rules on
 * this computer only, nothing is sent anywhere, and a fix is typed, never run.
 */

export interface Fix {
  /** Why it failed, or what the fix does, in a few words. */
  why: string;
  command: string;
}

interface Failed {
  command: string;
  output: string;
  /** A Windows shell on this computer. */
  windows?: boolean;
}

type Rule = (f: Failed) => Fix | null;

/** Text a server printed goes on a command line: only plain, single words of it. */
const WORD = /^[\w@%+=:,./-]+$/;
const plain = (s: string | undefined): string | null => (s && WORD.test(s) ? s : null);

const RULES: Rule[] = [
  ({ command, output }) => {
    if (!/^git push\b/.test(command)) return null;
    const up = /git push --set-upstream (\S+) (\S+)/.exec(output);
    const [remote, branch] = [plain(up?.[1]), plain(up?.[2])];
    if (remote && branch)
      return {
        why: "This branch isn't on the server yet",
        command: `git push --set-upstream ${remote} ${branch}`,
      };
    return /\[rejected\].*\((fetch first|non-fast-forward)\)/.test(output)
      ? { why: "The server has commits you don't", command: "git pull --rebase" }
      : null;
  },
  ({ command, output }) => {
    const wrong = /^git: '([\w-]+)' is not a git command/m.exec(output)?.[1];
    const right = /most similar commands? (?:is|are)\s+([\w-]+)/.exec(output)?.[1];
    return wrong && right
      ? {
          why: `Git has no “${wrong}”`,
          command: command.replace(new RegExp(`\\b${wrong}\\b`), right),
        }
      : null;
  },
  ({ command, output }) => {
    const m = /did you mean [`'"]--([\w-]+)[`'"] \(with two dashes\)/i.exec(output)?.[1];
    return m && command.includes(` -${m}`)
      ? { why: "It needs two dashes", command: command.replace(` -${m}`, ` --${m}`) }
      : null;
  },
  ({ output, windows }) => {
    const port =
      /(?:EADDRINUSE|address already in use|port is already allocated|Only one usage of each socket address)[^\n]*?[:\s](\d{2,5})\b/i.exec(
        output,
      )?.[1] ??
      /(?:port|:)\s?(\d{2,5})\b[^\n]*(?:already in use|already allocated|is in use)/i.exec(
        output,
      )?.[1];
    if (!port || Number(port) > 65535) return null;
    return {
      why: `Port ${port} is taken`,
      command: windows ? `netstat -ano | findstr :${port}` : `sudo ss -ltnp 'sport = :${port}'`,
    };
  },
  ({ output }) => {
    // Ubuntu's own advice for a program that isn't installed.
    const name = plain(/^\s*sudo (?:apt|snap) install ([\w.+-]+)/m.exec(output)?.[1]);
    return name && /not found|can be installed/.test(output)
      ? { why: "It isn't installed", command: `sudo apt install ${name}` }
      : null;
  },
  ({ output }) =>
    /you must manually run '(?:sudo )?dpkg --configure -a'/.test(output)
      ? { why: "An installation was cut off", command: "sudo dpkg --configure -a" }
      : null,
  ({ command, output }) => {
    const host = plain(/ssh-keygen -f [^\n]+ -R ["']?([^"'\s]+)/.exec(output)?.[1]);
    return host &&
      /^(ssh|scp|sftp|git|rsync)\b/.test(command) &&
      /IDENTIFICATION HAS CHANGED/.test(output)
      ? {
          why: "The server's key changed. Only if you expected that, forget the old one",
          command: `ssh-keygen -R ${host}`,
        }
      : null;
  },
  ({ command, output }) => {
    const m = /no such file or directory/i.test(output) && /^mkdir ([^-].*)$/.exec(command);
    return m ? { why: "The folder above it is missing", command: `mkdir -p ${m[1]}` } : null;
  },
  ({ command, output }) =>
    /^rm: [^\n]*is a directory/im.test(output) && /^rm (?!-)/.test(command)
      ? { why: "It is a folder", command: command.replace(/^rm /, "rm -r ") }
      : null,
  ({ command, output, windows }) => {
    if (windows || /^(sudo|cd|ssh|scp|sftp|git)\b/.test(command)) return null;
    if (/[|&;<>]/.test(command) || /publickey/i.test(output)) return null;
    return /permission denied|operation not permitted|are you root\?|must be root|superuser|access denied|interactive authentication required/i.test(
      output,
    )
      ? { why: "It needs administrator rights", command: `sudo ${command}` }
      : null;
  },
];

/** The first rule that fits, or null. */
export function findFix(f: Failed): Fix | null {
  const command = f.command.trim();
  if (!command || command.includes("\n")) return null;
  for (const rule of RULES) {
    const fix = rule({ ...f, command, output: f.output.slice(-6000) });
    if (fix && fix.command !== command) return fix;
  }
  return null;
}
