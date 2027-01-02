//! Thin Tauri glue: commands validate input, call core crates, map errors to `AppError`.

mod backups;
mod clipboard;
mod commands;
mod device;
mod fonts;
mod fullscreen;
mod glance;
mod grouprun;
mod hello;
mod history;
mod imports;
mod instance;
mod launch;
mod library;
mod master;
mod menubar;
mod moved;
mod passwords;
mod platform;
mod procs;
mod profiles;
mod recording;
mod rooms;
mod savefile;
mod scrollback;
mod sessions;
mod sftp;
mod snap;
mod snippets;
mod spare;
mod sshconfig;
mod state;
mod sync;
mod system;
mod tunnels;
mod updates;
mod vault;
mod webview;
mod winmgr;
mod workspaces;

pub use system::before_start;

use std::sync::Arc;

use tauri::Manager;

use tauri_specta::{Builder, collect_commands, collect_events};

/// Path of the generated TypeScript bindings, anchored to this crate (not the cwd).
pub const BINDINGS_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../src/lib/ipc/bindings.ts");

/// Every IPC command and event the UI may use. The single source of truth for bindings.
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::app_info,
            profiles::profiles_get,
            profiles::profile_create,
            profiles::profile_rename,
            profiles::profile_set_hosts,
            profiles::profiles_set_start,
            profiles::profile_delete,
            profiles::profile_switch,
            profiles::profile_close,
            profiles::profile_reopen,
            vault::vault_status,
            vault::vault_create,
            vault::vault_create_shared,
            vault::vault_unlock,
            vault::vault_unlock_remembered,
            vault::vault_recover,
            vault::vault_change_password,
            vault::vault_lock,
            vault::vault_forget_device,
            vault::vault_set_hello,
            vault::vault_activity,
            vault::vault_set_auto_lock,
            clipboard::clipboard_read_text,
            clipboard::clipboard_write_text,
            vault::vault_set_clipboard_clear,
            vault::vault_no_join,
            passwords::passwords_get,
            passwords::master_begin,
            passwords::master_open,
            passwords::master_add,
            passwords::master_drop,
            passwords::master_leave,
            passwords::master_apply,
            passwords::master_cancel,
            library::library_get,
            library::hosts::host_create,
            library::hosts::host_update,
            library::hosts::hosts_delete,
            library::hosts::hosts_restore,
            library::hosts::host_duplicate,
            library::hosts::hosts_bulk_edit,
            library::hosts::hosts_export,
            library::hosts::hosts_ping,
            library::hosts::host_wake,
            library::hosts::host_test,
            library::hosts::host_copy_password,
            library::keys::key_deploy,
            library::audit_list,
            library::hosts::host_set_favorite,
            library::hosts::group_create,
            library::hosts::group_rename,
            library::hosts::group_delete,
            library::keys::key_generate,
            library::keys::key_import,
            library::keys::key_rename,
            library::keys::key_set_certificate,
            library::keys::key_delete,
            library::keys::known_hosts_list,
            library::keys::known_host_delete,
            library::system::shells_list,
            library::system::serial_ports,
            library::import::import_known_hosts,
            imports::import_found,
            imports::import_preview,
            imports::import_apply,
            sshconfig::ssh_config_hosts,
            glance::host_glance,
            glance::host_glance_end,
            sessions::commands::session_open,
            sessions::commands::session_write,
            fonts::fonts_list,
            fullscreen::window_set_full_screen,
            fullscreen::window_is_full_screen,
            launch::launch_take,
            launch::outside_get,
            launch::outside_set_explorer,
            launch::outside_set_command,
            scrollback::scrollback_save,
            scrollback::scrollback_load,
            scrollback::scrollback_keep,
            sessions::commands::session_resize,
            sessions::commands::session_retry_now,
            sessions::commands::sessions_running,
            sessions::commands::session_ack,
            sessions::commands::session_host_key_decision,
            sessions::commands::session_prompt_response,
            sessions::commands::session_detach,
            sessions::commands::session_attach,
            sessions::commands::session_close,
            workspaces::workspaces_list,
            workspaces::workspace_save,
            workspaces::workspace_autosave,
            workspaces::workspace_delete,
            workspaces::workspace_set_startup,
            backups::backups_list,
            backups::backups_dir,
            backups::backup_now,
            backups::backup_restore,
            backups::backup_restore_pending,
            platform::desktop_prefs,
            platform::desktop_set_close_to_tray,
            platform::desktop_set_quick_hotkey,
            platform::desktop_set_quick,
            platform::tray_set_recent,
            platform::quick_toggle,
            platform::main_show,
            platform::window_visible,
            platform::window_present,
            platform::window_close,
            platform::window_close_stops,
            platform::app_quit,
            platform::tray_hosts_take,
            platform::app_restart,
            platform::window_tear_off,
            platform::window_handoff_take,
            winmgr::window_tab_drop,
            winmgr::window_drag_bar,
            winmgr::window_drag_track,
            winmgr::window_drag_end,
            spare::window_prepare,
            snap::window_snap_button,
            winmgr::window_new,
            winmgr::window_list,
            winmgr::window_tab_send,
            savefile::save_text,
            updates::update_check,
            updates::update_download,
            updates::update_install,
            sftp::browse::sftp_open,
            sftp::browse::sftp_list,
            sftp::browse::sftp_resolve,
            sftp::browse::sftp_mkdir,
            sftp::browse::sftp_touch,
            sftp::browse::sftp_rename,
            sftp::browse::sftp_move,
            sftp::browse::sftp_remove,
            sftp::browse::sftp_chmod,
            sftp::browse::sftp_preview,
            sftp::browse::sftp_close,
            sftp::edit::sftp_edit,
            sftp::edit::sftp_edit_resolve,
            sftp::edit::sftp_edit_versions,
            sftp::edit::sftp_edit_stop,
            sftp::edit::sftp_edit_path,
            sftp::dragout::sftp_drag_out,
            sftp::enqueue::transfers_upload,
            sftp::enqueue::transfers_download,
            sftp::transfers::transfers_list,
            sftp::transfers::transfer_cancel,
            sftp::transfers::transfer_pause,
            sftp::transfers::transfer_resume,
            sftp::transfers::transfers_clear,
            sftp::transfers::transfers_settings,
            sftp::transfers::transfers_set_settings,
            sftp::local::local_list,
            sftp::local::local_home,
            sftp::local::local_places,
            history::history_settings,
            history::history_set_settings,
            history::history_add,
            history::history_list,
            history::history_delete,
            history::history_clear,
            history::connections_list,
            history::notify,
            recording::recording_start,
            recording::recording_stop,
            recording::recording_status,
            recording::recordings_list,
            recording::recording_read,
            recording::recording_delete,
            recording::recording_export,
            tunnels::commands::tunnels_list,
            tunnels::commands::tunnel_save,
            tunnels::commands::tunnel_delete,
            tunnels::commands::tunnel_start,
            tunnels::commands::tunnel_stop,
            tunnels::commands::tunnels_autostart,
            tunnels::ports::port_check,
            snippets::snippets_list,
            snippets::snippet_save,
            snippets::snippet_delete,
            snippets::secrets_list,
            snippets::secret_set,
            snippets::secret_delete,
            snippets::session_type,
            grouprun::group_run,
            grouprun::group_run_cancel,
            sync::sync_status,
            sync::sync_enable,
            sync::sync_now,
            sync::sync_disable,
        ])
        .events(collect_events![
            sessions::SessionStateEvent,
            winmgr::TabsArrivedEvent,
            winmgr::TabAttachPreviewEvent,
            winmgr::TabJoinEvent,
            snap::SnapHoverEvent,
            state::VaultLockedEvent,
            platform::MainTabsClosedEvent,
            platform::QuitAskEvent,
            rooms::ProfilesChangedEvent,
            vault::VaultUnlockedEvent,
            platform::TrayConnectEvent,
            platform::QuickSlideEvent,
            launch::LaunchEvent,
            sftp::Transfer,
            sftp::edit::EditEvent,
            tunnels::TunnelStatsEvent,
            grouprun::GroupRunEvent,
            menubar::MenuCommandEvent
        ])
}

