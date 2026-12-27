//! Dragging server files out to Explorer (or any program that takes files). Windows is told
//! their names at once and asks for the contents only when they are dropped: then each file
//! is downloaded and handed over as a stream, while Explorer shows its copy window.

use hopsh_core::AppError;
use hopsh_core::model::RemoteKind;
use tauri::AppHandle;

use super::{check_path, sftp};

/// More than this is work for the transfer list, which can pause and resume.
const MAX_ITEMS: usize = 2000;
/// Longest path a file description holds, with its closing zero.
const MAX_PATH: usize = 259;

/// One file or folder being dragged.
#[cfg_attr(not(windows), allow(dead_code))] // Dragging out is for Windows only so far.
struct Item {
    remote: String,
    /// Where it goes below the drop folder, with backslashes.
    name: String,
    dir: bool,
    /// Unknown for a link, whose own size isn't that of the file it leads to.
    size: Option<u64>,
    /// Unix seconds.
    modified: Option<u32>,
}

/// A server's file name as Windows can write it. It can't lead out of the folder either.
fn windows_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    // Windows drops dots and spaces at the end.
    let kept = clean.trim_end_matches(['.', ' ']);
    if kept.is_empty() {
        "_".to_owned()
    } else {
        kept.to_owned()
    }
}

async fn items(app: &AppHandle, host_id: &str, paths: Vec<String>) -> Result<Vec<Item>, AppError> {
    let s = sftp(app, host_id).await?;
    let mut out = Vec::new();
    let mut todo = Vec::new();
    for p in paths {
        check_path(&p)?;
        todo.push((s.stat(&p).await?, String::new()));
    }
    while let Some((entry, above)) = todo.pop() {
        let name = format!("{above}{}", windows_name(&entry.name));
        if name.encode_utf16().count() > MAX_PATH {
            return Err(AppError::invalid(format!(
                "{} is too deep to drag. Use Download instead.",
                entry.name
            )));
        }
        let dir = entry.kind == RemoteKind::Dir;
        if dir {
            for child in s.list(&entry.path).await? {
                todo.push((child, format!("{name}\\")));
            }
        }
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let size = (entry.kind == RemoteKind::File).then_some(entry.size as u64);
        let modified = entry.modified;
        out.push(Item {
            remote: entry.path,
            name,
            dir,
            size,
            modified,
        });
        if out.len() + todo.len() > MAX_ITEMS {
            return Err(AppError::invalid(format!(
                "More than {MAX_ITEMS} files. Use Download instead."
            )));
        }
    }
    Ok(out)
}

/// Hand a drag that left the window over to Windows. Returns once it is dropped or given up;
/// the files themselves are copied after that.
#[tauri::command]
#[specta::specta]
pub async fn sftp_drag_out(
    app: AppHandle,
    host_id: String,
    paths: Vec<String>,
) -> Result<bool, AppError> {
    let items = items(&app, &host_id, paths).await?;
    #[cfg(windows)]
    {
        let (tx, rx) = tokio::sync::oneshot::channel();
        let handle = app.clone();
        // OLE's drag runs on the thread that owns the window.
        app.run_on_main_thread(move || {
            let _ = tx.send(native::drag(handle, host_id, items));
        })
        .map_err(|e| AppError::internal("Couldn't start the drag", e))?;
        rx.await
            .map_err(|e| AppError::internal("The drag ended early", e))?
    }
    #[cfg(not(windows))]
    {
        let _ = items;
        Err(AppError::invalid("Use Download on this system"))
    }
}

