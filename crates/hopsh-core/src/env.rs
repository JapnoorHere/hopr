//! The environment programs get that Hopsh starts: shells and jump commands. An AppImage runs
//! with its own library folders and settings, and programs of the system break on those.

/// Set only for the AppImage itself.
const OWN: [&str; 6] = [
    "APPDIR",
    "APPIMAGE",
    "ARGV0",
    "OWD",
    "GDK_BACKEND",
    "GTK_THEME",
];

/// What to change for a program Hopsh starts: a new value, or `None` to leave it out. Nothing
/// outside an AppImage.
pub fn changes() -> Vec<(String, Option<String>)> {
    match std::env::var("APPDIR") {
        Ok(dir) if std::env::var_os("APPIMAGE").is_some() => without(
            &dir,
            std::env::vars_os()
                .filter_map(|(k, v)| Some((k.into_string().ok()?, v.into_string().ok()?))),
        ),
        _ => Vec::new(),
    }
}

/// Take the app's own folders (`dir`) out of every variable.
fn without(
    dir: &str,
    vars: impl Iterator<Item = (String, String)>,
) -> Vec<(String, Option<String>)> {
    vars.filter_map(|(key, value)| {
        if OWN.contains(&key.as_str()) {
            return Some((key, None));
        }
        if !value.contains(dir) {
            return None;
        }
        let rest: Vec<&str> = value
            .split(':')
            .filter(|p| !p.is_empty() && !p.starts_with(dir))
            .collect();
        Some((key, (!rest.is_empty()).then(|| rest.join(":"))))
    })
    .collect()
}

#[cfg(test)]
mod tests {
    use super::without;

    #[test]
    fn the_apps_own_folders_stay_with_the_app() {
        let dir = "/tmp/.mount_HopshAb";
        let vars = [
            (
                "PATH",
                "/tmp/.mount_HopshAb/usr/bin:/usr/local/bin:/usr/bin",
            ),
            ("LD_LIBRARY_PATH", "/tmp/.mount_HopshAb/usr/lib:"),
            ("APPDIR", dir),
            ("GDK_BACKEND", "x11"),
            ("HOME", "/home/kim"),
        ]
        .map(|(k, v)| (k.to_owned(), v.to_owned()));
        assert_eq!(
            without(dir, vars.into_iter()),
            [
                (
                    "PATH".to_owned(),
                    Some("/usr/local/bin:/usr/bin".to_owned())
                ),
                ("LD_LIBRARY_PATH".to_owned(), None),
                ("APPDIR".to_owned(), None),
                ("GDK_BACKEND".to_owned(), None),
            ]
        );
    }
}
