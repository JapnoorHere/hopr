//! Windows Hello: a face, fingerprint or PIN instead of the master password.
//!
//! The vault key is the one "Remember on this device" keeps in the system's credential store;
//! Hello decides when Hopsh may use it. It guards against someone at your unlocked desk, not
//! against a program running as you, which could read that store with or without Hello.

/// Settings key (per profile): the remembered key asks for Hello first.
pub const KEY: &str = "vault.hello";

#[cfg(windows)]
mod imp {
    use hopsh_core::{AppError, ErrorCode};
    use windows::Security::Credentials::UI::{
        UserConsentVerificationResult as Answer, UserConsentVerifier,
        UserConsentVerifierAvailability,
    };
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows::core::HSTRING;
    use windows_future::IAsyncOperation;

    fn fail(e: &windows::core::Error) -> AppError {
        AppError::internal("Windows Hello didn't answer", e)
    }

    /// Set up on this computer. Asked once per run: it doesn't change while Hopsh runs, and the
    /// question takes a moment.
    pub async fn available() -> bool {
        static KNOWN: tokio::sync::OnceCell<bool> = tokio::sync::OnceCell::const_new();
        *KNOWN
            .get_or_init(|| async {
                tokio::task::spawn_blocking(|| {
                    UserConsentVerifier::CheckAvailabilityAsync()
                        .and_then(|op| op.join())
                        .is_ok_and(|a| a == UserConsentVerifierAvailability::Available)
                })
                .await
                .unwrap_or(false)
            })
            .await
    }

    #[allow(unsafe_code)] // Desktop apps must name their window, which only the interop call can.
    fn ask(hwnd: isize, why: &str) -> windows::core::Result<Answer> {
        let api: IUserConsentVerifierInterop =
            windows::core::factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        // SAFETY: the handle is of a window of ours; a closed one makes the call fail.
        let op: IAsyncOperation<Answer> = unsafe {
            api.RequestVerificationForWindowAsync(HWND(hwnd as *mut _), &HSTRING::from(why))?
        };
        op.join()
    }

    /// Show the prompt over `window` and wait for the answer.
    pub async fn verify(window: &tauri::WebviewWindow, why: &'static str) -> Result<(), AppError> {
        let hwnd = window
            .hwnd()
            .map_err(|e| AppError::internal("Windows Hello needs a window", e))?
            .0 as isize;
        let answer = tokio::task::spawn_blocking(move || ask(hwnd, why))
            .await
            .map_err(|e| AppError::internal("Windows Hello didn't answer", e))?
            .map_err(|e| fail(&e))?;
        match answer {
            Answer::Verified => Ok(()),
            Answer::Canceled => Err(AppError::new(ErrorCode::Cancelled, "Cancelled")),
            Answer::RetriesExhausted => Err(AppError::invalid(
                "Too many tries. Use your master password",
            )),
            _ => Err(AppError::invalid(
                "Windows Hello isn't ready. Use your master password",
            )),
        }
    }
}

#[cfg(not(windows))]
mod imp {
    use hopsh_core::AppError;

    #[allow(clippy::unused_async)] // Same shape as on Windows.
    pub async fn available() -> bool {
        false
    }

    #[allow(clippy::unused_async)]
    pub async fn verify(_: &tauri::WebviewWindow, _: &'static str) -> Result<(), AppError> {
        Err(AppError::invalid("Windows Hello is only on Windows"))
    }
}

pub use imp::{available, verify};