/// The COM objects Windows' drag and drop asks for.
#[cfg(windows)]
#[allow(unsafe_code)] // OLE has no safe binding; each block says why it holds.
mod native {
    use std::path::{Path, PathBuf};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    use hopsh_core::AppError;
    use tauri::AppHandle;
    use windows::Win32::Foundation::{
        CloseHandle, DATA_S_SAMEFORMATETC, DRAGDROP_S_CANCEL, DRAGDROP_S_DROP,
        DRAGDROP_S_USEDEFAULTCURSORS, DV_E_FORMATETC, E_FAIL, E_NOTIMPL, FILETIME, HANDLE,
        OLE_E_ADVISENOTSUPPORTED, S_OK,
    };
    use windows::Win32::Storage::FileSystem::{FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_NORMAL};
    use windows::Win32::System::Com::{
        COWAIT_DISPATCH_CALLS, COWAIT_DISPATCH_WINDOW_MESSAGES, CoWaitForMultipleHandles,
        DATADIR_GET, DVASPECT_CONTENT, FORMATETC, IAdviseSink, IBindCtx, IDataObject,
        IDataObject_Impl, IEnumFORMATETC, IEnumSTATDATA, IStream, STGM_READ, STGM_SHARE_DENY_NONE,
        STGMEDIUM, STGMEDIUM_0, TYMED_HGLOBAL, TYMED_ISTREAM,
    };
    use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
    use windows::Win32::System::Memory::{GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalUnlock};
    use windows::Win32::System::Ole::{
        DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE, DoDragDrop, IDropSource, IDropSource_Impl,
    };
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS};
    use windows::Win32::System::Threading::{CreateEventW, SetEvent};
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::Shell::{
        CFSTR_FILECONTENTS, CFSTR_FILEDESCRIPTORW, FD_ATTRIBUTES, FD_FILESIZE, FD_PROGRESSUI,
        FD_UNICODE, FD_WRITESTIME, FILEDESCRIPTORW, IDataObjectAsyncCapability,
        IDataObjectAsyncCapability_Impl, SHCreateStdEnumFmtEtc, SHCreateStreamOnFileEx,
    };
    use windows::core::{BOOL, HRESULT, HSTRING, PCWSTR, Ref, implement};

    use super::super::edit::temp_root;
    use super::super::sftp;
    use super::Item;

    /// A file being asked for by the drop target shouldn't take a day.
    const WAIT_STEP_MS: u32 = 60_000;
    /// 1 Jan 1601 to 1 Jan 1970, in Windows' steps of 100 ns.
    const EPOCH: u64 = 116_444_736_000_000_000;

    fn format_of(name: PCWSTR) -> u16 {
        // SAFETY: the names are static, zero-terminated strings.
        let id = unsafe { RegisterClipboardFormatW(name) };
        u16::try_from(id).unwrap_or(0)
    }

    fn filetime(unix: u32) -> FILETIME {
        let t = u64::from(unix) * 10_000_000 + EPOCH;
        #[allow(clippy::cast_possible_truncation)] // the two halves of one number
        FILETIME {
            dwLowDateTime: t as u32,
            dwHighDateTime: (t >> 32) as u32,
        }
    }

    fn describe(item: &Item) -> FILEDESCRIPTORW {
        let mut name = [0u16; 260];
        for (to, from) in name.iter_mut().zip(item.name.encode_utf16().take(259)) {
            *to = from;
        }
        let size = item.size.unwrap_or(0);
        let mut flags = FD_ATTRIBUTES.0 | FD_PROGRESSUI.0 | FD_UNICODE.0;
        if item.size.is_some() {
            flags |= FD_FILESIZE.0;
        }
        if item.modified.is_some() {
            flags |= FD_WRITESTIME.0;
        }
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        FILEDESCRIPTORW {
            dwFlags: flags as u32,
            dwFileAttributes: if item.dir {
                FILE_ATTRIBUTE_DIRECTORY.0
            } else {
                FILE_ATTRIBUTE_NORMAL.0
            },
            ftLastWriteTime: item.modified.map(filetime).unwrap_or_default(),
            nFileSizeHigh: (size >> 32) as u32,
            nFileSizeLow: size as u32,
            cFileName: name,
            ..Default::default()
        }
    }

    /// `FILEGROUPDESCRIPTORW`: a count, then that many descriptions.
    fn descriptions(items: &[Item]) -> Vec<u8> {
        let mut out = u32::try_from(items.len())
            .unwrap_or(0)
            .to_ne_bytes()
            .to_vec();
        for item in items {
            let d = describe(item);
            // SAFETY: a packed struct of plain numbers, read as the bytes it is made of.
            out.extend_from_slice(unsafe {
                std::slice::from_raw_parts(
                    (&raw const d).cast::<u8>(),
                    size_of::<FILEDESCRIPTORW>(),
                )
            });
        }
        out
    }

    fn global(bytes: &[u8]) -> windows::core::Result<STGMEDIUM> {
        // SAFETY: the block is as long as `bytes`, locked while it is filled, and then belongs
        // to whoever receives the medium.
        unsafe {
            let block = GlobalAlloc(GMEM_MOVEABLE, bytes.len())?;
            let to = GlobalLock(block);
            if to.is_null() {
                return Err(E_FAIL.into());
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), to.cast::<u8>(), bytes.len());
            let _ = GlobalUnlock(block);
            Ok(STGMEDIUM {
                tymed: u32::try_from(TYMED_HGLOBAL.0).unwrap_or(0),
                u: STGMEDIUM_0 { hGlobal: block },
                pUnkForRelease: std::mem::ManuallyDrop::new(None),
            })
        }
    }

    fn wanted(format: u16, tymed: i32) -> FORMATETC {
        FORMATETC {
            cfFormat: format,
            ptd: std::ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: u32::try_from(tymed).unwrap_or(0),
        }
    }

    /// An event handle that closes itself.
    struct Event(HANDLE);
    // SAFETY: event handles may be used and closed from any thread.
    unsafe impl Send for Event {}
    // SAFETY: as above.
    unsafe impl Sync for Event {}
    impl Drop for Event {
        fn drop(&mut self) {
            // SAFETY: ours, and closed once.
            let _ = unsafe { CloseHandle(self.0) };
        }
    }

    #[implement(IDataObject, IDataObjectAsyncCapability)]
    pub(super) struct Dragged {
        app: AppHandle,
        host_id: String,
        items: Vec<Item>,
        /// Downloads wait here until the target has read them.
        temp: PathBuf,
        descriptor: u16,
        contents: u16,
        busy: AtomicBool,
    }

    impl Drop for Dragged {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.temp);
        }
    }

    impl Dragged {
        /// Download one file, keeping the app alive meanwhile: this runs on its main thread.
        fn fetch(&self, index: usize) -> windows::core::Result<PathBuf> {
            let item = self
                .items
                .get(index)
                .filter(|i| !i.dir)
                .ok_or(DV_E_FORMATETC)?;
            let to = self.temp.join(index.to_string());
            // SAFETY: a plain unnamed event, manual reset, not signalled.
            let ready = Arc::new(Event(unsafe { CreateEventW(None, true, false, None)? }));
            let ok = Arc::new(AtomicBool::new(false));
            let (app, host, remote) = (self.app.clone(), self.host_id.clone(), item.remote.clone());
            let (done, good, path) = (ready.clone(), ok.clone(), to.clone());
            tauri::async_runtime::spawn(async move {
                let got = async {
                    let s = sftp(&app, &host).await?;
                    s.download(&remote, &path, false, &AtomicBool::new(false), |_, _| {})
                        .await
                };
                match got.await {
                    Ok(_) => good.store(true, Ordering::Release),
                    Err(e) => eprintln!("hopsh: dragging {remote} out: {}", e.message),
                }
                // SAFETY: the handle lives as long as this Arc.
                let _ = unsafe { SetEvent(done.0) };
            });
            #[allow(clippy::cast_sign_loss)]
            let flags = (COWAIT_DISPATCH_CALLS.0 | COWAIT_DISPATCH_WINDOW_MESSAGES.0) as u32;
            // SAFETY: waits on our own event; windows and COM calls are served meanwhile.
            while unsafe { CoWaitForMultipleHandles(flags, WAIT_STEP_MS, &[ready.0]) }.is_err() {}
            if ok.load(Ordering::Acquire) {
                Ok(to)
            } else {
                Err(E_FAIL.into())
            }
        }
    }

    fn stream(path: &Path) -> windows::core::Result<STGMEDIUM> {
        let name = HSTRING::from(path);
        // SAFETY: an existing file, opened for reading only.
        let s: IStream = unsafe {
            SHCreateStreamOnFileEx(&name, STGM_READ.0 | STGM_SHARE_DENY_NONE.0, 0, false, None)?
        };
        Ok(STGMEDIUM {
            tymed: u32::try_from(TYMED_ISTREAM.0).unwrap_or(0),
            u: STGMEDIUM_0 {
                pstm: std::mem::ManuallyDrop::new(Some(s)),
            },
            pUnkForRelease: std::mem::ManuallyDrop::new(None),
        })
    }

    impl IDataObject_Impl for Dragged_Impl {
        fn GetData(&self, want: *const FORMATETC) -> windows::core::Result<STGMEDIUM> {
            // SAFETY: COM passes a valid request.
            let want = unsafe { want.as_ref() }.ok_or(DV_E_FORMATETC)?;
            if want.cfFormat == self.descriptor {
                return global(&descriptions(&self.items));
            }
            if want.cfFormat == self.contents
                && let Ok(index) = usize::try_from(want.lindex)
            {
                return stream(&self.fetch(index)?);
            }
            Err(DV_E_FORMATETC.into())
        }

        fn GetDataHere(&self, _: *const FORMATETC, _: *mut STGMEDIUM) -> windows::core::Result<()> {
            Err(E_NOTIMPL.into())
        }

        fn QueryGetData(&self, want: *const FORMATETC) -> HRESULT {
            // SAFETY: COM passes a valid request.
            match unsafe { want.as_ref() } {
                Some(w) if w.cfFormat == self.descriptor || w.cfFormat == self.contents => S_OK,
                _ => DV_E_FORMATETC,
            }
        }

        fn GetCanonicalFormatEtc(&self, _: *const FORMATETC, _: *mut FORMATETC) -> HRESULT {
            DATA_S_SAMEFORMATETC
        }

        fn SetData(
            &self,
            _: *const FORMATETC,
            _: *const STGMEDIUM,
            _: BOOL,
        ) -> windows::core::Result<()> {
            Err(E_NOTIMPL.into())
        }

        fn EnumFormatEtc(&self, direction: u32) -> windows::core::Result<IEnumFORMATETC> {
            if i32::try_from(direction) != Ok(DATADIR_GET.0) {
                return Err(E_NOTIMPL.into());
            }
            // SAFETY: the list is copied by the call.
            unsafe {
                SHCreateStdEnumFmtEtc(&[
                    wanted(self.descriptor, TYMED_HGLOBAL.0),
                    wanted(self.contents, TYMED_ISTREAM.0),
                ])
            }
        }

        fn DAdvise(
            &self,
            _: *const FORMATETC,
            _: u32,
            _: Ref<IAdviseSink>,
        ) -> windows::core::Result<u32> {
            Err(OLE_E_ADVISENOTSUPPORTED.into())
        }

        fn DUnadvise(&self, _: u32) -> windows::core::Result<()> {
            Err(OLE_E_ADVISENOTSUPPORTED.into())
        }

        fn EnumDAdvise(&self) -> windows::core::Result<IEnumSTATDATA> {
            Err(OLE_E_ADVISENOTSUPPORTED.into())
        }
    }

    /// Lets Explorer copy in the background, so neither it nor Hopsh stands still.
    impl IDataObjectAsyncCapability_Impl for Dragged_Impl {
        fn SetAsyncMode(&self, _: BOOL) -> windows::core::Result<()> {
            Ok(())
        }
        fn GetAsyncMode(&self) -> windows::core::Result<BOOL> {
            Ok(true.into())
        }
        fn StartOperation(&self, _: Ref<IBindCtx>) -> windows::core::Result<()> {
            self.busy.store(true, Ordering::Relaxed);
            Ok(())
        }
        fn InOperation(&self) -> windows::core::Result<BOOL> {
            Ok(self.busy.load(Ordering::Relaxed).into())
        }
        fn EndOperation(&self, _: HRESULT, _: Ref<IBindCtx>, _: u32) -> windows::core::Result<()> {
            self.busy.store(false, Ordering::Relaxed);
            Ok(())
        }
    }

    #[implement(IDropSource)]
    struct Source;

    impl IDropSource_Impl for Source_Impl {
        fn QueryContinueDrag(&self, escape: BOOL, keys: MODIFIERKEYS_FLAGS) -> HRESULT {
            if escape.as_bool() {
                DRAGDROP_S_CANCEL
            } else if keys.0 & MK_LBUTTON.0 == 0 {
                DRAGDROP_S_DROP
            } else {
                S_OK
            }
        }
        fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    pub(super) fn object(app: AppHandle, host_id: String, items: Vec<Item>) -> Dragged {
        Dragged {
            app,
            host_id,
            items,
            temp: temp_root()
                .join("drag")
                .join(uuid::Uuid::new_v4().to_string()),
            descriptor: format_of(CFSTR_FILEDESCRIPTORW),
            contents: format_of(CFSTR_FILECONTENTS),
            busy: AtomicBool::new(false),
        }
    }

    /// Run the drag until the button is let go. `Ok(false)`: nothing took the files.
    pub(super) fn drag(
        app: AppHandle,
        host_id: String,
        items: Vec<Item>,
    ) -> Result<bool, AppError> {
        // Listing a folder takes a moment; a button let go by now must not drop anything.
        // SAFETY: reads the state of a mouse button.
        if unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) } >= 0 {
            return Ok(false);
        }
        let data: IDataObject = object(app, host_id, items).into();
        let source: IDropSource = Source.into();
        let mut effect = DROPEFFECT_NONE;
        // SAFETY: runs on the thread that owns the window, where OLE is set up.
        let end = unsafe { DoDragDrop(&data, &source, DROPEFFECT_COPY, &raw mut effect) };
        if end.is_err() {
            return Err(
                AppError::invalid("Windows couldn't drag these files").with_detail(end.message())
            );
        }
        Ok(end == DRAGDROP_S_DROP && effect != DROPEFFECT_NONE)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn descriptions_hold_names_sizes_and_times() {
            let items = [
                Item {
                    remote: "/www".into(),
                    name: "www".into(),
                    dir: true,
                    size: None,
                    modified: None,
                },
                Item {
                    remote: "/www/ä.bin".into(),
                    name: "www\\ä.bin".into(),
                    dir: false,
                    size: Some(5_000_000_000),
                    modified: Some(1_700_000_000),
                },
            ];
            let bytes = descriptions(&items);
            assert_eq!(bytes.len(), 4 + 2 * size_of::<FILEDESCRIPTORW>());
            assert_eq!(size_of::<FILEDESCRIPTORW>(), 592, "as Windows lays it out");
            let d = describe(&items[1]);
            let name = d.cFileName;
            assert!(String::from_utf16_lossy(&name).starts_with("www\\ä.bin\0"));
            let (high, low) = (d.nFileSizeHigh, d.nFileSizeLow);
            assert_eq!((u64::from(high) << 32) | u64::from(low), 5_000_000_000);
            let t = d.ftLastWriteTime;
            let ticks = (u64::from(t.dwHighDateTime) << 32) | u64::from(t.dwLowDateTime);
            assert_eq!((ticks - EPOCH) / 10_000_000, 1_700_000_000);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::windows_name;

    #[test]
    fn names_are_made_safe_for_windows() {
        assert_eq!(windows_name("a:b?.txt"), "a_b_.txt");
        assert_eq!(windows_name("..\\..\\evil"), ".._.._evil");
        assert_eq!(windows_name(".."), "_");
        assert_eq!(windows_name("notes. "), "notes");
        assert_eq!(windows_name(".env"), ".env");
    }
}
