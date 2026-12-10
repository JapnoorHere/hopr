//! Shell integration for local shells: the shell reports its folder, each prompt and each
//! command's exit code (OSC 7, 9;9, 133 and 633), so Hopr can open splits in the same folder
//! and mark commands. Nothing is written to the user's startup files: it is passed in when
//! the shell starts, after their own profile has run. With `HOPR_GAP` set, a prompt after
//! output leaves a line empty above it. PowerShell keeps the code of the last *program* after
//! its own commands fail: a new error of its own means 1, not that old code. The same lines are
//! typed on servers (`shellint.ts`).

/// PowerShell: wraps the prompt the user's profile set up. `$?` and `$LASTEXITCODE` are put
/// back before that prompt runs, so prompts that show them (oh-my-posh, starship) still work.
const PWSH: &str = r#"if (-not $global:__hp) { $global:__hp=$function:prompt; function global:prompt { $ok=$?; $lc=$global:LASTEXITCODE; $r=$Error | Select-Object -First 1; $x = if ($ok) { 0 } elseif (($r -and -not [object]::ReferenceEquals($r,$global:__he) -and "$($r.FullyQualifiedErrorId)" -notmatch 'NativeCommand|ProgramExited') -or -not $lc) { 1 } else { $lc }; $global:__he=$r; $q=[char]27; $b=[char]7; if (-not $ok) { Write-Error 'hopr' -ErrorAction Ignore }; $p = & $global:__hp; $global:LASTEXITCODE=$lc; $o = $q+']133;D;'+$x+$b; if ($PWD.Provider.Name -eq 'FileSystem') { $o += $q+']9;9;'+$PWD.ProviderPath+$b }; if ($env:HOPR_GAP -and $global:__hr1) { $o += [Environment]::NewLine }; $global:__hr1=$false; [Console]::Write($o); $q+']133;A'+$b+$p+$q+']133;B'+$b }; if (Test-Path Function:PSConsoleHostReadLine) { $global:__hr=$function:PSConsoleHostReadLine; function global:PSConsoleHostReadLine { $l = & $global:__hr; $global:__hr1 = "$l".Trim() -and "$l" -notmatch '^\s*(clear|cls|reset)\b'; $q=[char]27; $b=[char]7; $e = $l -replace '\\','\\' -replace ';','\x3b' -replace [char]10,'\x0a'; [Console]::Write($q+']633;E;'+$e+$b+$q+']133;C'+$b); $l } } }"#;

/// bash: run once from PROMPT_COMMAND, after the user's own startup files.
const BASH: &str = r#"unset HOPR_INIT; typeset -f __hopr_p >/dev/null || { __hopr_s(){ __hopr_e=$?; __hopr_i=; return $__hopr_e; }; __hopr_p(){ printf '\e[22m\e]133;D;%s\a\e]7;file://%s%s\a' "$__hopr_e" "$HOSTNAME" "$PWD"; [[ -n ${HOPR_GAP-} && -n ${__hopr_r-} ]] && printf '\n'; __hopr_r=; __hopr_i=1; return $__hopr_e; }; __hopr_c="$(IFS=$'\n'; printf %s "${PROMPT_COMMAND[*]-}")"; __hopr_c="${__hopr_c//'eval "$HOPR_INIT"'/}"; unset PROMPT_COMMAND; PROMPT_COMMAND=$'__hopr_s\n'"$__hopr_c"$'\n__hopr_p'; [[ $PS1 == '\[\033]0;'*'\007\]\n'* || $PS1 == '\n'* ]] && HOPR_GAP=; __hopr_a=$'\e]133;A\a' __hopr_b=$'\e]133;B\a\e[1m'; [[ $PS1 == *__hopr_a* ]] || PS1='\[${__hopr_a-}\]'"$PS1"'\[${__hopr_b-}\]'; PS0='\e]133;C\a\e[22m'"${PS0-}"; trap '[[ -n ${__hopr_i-} && -z ${COMP_LINE-} && $BASH_COMMAND != __hopr_* ]] && { __hopr_i=; [[ $BASH_COMMAND == clear* || $BASH_COMMAND == reset* ]] || __hopr_r=1; printf "\e]133;C\a\e[22m"; }' DEBUG; }; __hopr_s; __hopr_p"#;

/// fish: sourced after config.fish.
const FISH: &str = r#"function __hopr_p --on-event fish_prompt; set -l s $status; printf '\e]133;D;%s\a\e]7;file://%s%s\a' $s (hostname) $PWD; test -n "$HOPR_GAP" -a -n "$__hopr_r"; and echo; set -g __hopr_r; printf '\e]133;A\a'; end; function __hopr_x --on-event fish_preexec; string match -qr '^(clear|reset)' -- $argv[1]; or set -g __hopr_r 1; printf '\e]133;C\a'; end"#;

/// Extra arguments and environment that turn integration on for a shell.
#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Integration {
    /// Appended to the shell's own arguments.
    pub args: Vec<String>,
    /// Set in its environment.
    pub env: Vec<(&'static str, String)>,
}

/// What to add for the shell with this profile id. Shells Hopr can't hook get nothing.
pub(crate) fn for_shell(id: &str) -> Integration {
    match id {
        "pwsh" | "powershell" => Integration {
            args: vec!["-NoExit".into(), "-Command".into(), PWSH.into()],
            env: vec![],
        },
        // cmd has no hooks, but its prompt can report the folder.
        "cmd" => {
            let own = std::env::var("PROMPT").unwrap_or_else(|_| "$P$G".into());
            Integration {
                args: vec![],
                env: vec![("PROMPT", format!("$E]9;9;$P$E\\{own}"))],
            }
        }
        "git-bash" | "bash" => Integration {
            args: vec![],
            env: vec![
                ("HOPR_INIT", BASH.into()),
                ("PROMPT_COMMAND", "eval \"$HOPR_INIT\"".into()),
            ],
        },
        "fish" => Integration {
            args: vec!["-C".into(), FISH.into()],
            env: vec![],
        },
        _ => Integration::default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_shells_get_hooks_and_others_nothing() {
        assert!(for_shell("pwsh").args.contains(&"-NoExit".to_owned()));
        assert_eq!(for_shell("cmd").env.first().map(|e| e.0), Some("PROMPT"));
        assert_eq!(for_shell("git-bash").env.len(), 2);
        assert_eq!(for_shell("wsl:Ubuntu"), Integration::default());
    }
}
