mod bw;
mod clipboard;
mod commands;
mod error;
mod models;
mod security;
mod settings;
mod state;

use state::AppState;
use tauri::{Manager, WindowEvent};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            let handle = app.handle().clone();

            // Isolated Bitwarden CLI profile lives under %APPDATA%\Lemonade\bwdata.
            settings::migrate_legacy_dir(&handle);
            let _ = std::fs::create_dir_all(settings::bw_data_dir(&handle));

            let (hello_available, hello_reason) = security::hello_availability();
            let loaded = settings::load(&handle);
            app.manage(AppState::new(loaded, hello_available, hello_reason));
            security::register_app(&handle);

            // Main-window hardening: screen-capture protection + Win32 session hooks.
            if let Some(window) = app.get_webview_window("main") {
                match window.hwnd() {
                    Ok(hwnd) => {
                        if let Err(e) = security::install_session_hooks(hwnd.0) {
                            eprintln!("Lemonade: session/power hooks unavailable: {e}");
                        }
                        let enabled = handle.state::<AppState>().settings_snapshot().capture_protection;
                        if enabled {
                            commands::apply_capture(&handle, true);
                        }
                    }
                    Err(e) => eprintln!("Lemonade: main window handle unavailable: {e}"),
                }
            }

            // Resolve the bundled CLI version in the background so boot stays instant.
            let version_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                let version = bw::fetch_bw_version(&version_handle).await;
                let state = version_handle.state::<AppState>();
                *state.bw_version.lock().unwrap_or_else(|e| e.into_inner()) = version;
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::Resized(_) = event {
                // On Windows a minimize arrives as a resize with a 0x0 client area.
                if window.is_minimized().unwrap_or(false) {
                    bw::trigger_system_lock(window.app_handle(), "minimize");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::check_vault_status,
            commands::configure_server,
            commands::login,
            commands::login_api_key,
            commands::logout,
            commands::vault_unlock,
            commands::vault_lock,
            commands::vault_sync,
            commands::list_items,
            commands::list_folders,
            commands::create_item,
            commands::update_item,
            commands::toggle_favorite,
            commands::delete_item,
            commands::get_totp,
            commands::generate_secret,
            commands::copy_secret,
            commands::clear_clipboard,
            commands::get_settings,
            commands::update_settings,
            commands::set_capture_protection,
            commands::hello_status,
            commands::hello_set_enabled,
            commands::hello_quick_unlock,
            commands::hello_forget,
            commands::pin_status,
            commands::pin_set,
            commands::pin_disable,
            commands::pin_unlock,
            commands::open_uri,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Lemonade")
        .run(|app_handle, event| match event {
            // Lock the vault, wipe the clipboard and kill the `bw serve` sidecar on exit.
            tauri::RunEvent::ExitRequested { .. } => bw::shutdown(app_handle),
            tauri::RunEvent::Exit => bw::shutdown(app_handle),
            _ => {}
        });
}
