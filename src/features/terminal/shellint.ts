/**
 * Shell integration (§9.6): the marks a shell prints around its prompt and commands.
 * OSC 133 (FinalTerm): A prompt start, B input start, C command executed, D;exit done.
 * OSC 633 (VS Code) adds E;<command line>. OSC 7 reports the working directory.
 */

export type Mark =
  | { kind: "prompt" }
  | { kind: "input" }
  | { kind: "exec" }
  | { kind: "done"; exit: number | null }
  | { kind: "cmdline"; command: string }
  | { kind: "cwd"; path: string };

function exitCode(s: string | undefined): number | null {
  if (s === undefined || s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) ? n : null;
}

/** OSC 133 payload, e.g. "A", "B", "C", "D;0", "A;cl=m;aid=1". */
export function parse133(data: string): Mark | null {
  const [code, arg] = data.split(";");
  switch (code) {
    case "A":
      return { kind: "prompt" };
    case "B":
      return { kind: "input" };
    case "C":
      return { kind: "exec" };
    case "D":
      return { kind: "done", exit: arg?.includes("=") ? null : exitCode(arg) };
    default:
      return null;
  }
}

/** VS Code's escaping in OSC 633: `\\` is a backslash, `\xNN` a byte (`;` is `\x3b`). */
export function unescape633(s: string): string {
  return s.replace(/\\(\\|x([0-9a-fA-F]{2}))/g, (_, all: string, hex?: string) =>
    hex ? String.fromCharCode(Number.parseInt(hex, 16)) : all,
  );
}

/** OSC 633 payload: the 133 marks plus E (command line) and P;Cwd=… */
export function parse633(data: string): Mark | null {
  const i = data.indexOf(";");
  const code = i === -1 ? data : data.slice(0, i);
  const rest = i === -1 ? "" : data.slice(i + 1);
  if (code === "E") {
    // "E;<command>[;<nonce>]": the command is escaped, so its own `;` never splits it.
    return { kind: "cmdline", command: unescape633(rest.split(";")[0] ?? "") };
  }
  if (code === "P") {
    const m = /^Cwd=(.*)$/.exec(rest);
    return m?.[1] ? { kind: "cwd", path: unescape633(m[1]) } : null;
  }
  return parse133(data);
}

/** OSC 7 payload `file://host/path` → the path ("/C:/x" on Windows becomes "C:/x"). */
export function parseOsc7(data: string): string | null {
  const m = /^file:\/\/[^/]*(\/.*)$/.exec(data.trim());
  if (!m?.[1]) return null;
  let path: string;
  try {
    path = decodeURIComponent(m[1]);
  } catch {
    path = m[1];
  }
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
}

/** OSC 9 payload "9;<path>" (ConEmu's folder report, used by Windows shells) → the path. */
export function parseOsc9(data: string): string | null {
  const m = /^9;"?([^"]+)"?$/.exec(data.trim());
  return m?.[1] ? m[1].replaceAll("\\", "/") : null;
}

/** A command that finished, as shell integration reported it. */
export interface Finished {
  command: string;
  exit: number | null;
  cwd: string | null;
  durationMs: number;
}

/**
 * Turns marks into finished commands. The command line comes from OSC 633;E when the
 * shell sends it, else from `readInput` (the text typed between B and C).
 */
export class CommandTracker {
  /** Set once the shell sent any prompt mark. */
  integrated = false;
  cwd: string | null = null;
  #phase: "idle" | "prompt" | "input" | "running" = "idle";
  #cmdline: string | null = null;
  #command = "";
  #started = 0;
  readonly #readInput: () => string;
  readonly #now: () => number;

  constructor(readInput: () => string, now: () => number = Date.now) {
    this.#readInput = readInput;
    this.#now = now;
  }

  /** The command line that is running (or ran last). */
  get command(): string {
    return this.#command;
  }

  get running(): boolean {
    return this.#phase === "running";
  }

