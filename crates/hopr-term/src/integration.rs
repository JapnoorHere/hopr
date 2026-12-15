//! Shell integration for local shells: the shell reports its folder, each prompt and each
//! command's exit code (OSC 7, 9;9, 133 and 633), so Hopr can open splits in the same folder
//! and mark commands. Nothing is written to the user's startup files: it is passed in when
//! the shell starts, after their own profile has run.

/// PowerShell: wraps the prompt the user's profile set up. `$?` and `$LASTEXITCODE` are put
/// back before that prompt runs, so prompts that show them (oh-my-posh, starship) still work.
const PWSH: &str = r#"if (-not $global:__hp) { $global:__hp=$function:prompt; function global:prompt { $ok=$?; $lc=$global:LASTEXITCODE; $x = if ($ok) { 0 } elseif ($lc) { $lc } else { 1 }; $q=[char]27; $b=[char]7; if (-not $ok) { Write-Error 'hopr' -ErrorAction Ignore }; $p = & $global:__hp; $global:LASTEXITCODE=$lc; $o = $q+']133;D;'+$x+$b; if ($PWD.Provider.Name -eq 'FileSystem') { $o += $q+']9;9;'+$PWD.ProviderPath+$b }; $o+$q+']133;A'+$b+$p+$q+']133;B'+$b }; if (Test-Path Function:PSConsoleHostReadLine) { $global:__hr=$function:PSConsoleHostReadLine; function global:PSConsoleHostReadLine { $l = & $global:__hr; $q=[char]27; $b=[char]7; $e = $l -replace '\\','\\' -replace ';','\x3b' -replace [char]10,'\x0a'; [Console]::Write($q+']633;E;'+$e+$b+$q+']133;C'+$b); $l } } }"#;

/// bash: run once from PROMPT_COMMAND, after the user's own startup files.
const BASH: &str = r#"__hopr_p(){ local e=$?; printf '\e]133;D;%s\a\e]7;file://%s%s\a' "$e" "$HOSTNAME" "$PWD"; return $e; }; PROMPT_COMMAND="__hopr_p"; unset HOPR_INIT; PS1="\[\e]133;A\a\]$PS1\[\e]133;B\a\]"; trap '[[ $BASH_COMMAND != __hopr_p* ]] && printf "\e]133;C\a"' DEBUG; __hopr_p"#;

/// fish: sourced after config.fish.
const FISH: &str = r"function __hopr_p --on-event fish_prompt; printf '\e]133;D;%s\a\e]7;file://%s%s\a\e]133;A\a' $status (hostname) $PWD; end; function __hopr_x --on-event fish_preexec; printf '\e]133;C\a'; end";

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
