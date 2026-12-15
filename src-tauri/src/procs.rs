//! What a local shell is running, to ask before closing it. Looks for a child process of the
//! shell; a shell waiting at its prompt has none.

use std::collections::HashMap;

/// One process: its parent and executable name.
type Table = HashMap<u32, (u32, String)>;

/// Helpers every console has, never "something running".
const IGNORED: [&str; 3] = ["conhost", "openconsole", "wslhost"];

/// The program running under `shell`, by name ("node", "vim"), or `None` at a prompt.
pub(crate) fn running_under(shell: u32) -> Option<String> {
    let table = snapshot();
    let own = table.get(&shell)?.1.clone();
    find(&table, shell, &own, 0)
}

/// The first child that isn't a helper or the shell again (Git Bash starts a second bash).
fn find(table: &Table, parent: u32, own: &str, depth: u8) -> Option<String> {
    if depth > 4 {
        return None;
    }
    table
        .iter()
        .filter(|(pid, (ppid, _))| *ppid == parent && **pid != parent)
        .find_map(|(pid, (_, name))| {
            if IGNORED.contains(&name.as_str()) || name == own {
                find(table, *pid, own, depth + 1)
            } else {
                Some(name.clone())
            }
        })
}

/// "C:\\x\\Node.EXE" or "/usr/bin/vim" as "node", "vim".
fn short_name(raw: &str) -> String {
    let file = raw.rsplit(['/', '\\']).next().unwrap_or(raw).trim();
    let file = file.trim_start_matches('-').to_lowercase();
    file.strip_suffix(".exe")
        .map_or(file.clone(), str::to_owned)
}

#[cfg(windows)]
#[allow(unsafe_code)] // The process list has no safe API; the handle is closed below.
fn snapshot() -> Table {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    let mut out = Table::new();
    // SAFETY: a read-only snapshot; `entry` is a plain struct whose size is set as required.
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return out;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: u32::try_from(std::mem::size_of::<PROCESSENTRY32W>()).unwrap_or(0),
            ..Default::default()
        };
        let mut more = Process32FirstW(snap, &raw mut entry).is_ok();
        while more {
            let len = entry
                .szExeFile
                .iter()
                .position(|c| *c == 0)
                .unwrap_or(entry.szExeFile.len());
            let name = String::from_utf16_lossy(&entry.szExeFile[..len]);
            out.insert(
                entry.th32ProcessID,
                (entry.th32ParentProcessID, short_name(&name)),
            );
            more = Process32NextW(snap, &raw mut entry).is_ok();
        }
        let _ = CloseHandle(snap);
    }
    out
}

#[cfg(not(windows))]
fn snapshot() -> Table {
    let Ok(o) = std::process::Command::new("ps")
        .args(["-A", "-o", "pid=,ppid=,comm="])
        .output()
    else {
        return Table::new();
    };
    String::from_utf8_lossy(&o.stdout)
        .lines()
        .filter_map(|l| {
            let mut parts = l.split_whitespace();
            let pid = parts.next()?.parse().ok()?;
            let ppid = parts.next()?.parse().ok()?;
            Some((
                pid,
                (ppid, short_name(&parts.collect::<Vec<_>>().join(" "))),
            ))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(rows: &[(u32, u32, &str)]) -> Table {
        rows.iter()
            .map(|(p, pp, n)| (*p, (*pp, (*n).to_owned())))
            .collect()
    }

    #[test]
    fn a_shell_at_its_prompt_runs_nothing() {
        let t = table(&[(1, 0, "pwsh"), (2, 1, "conhost"), (3, 0, "node")]);
        assert_eq!(find(&t, 1, "pwsh", 0), None);
    }

    #[test]
    fn finds_the_program_behind_a_second_shell() {
        let t = table(&[(1, 0, "bash"), (2, 1, "bash"), (3, 2, "vim")]);
        assert_eq!(find(&t, 1, "bash", 0).as_deref(), Some("vim"));
    }

    #[test]
    fn names_are_short() {
        assert_eq!(short_name("C:\\x\\Node.EXE"), "node");
        assert_eq!(short_name("/usr/bin/vim"), "vim");
        assert_eq!(short_name("-zsh"), "zsh");
    }
}
