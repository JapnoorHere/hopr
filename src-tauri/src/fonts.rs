//! Monospaced fonts installed on this computer, for the terminal's font setting.

/// Family names, sorted, each once.
#[tauri::command]
#[specta::specta]
pub async fn fonts_list(app: tauri::AppHandle) -> Vec<String> {
    #[cfg(target_os = "macos")]
    let mut names = on_main(&app).await;
    #[cfg(not(target_os = "macos"))]
    let mut names = {
        let _ = app;
        tokio::task::spawn_blocking(installed)
            .await
            .unwrap_or_default()
    };
    // "@…" families are for vertical text.
    names.retain(|n| !n.is_empty() && !n.starts_with(['@', '.']));
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup();
    names
}

#[cfg(windows)]
#[allow(unsafe_code)]
fn installed() -> Vec<String> {
    use windows::Win32::Foundation::LPARAM;
    use windows::Win32::Graphics::Gdi::{
        DEFAULT_CHARSET, EnumFontFamiliesExW, GetDC, LOGFONTW, ReleaseDC, TEXTMETRICW,
    };

    /// The pitch bits of `lfPitchAndFamily`, and their value for monospaced fonts.
    const PITCH_MASK: u8 = 0b11;
    const FIXED: u8 = 1;

    unsafe extern "system" fn each(
        font: *const LOGFONTW,
        _metrics: *const TEXTMETRICW,
        _kind: u32,
        out: LPARAM,
    ) -> i32 {
        // SAFETY: GDI passes a valid LOGFONTW, and `out` is the Vec given below, alive and
        // used by nothing else for the whole (synchronous) enumeration.
        let (font, out) = unsafe { (&*font, &mut *(out.0 as *mut Vec<String>)) };
        // A family arrives once per script it covers; the caller drops the repeats.
        if font.lfPitchAndFamily & PITCH_MASK == FIXED {
            let name = &font.lfFaceName;
            let len = name.iter().position(|c| *c == 0).unwrap_or(name.len());
            out.push(String::from_utf16_lossy(&name[..len]));
        }
        1
    }

    let mut out: Vec<String> = Vec::new();
    let query = LOGFONTW {
        lfCharSet: DEFAULT_CHARSET,
        ..Default::default()
    };
    // SAFETY: plain GDI calls; the screen's DC is released right after the enumeration, which
    // finishes before `out` is read.
    unsafe {
        let dc = GetDC(None);
        EnumFontFamiliesExW(
            dc,
            &raw const query,
            Some(each),
            LPARAM(&raw mut out as isize),
            0,
        );
        ReleaseDC(None, dc);
    }
    out
}

/// The Mac's font list may only be asked on the main thread.
#[cfg(target_os = "macos")]
async fn on_main(app: &tauri::AppHandle) -> Vec<String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let asked = app.run_on_main_thread(move || {
        let _ = tx.send(installed());
    });
    if asked.is_err() {
        return Vec::new();
    }
    rx.await.unwrap_or_default()
}

#[cfg(target_os = "macos")]
fn installed() -> Vec<String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSFontManager, NSFontTraitMask};
    use objc2_foundation::NSNumber;

    let Some(main) = MainThreadMarker::new() else {
        return Vec::new();
    };
    let fonts = NSFontManager::sharedFontManager(main);
    let fixed = |family: &objc2_foundation::NSString| {
        let Some(members) = fonts.availableMembersOfFontFamily(family) else {
            return false;
        };
        // Each is: name, style, weight, traits.
        members.iter().any(|m| {
            (m.count() > 3)
                .then(|| m.objectAtIndex(3).downcast::<NSNumber>().ok())
                .flatten()
                .is_some_and(|t| t.as_usize() & NSFontTraitMask::FixedPitchFontMask.0 != 0)
        })
    };
    fonts
        .availableFontFamilies()
        .iter()
        .filter(|f| fixed(f))
        .map(|f| f.to_string())
        .collect()
}

/// fontconfig knows them on Linux; without it there are none to list.
#[cfg(not(any(windows, target_os = "macos")))]
fn installed() -> Vec<String> {
    std::process::Command::new("fc-list")
        .args([":spacing=mono", "--format", "%{family[0]}\n"])
        .output()
        .map(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .map(|l| l.trim().to_owned())
                .collect()
        })
        .unwrap_or_default()
}