  /** The running command turned out to be another shell: it counts as done, and what comes next
   *  is that shell's. */
  opened(): Finished | null {
    if (this.#phase !== "running") return null;
    this.#phase = "idle";
    this.integrated = false;
    return { command: this.#command, exit: null, cwd: this.cwd, durationMs: 0 };
  }

  /** A new connection: nothing is known about its shell yet. */
  reset() {
    this.#phase = "idle";
    this.#cmdline = null;
    this.#command = "";
    this.integrated = false;
    this.cwd = null;
  }

  mark(m: Mark): Finished | null {
    switch (m.kind) {
      case "cwd":
        this.cwd = m.path;
        return null;
      case "prompt":
      case "input":
        this.integrated = true;
        if (this.#phase === "running") return null; // a prompt mark inside output: ignore
        this.#phase = m.kind;
        return null;
      case "cmdline":
        this.#cmdline = m.command;
        return null;
      case "exec":
        if (this.#phase === "running") return null; // repeated C (e.g. bash's DEBUG trap)
        this.integrated = true;
        this.#command = (this.#cmdline ?? this.#readInput()).trim();
        this.#cmdline = null;
        this.#phase = "running";
        this.#started = this.#now();
        return null;
      case "done": {
        const was = this.#phase;
        this.#phase = "idle";
        if (was !== "running") return null; // D for the command before integration started
        return {
          command: this.#command,
          exit: m.exit,
          cwd: this.cwd,
          durationMs: Math.max(0, this.#now() - this.#started),
        };
      }
    }
  }
}

// `${` would be a template substitution: `§` stands for its dollar sign.
const raw = (line: string) => line.replaceAll("§", "$");

/**
 * Shell integration snippets: one line each, so they can be typed into a session. With
 * `HOPSH_GAP` set, a prompt after output leaves a line empty above it. What is typed is bold
 * (from the end of the prompt to the start of the output). bash's own PROMPT_COMMAND keeps
 * working: it runs between `__hopsh_s`, which remembers how the command ended, and `__hopsh_p`.
 * Its marks are variables in PS1: a shell inside this one may get that prompt, not the marks.
 */
export const SNIPPETS = {
  bash: raw(
    String.raw`typeset -f __hopsh_p >/dev/null || { __hopsh_s(){ __hopsh_e=$?; __hopsh_i=; return $__hopsh_e; }; __hopsh_p(){ printf '\e[22m\e]133;D;%s\a\e]7;file://%s%s\a' "$__hopsh_e" "$HOSTNAME" "$PWD"; [[ -n §{HOPSH_GAP-} && -n §{__hopsh_r-} ]] && printf '\n'; __hopsh_r=; __hopsh_i=1; return $__hopsh_e; }; __hopsh_c="$(IFS=$'\n'; printf %s "§{PROMPT_COMMAND[*]-}")"; unset PROMPT_COMMAND; PROMPT_COMMAND=$'__hopsh_s\n'"$__hopsh_c"$'\n__hopsh_p'; [[ $PS1 == '\[\033]0;'*'\007\]\n'* || $PS1 == '\n'* ]] && HOPSH_GAP=; __hopsh_a=$'\e]133;A\a' __hopsh_b=$'\e]133;B\a\e[1m'; [[ $PS1 == *__hopsh_a* ]] || PS1='\[§{__hopsh_a-}\]'"$PS1"'\[§{__hopsh_b-}\]'; PS0='\e]133;C\a\e[22m'"§{PS0-}"; trap '[[ -n §{__hopsh_i-} && -z §{COMP_LINE-} && $BASH_COMMAND != __hopsh_* ]] && { __hopsh_i=; [[ $BASH_COMMAND == clear* || $BASH_COMMAND == reset* ]] || __hopsh_r=1; printf "\e]133;C\a\e[22m"; }' DEBUG; }`,
  ),
  zsh: raw(
    String.raw`typeset -f __hopsh_pre >/dev/null || { __hopsh_pre(){ local e=$?; printf '\e[22m\e]133;D;%s\a\e]7;file://%s%s\a' "$e" "$HOST" "$PWD"; [[ -n §{HOPSH_GAP-} && -n §{__hopsh_r-} ]] && printf '\n'; __hopsh_r=; }; __hopsh_exec(){ [[ $1 == clear* || $1 == reset* ]] || __hopsh_r=1; printf '\e]133;C\a\e[22m'; }; autoload -Uz add-zsh-hook; add-zsh-hook precmd __hopsh_pre; add-zsh-hook preexec __hopsh_exec; PS1=$'%{\e]133;A\a%}'"$PS1"$'%{\e]133;B\a\e[1m%}'; }`,
  ),
  fish: String.raw`function __hopsh_p --on-event fish_prompt; set -l s $status; printf '\e]133;D;%s\a\e]7;file://%s%s\a' $s (hostname) $PWD; test -n "$HOPSH_GAP" -a -n "$__hopsh_r"; and echo; set -g __hopsh_r; printf '\e]133;A\a'; end; function __hopsh_x --on-event fish_preexec; string match -qr '^(clear|reset)' -- $argv[1]; or set -g __hopsh_r 1; printf '\e]133;C\a'; end`,
  pwsh: String.raw`if (-not $global:__hp) { $global:__hp=$function:prompt; function global:prompt { $ok=$?; $lc=$global:LASTEXITCODE; $r=$Error | Select-Object -First 1; $x = if ($ok) { 0 } elseif (($r -and -not [object]::ReferenceEquals($r,$global:__he) -and "$($r.FullyQualifiedErrorId)" -notmatch 'NativeCommand|ProgramExited') -or -not $lc) { 1 } else { $lc }; $global:__he=$r; $q=[char]27; $b=[char]7; if (-not $ok) { Write-Error 'hopsh' -ErrorAction Ignore }; $p = & $global:__hp; $global:LASTEXITCODE=$lc; [Console]::Write("$q]133;D;$x$b$q]7;file://localhost/$($PWD.ProviderPath -replace '\\','/')$b"); if ($env:HOPSH_GAP -and $global:__hr1) { [Console]::Write([Environment]::NewLine) }; $global:__hr1=$false; "$q]133;A$b$p$q]133;B$b" }; if (Test-Path Function:PSConsoleHostReadLine) { $global:__hr=$function:PSConsoleHostReadLine; function global:PSConsoleHostReadLine { $l = & $global:__hr; $global:__hr1 = "$l".Trim() -and "$l" -notmatch '^\s*(clear|cls|reset)\b'; $q=[char]27; $b=[char]7; [Console]::Write("$q]633;E;$($l -replace '\\','\\' -replace ';','\x3b' -replace "\n",'\x0a')$b$q]133;C$b"); $l } } }`,
} as const;

export type ShellKind = keyof typeof SNIPPETS;

export const SHELL_NAMES: Record<ShellKind, string> = {
  bash: "bash",
  zsh: "zsh",
  fish: "fish",
  pwsh: "PowerShell",
};

/** Lines to add to a shell's startup file so integration is always on. */
export const STARTUP_FILES: Record<ShellKind, string> = {
  bash: "~/.bashrc",
  zsh: "~/.zshrc",
  fish: "~/.config/fish/config.fish",
  pwsh: "$PROFILE",
};