/// Write `src/lib/ipc/bindings.ts`.
pub fn export_bindings() -> Result<(), String> {
    specta_builder()
        .export(
            specta_typescript::Typescript::default().header("// @ts-nocheck\n/* eslint-disable */"),
            BINDINGS_PATH,
        )
        .map_err(|e| e.to_string())
}

/// Debug builds keep the TS bindings current at start, but write the file only when it
/// changed: rewriting it unchanged makes the dev server reload the page a second time.
#[cfg(debug_assertions)]
fn refresh_bindings() {
    let fresh = std::env::temp_dir().join("hopsh-bindings.ts");
    let exported = specta_builder().export(
        specta_typescript::Typescript::default().header("// @ts-nocheck\n/* eslint-disable */"),
        &fresh,
    );
    if let Err(e) = exported {
        eprintln!("failed to export TS bindings: {e}");
        return;
    }
    let (Ok(new), current) = (std::fs::read(&fresh), std::fs::read(BINDINGS_PATH)) else {
        return;
    };
    if current.ok().as_deref() != Some(new.as_slice())
        && let Err(e) = std::fs::write(BINDINGS_PATH, new)
    {
        eprintln!("failed to write TS bindings: {e}");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // `hopsh --export-bindings` (used by `just bindings` and CI) writes the TS file and exits.
    // A unit test can't do this on Windows: test binaries lack the app manifest the webview needs.
    if std::env::args().any(|a| a == "--export-bindings") {
        match export_bindings() {
            Ok(()) => std::process::exit(0),
            Err(e) => {
                eprintln!("failed to export TS bindings: {e}");
                std::process::exit(1);
            }
        }
    }

    let builder = specta_builder();

    #[cfg(debug_assertions)]
    refresh_bindings();

    let quick_mode = platform::quick_mode();
    let mut app_builder = tauri::Builder::default();
    // One Hopsh at a time: launching it again (or the pinned quick terminal) hands over to the
    // running copy. Dev builds and HOPSH_DATA_DIR runs (tests, portable) stay independent.
    if cfg!(not(debug_assertions)) && std::env::var_os("HOPSH_DATA_DIR").is_none() {
        app_builder = app_builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            launch::ask(app, &args, std::path::Path::new(&cwd));
            platform::on_second_instance(app, &args);
        }));
    }
    let result = app_builder
        .manage(winmgr::TabDrags::default())
        .manage(spare::Spare::default())
        .manage(launch::Launches::default())
        .manage(updates::Pending::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| platform::on_shortcut(app, event.state))
                .build(),
        )
        .invoke_handler(builder.invoke_handler())
        .on_window_event(platform::on_window_event)
        .setup(move |app| {
            builder.mount_events(app);
            // HOPSH_DATA_DIR lets tests (and portable installs) keep data out of the user's profile.
            let custom = std::env::var_os("HOPSH_DATA_DIR");
            let root = match &custom {
                Some(dir) => std::path::PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            if custom.is_some() {
                state::keychain::set_data_scope(&root);
                moved::rename_in(&root)?;
            } else if !moved::take_over(app.handle(), &root) {
                std::process::exit(0);
            }
            sftp::edit::clear_temp();
            webview::clear_stale_caches(app.handle());
            // Window, hotkey and transfer settings belong to this computer, not a profile.
            let device = device::Device::open(root.clone());
            // Each profile is its own data folder; open the last used one.
            let (profiles, start) = profiles::Profiles::open(root.clone());
            app.manage(profiles);
            // `hopsh --quick` opens the last profile without asking.
            let asking = (start.ask && !quick_mode).then(|| "main".to_owned());
            app.manage(rooms::Rooms::new(start.id.clone(), asking));
            let handle = app.handle().clone();
            let (close_to_tray, hotkey, transfer) = tauri::async_runtime::block_on(async {
                let room = rooms::open_held(&handle, &start.id, &root, start.held).await?;
                let store = &room.state::<Arc<state::AppState>>().store;
                // Device settings; one not saved there yet comes from this profile once.
                let saved = device.get();
                let close_to_tray = match saved.close_to_tray {
                    Some(v) => v,
                    None => store
                        .setting::<bool>(platform::CLOSE_TO_TRAY_KEY)
                        .await?
                        .unwrap_or(true),
                };
                let hotkey = match saved.hotkey {
                    Some(v) => v,
                    None => store
                        .setting::<String>(platform::HOTKEY_KEY)
                        .await?
                        .unwrap_or_else(|| platform::HOTKEY_DEFAULT.to_owned()),
                };
                let transfer = sftp::TransferSettings {
                    download_dir: saved.download_dir,
                    editor: saved.editor,
                    concurrency: match saved.transfer_concurrency {
                        Some(v) => v,
                        None => store.setting(sftp::CONCURRENCY_KEY).await?.unwrap_or(3),
                    },
                    limit_kbps: match saved.transfer_limit_kbps {
                        Some(v) => v,
                        None => store.setting(sftp::LIMIT_KEY).await?.unwrap_or(0),
                    },
                };
                room.state::<sftp::Files>().apply(&transfer);
                Ok::<_, hopsh_core::AppError>((close_to_tray, hotkey, transfer))
            })
            .map_err(|e| e.message)?;
            device.update(|d| {
                d.close_to_tray = Some(close_to_tray);
                d.hotkey = Some(hotkey.clone());
                d.transfer_concurrency = Some(transfer.concurrency);
                d.transfer_limit_kbps = Some(transfer.limit_kbps);
            })?;
            app.manage(device);
            rooms::spawn_watch(app.handle().clone());
            app.manage(platform::Platform::new(close_to_tray, hotkey));
            // Without one Hopsh still works: closing its window then ends it.
            if let Err(e) = platform::init_tray(app.handle()) {
                eprintln!("hopsh: no tray icon: {e}");
            }
            platform::init_hotkey(app.handle());
            #[cfg(target_os = "macos")]
            menubar::init(app.handle())?;
            let args: Vec<String> = std::env::args().collect();
            launch::ask(
                app.handle(),
                &args,
                &std::env::current_dir().unwrap_or_default(),
            );
            // `hopsh --quick` opens only the quick terminal; Hopsh opens from its button.
            if quick_mode {
                platform::open_quick(app.handle());
            } else {
                platform::show_main(app.handle());
            }
            Ok(())
        })
        .build(tauri::generate_context!());

    match result {
        Ok(app) => app.run(|_app, event| match event {
            tauri::RunEvent::Exit => sftp::edit::clear_temp(),
            // Clicked in the Dock with every window closed.
            #[cfg(target_os = "macos")]
            tauri::RunEvent::Reopen {
                has_visible_windows: false,
                ..
            } => platform::show_main(_app),
            _ => {}
        }),
        Err(e) => {
            eprintln!("error while running Hopsh: {e}");
            std::process::exit(1);
        }
    }
}
