//! File names on systems that see them differently: an accent can be one letter or a letter and
//! its accent (a Mac often has the second, servers the first), and Windows and Macs take
//! "Readme" and "README" for one file where a server has two.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use unicode_normalization::UnicodeNormalization;

/// "Readme" and "README" are one file here.
const ONE_CASE: bool = cfg!(any(windows, target_os = "macos"));

/// The name a file from here gets on a server: written as servers write it. Linux keeps names as
/// they are: there both spellings can be files of their own.
pub(super) fn sent(name: &str) -> String {
    if cfg!(target_os = "macos") {
        name.nfc().collect()
    } else {
        name.to_owned()
    }
}

/// The files one download makes. Two of them must not end up as one.
#[derive(Default)]
pub(super) struct Made(HashSet<String>);

impl Made {
    /// The path to download to: `target`, or `name (1)` when another file of this download has
    /// it, as this computer sees names.
    pub(super) fn claim(&mut self, target: PathBuf) -> PathBuf {
        self.claim_as(target, ONE_CASE)
    }

    fn claim_as(&mut self, target: PathBuf, one_case: bool) -> PathBuf {
        let key = |p: &Path| {
            let text = p.to_string_lossy();
            if one_case {
                text.nfc().collect::<String>().to_lowercase()
            } else {
                text.into_owned()
            }
        };
        if self.0.insert(key(&target)) {
            return target;
        }
        let stem = target.file_stem().unwrap_or_default().to_string_lossy();
        let ext = target
            .extension()
            .map(|e| format!(".{}", e.to_string_lossy()))
            .unwrap_or_default();
        for n in 1..1000 {
            let next = target.with_file_name(format!("{stem} ({n}){ext}"));
            if !next.exists() && self.0.insert(key(&next)) {
                return next;
            }
        }
        target
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn two_files_never_become_one() {
        let mut made = Made::default();
        let at = |n: &str| PathBuf::from("no-such-folder").join(n);
        assert_eq!(made.claim_as(at("README.md"), true), at("README.md"));
        assert_eq!(made.claim_as(at("Readme.md"), true), at("Readme (1).md"));
        // é as one letter, and as e with its accent.
        assert_eq!(made.claim_as(at("caf\u{e9}"), true), at("caf\u{e9}"));
        assert_eq!(
            made.claim_as(at("cafe\u{301}"), true),
            at("cafe\u{301} (1)")
        );
    }

    #[test]
    fn linux_keeps_both() {
        let mut made = Made::default();
        let at = |n: &str| PathBuf::from("no-such-folder").join(n);
        assert_eq!(made.claim_as(at("a"), false), at("a"));
        assert_eq!(made.claim_as(at("A"), false), at("A"));
    }
}
