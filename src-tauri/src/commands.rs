//! Typed Tauri IPC commands. The WebView only ever talks to these functions –
//! it never learns the loopback port of `bw serve` and never speaks HTTP.

use std::sync::atomic::Ordering;
use std::time::Duration;

use reqwest::Method;
use serde_json::json;
use tauri::{AppHandle, Manager};
use zeroize::Zeroizing;

use crate::bw;
use crate::clipboard::{self, ClipboardArmed};
use crate::error::AppError;
use crate::models::*;
use crate::security;
use crate::settings::{self, Settings, SettingsPatch};
use crate::state::AppState;

fn valid_id(id: &str) -> Result<(), AppError> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::new("invalid_id", "Invalid item identifier."));
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Bootstrap & status
// ---------------------------------------------------------------------------

fn hello_snapshot(app: &AppHandle) -> HelloStatus {
    let state = app.state::<AppState>();
    let reason = state
        .hello_reason
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    HelloStatus {
        available: state.hello_available.load(Ordering::SeqCst),
        enabled: state.settings_snapshot().hello_quick_unlock,
        has_credential: settings::quick_unlock_path(app).exists(),
        reason,
    }
}

#[tauri::command]
pub async fn bootstrap(app: AppHandle) -> Result<Bootstrap, AppError> {
    let state = app.state::<AppState>();
    let vault = bw::cli_status(&app)
        .await
        .unwrap_or_else(|_| VaultStatus::unauthenticated());
    let bw_version = state
        .bw_version
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    Ok(Bootstrap {
        vault,
        settings: state.settings_snapshot(),
        hello: hello_snapshot(&app),
        versions: Versions {
            app: app.package_info().version.to_string(),
            bw: bw_version,
            tauri: tauri::VERSION.to_string(),
        },
        data_dir: settings::app_dir(&app).to_string_lossy().to_string(),
    })
}

#[tauri::command]
pub async fn check_vault_status(app: AppHandle) -> Result<VaultStatus, AppError> {
    bw::live_status(&app).await
}

#[tauri::command]
pub async fn configure_server(
    app: AppHandle,
    region: String,
    custom_url: Option<String>,
) -> Result<VaultStatus, AppError> {
    let url = match region.as_str() {
        "us" => "https://vault.bitwarden.com".to_string(),
        "eu" => "https://vault.bitwarden.eu".to_string(),
        "custom" => bw::normalize_server_url(&custom_url.unwrap_or_default())?,
        _ => return Err(AppError::new("invalid_region", "Unknown server region.")),
    };
    let status = bw::cli_status(&app).await?;
    if !status.is_unauthenticated() {
        return Err(AppError::new(
            "already_logged_in",
            "Log out of the current account before changing the server.",
        ));
    }
    let out = bw::run_bw(
        &app,
        &["config".to_string(), "server".to_string(), url],
        &[],
        Duration::from_secs(40),
    )
    .await?;
    if !out.success {
        return Err(AppError::new("bw_error", bw::error_text(&out)));
    }
    bw::cli_status(&app).await
}

// ---------------------------------------------------------------------------
// Authentication (CLI only – `bw serve` cannot log in)
// ---------------------------------------------------------------------------

/// Starts the sidecar and unlocks with the password that is still in memory
/// right after `bw login` so the user lands straight in the unlocked vault.
async fn finish_login(app: &AppHandle, password: &str) -> Result<LoginResult, AppError> {
    bw::ensure_serve(app).await?;
    match bw::serve_request(
        app,
        Method::POST,
        "/unlock",
        Some(json!({ "password": password })),
        Duration::from_secs(120),
    )
    .await
    {
        Ok(_) => {
            capture_hello_credential(app, password);
            let mut status = bw::live_status(app)
                .await
                .unwrap_or_else(|_| VaultStatus::unauthenticated());
            status.status = "unlocked".to_string();
            Ok(LoginResult {
                status: "unlocked".to_string(),
                message: None,
                vault: Some(status),
            })
        }
        Err(e) => Ok(LoginResult {
            status: "locked".to_string(),
            message: Some(e.message),
            vault: bw::live_status(app).await.ok(),
        }),
    }
}

#[tauri::command]
pub async fn login(
    app: AppHandle,
    email: String,
    password: String,
    method: Option<u32>,
    code: Option<String>,
) -> Result<LoginResult, AppError> {
    let password = Zeroizing::new(password);
    let email = email.trim().to_string();
    if email.is_empty() || !email.contains('@') {
        return Err(AppError::new(
            "invalid_email",
            "Enter the email address of your Bitwarden account.",
        ));
    }
    if password.is_empty() {
        return Err(AppError::new("invalid_password", "Enter your master password."));
    }
    let code = code
        .map(|c| Zeroizing::new(c.trim().to_string()))
        .filter(|c| !c.is_empty());

    // The master password travels through the child's environment (consumed by
    // `--passwordenv`), never through argv where process inspectors could read it.
    let mut args: Vec<String> = vec![
        "login".to_string(),
        email,
        "--passwordenv".to_string(),
        "BW_MASTER_PASSWORD".to_string(),
        "--raw".to_string(),
    ];
    if let Some(m) = method {
        args.push("--method".to_string());
        args.push(m.to_string());
        if let Some(c) = code.as_deref() {
            args.push("--code".to_string());
            args.push(c.to_string());
        }
    }

    let out = bw::run_bw(
        &app,
        &args,
        &[("BW_MASTER_PASSWORD", password.as_str())],
        Duration::from_secs(120),
    )
    .await?;

    if !out.success {
        let message = bw::error_text(&out);
        let lower = message.to_lowercase();
        let rejected = lower.contains("invalid")
            || lower.contains("incorrect")
            || lower.contains("failed")
            || lower.contains("expired")
            || lower.contains("too many")
            || lower.contains("rate limit");
        let needs_2fa = !rejected
            && (lower.contains("code is required")
                || lower.contains("no provider selected")
                || lower.contains("two-step login is required")
                || lower.contains("two-factor")
                || lower.contains("two factor"));
        if needs_2fa {
            return Ok(LoginResult {
                status: "two_factor_required".to_string(),
                message: Some(message),
                vault: None,
            });
        }
        return Err(AppError::new("login_failed", message));
    }

    // `out.stdout` is the freshly minted session key; it is wiped on drop and
    // deliberately never leaves Rust. The serve process gets its own session
    // from `/unlock` below.
    drop(out);
    finish_login(&app, &password).await
}

#[tauri::command]
pub async fn login_api_key(
    app: AppHandle,
    client_id: String,
    client_secret: String,
) -> Result<LoginResult, AppError> {
    let client_id = client_id.trim().to_string();
    let client_secret = Zeroizing::new(client_secret.trim().to_string());
    if client_id.is_empty() || client_secret.is_empty() {
        return Err(AppError::new(
            "invalid_api_key",
            "Enter both the client_id and the client_secret of your personal API key.",
        ));
    }

    let out = bw::run_bw(
        &app,
        &["login".to_string(), "--apikey".to_string(), "--raw".to_string()],
        &[
            ("BW_CLIENTID", client_id.as_str()),
            ("BW_CLIENTSECRET", client_secret.as_str()),
        ],
        Duration::from_secs(120),
    )
    .await?;

    if !out.success {
        return Err(AppError::new("login_failed", bw::error_text(&out)));
    }
    drop(out);

    // The API key authenticates the device; the vault still has to be unlocked
    // with the master password (or Windows Hello) via `bw serve`.
    let _ = bw::ensure_serve(&app).await;
    Ok(LoginResult {
        status: "locked".to_string(),
        message: Some("API key accepted. Unlock the vault with your master password.".to_string()),
        vault: bw::live_status(&app).await.ok(),
    })
}

#[tauri::command]
pub async fn logout(app: AppHandle) -> Result<VaultStatus, AppError> {
    bw::post_lock(&app).await;
    clipboard::disarm(&app, "logout");
    bw::invalidate_serve(&app);
    wipe_hello_credential(&app);
    wipe_pin(&app);
    let _ = bw::run_bw(&app, &["logout".to_string()], &[], Duration::from_secs(40)).await;
    bw::cli_status(&app).await
}

// ---------------------------------------------------------------------------
// Unlock / lock / sync
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn vault_unlock(app: AppHandle, password: String) -> Result<VaultStatus, AppError> {
    let password = Zeroizing::new(password);
    if password.is_empty() {
        return Err(AppError::new("empty_password", "Enter your master password."));
    }
    bw::ensure_serve(&app).await?;
    let result = bw::serve_request(
        &app,
        Method::POST,
        "/unlock",
        Some(json!({ "password": password.as_str() })),
        Duration::from_secs(120),
    )
    .await;

    match result {
        Ok(_) => {
            // Zeroizing<String> wipes the master password as soon as we leave this scope.
            capture_hello_credential(&app, &password);
            let mut status = bw::live_status(&app).await?;
            status.status = "unlocked".to_string();
            Ok(status)
        }
        Err(e) => {
            if e.code == "bw_error" || e.code == "bw_unreachable" {
                Err(AppError::new("unlock_failed", e.message))
            } else {
                Err(e)
            }
        }
    }
}

#[tauri::command]
pub async fn vault_lock(app: AppHandle, reason: Option<String>) -> Result<VaultStatus, AppError> {
    bw::lock_now(&app, reason.as_deref().unwrap_or("manual")).await
}

#[tauri::command]
pub async fn vault_sync(app: AppHandle) -> Result<VaultStatus, AppError> {
    bw::ensure_serve(&app).await?;
    match bw::serve_request(&app, Method::POST, "/sync", None, Duration::from_secs(180)).await {
        Ok(_) => bw::live_status(&app).await,
        Err(e) => {
            let code = if e.code == "bw_error" {
                "sync_failed".to_string()
            } else {
                e.code
            };
            Err(AppError::new(code, e.message))
        }
    }
}

// ---------------------------------------------------------------------------
// Vault CRUD
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn list_items(app: AppHandle) -> Result<Vec<VaultItem>, AppError> {
    let data = bw::serve_request(
        &app,
        Method::GET,
        "/list/object/items",
        None,
        Duration::from_secs(90),
    )
    .await?;
    // `res.data.data`: the list endpoint wraps the array in `{ object: "list", data: [...] }`.
    let list: ListData<VaultItem> = serde_json::from_value(data)
        .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected item list from Bitwarden: {e}")))?;
    Ok(list
        .data
        .into_iter()
        .filter(|item| item.deleted_date.is_none())
        .collect())
}

#[tauri::command]
pub async fn list_folders(app: AppHandle) -> Result<Vec<Folder>, AppError> {
    let data = bw::serve_request(
        &app,
        Method::GET,
        "/list/object/folders",
        None,
        Duration::from_secs(60),
    )
    .await?;
    let list: ListData<Folder> = serde_json::from_value(data)
        .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected folder list from Bitwarden: {e}")))?;
    Ok(list.data)
}

#[tauri::command]
pub async fn create_item(app: AppHandle, item: ItemInput) -> Result<VaultItem, AppError> {
    let payload = item.to_cipher_payload()?;
    let data = bw::serve_request(
        &app,
        Method::POST,
        "/object/item",
        Some(payload),
        Duration::from_secs(60),
    )
    .await?;
    serde_json::from_value::<VaultItem>(data)
        .map_err(|e| AppError::new("bw_parse_error", format!("The item was saved but could not be read back: {e}")))
}

#[tauri::command]
pub async fn update_item(app: AppHandle, id: String, item: ItemInput) -> Result<VaultItem, AppError> {
    valid_id(&id)?;
    let mut existing = bw::serve_request(
        &app,
        Method::GET,
        &format!("/object/item/{id}"),
        None,
        Duration::from_secs(60),
    )
    .await?;
    item.merge_into_cipher(&mut existing)?;
    let data = bw::serve_request(
        &app,
        Method::PUT,
        &format!("/object/item/{id}"),
        Some(existing),
        Duration::from_secs(60),
    )
    .await?;
    if data.is_null() {
        // Some CLI versions return an empty success payload for edits.
        let fresh = bw::serve_request(
            &app,
            Method::GET,
            &format!("/object/item/{id}"),
            None,
            Duration::from_secs(60),
        )
        .await?;
        return serde_json::from_value::<VaultItem>(fresh)
            .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected item payload: {e}")));
    }
    serde_json::from_value::<VaultItem>(data)
        .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected item payload: {e}")))
}

#[tauri::command]
pub async fn toggle_favorite(app: AppHandle, id: String, favorite: bool) -> Result<VaultItem, AppError> {
    valid_id(&id)?;
    let mut existing = bw::serve_request(
        &app,
        Method::GET,
        &format!("/object/item/{id}"),
        None,
        Duration::from_secs(60),
    )
    .await?;
    let obj = existing.as_object_mut().ok_or_else(|| {
        AppError::new("bw_parse_error", "Existing item payload was not a JSON object.")
    })?;
    obj.insert("favorite".to_string(), json!(favorite));
    let data = bw::serve_request(
        &app,
        Method::PUT,
        &format!("/object/item/{id}"),
        Some(existing),
        Duration::from_secs(60),
    )
    .await?;
    if data.is_null() {
        let fresh = bw::serve_request(
            &app,
            Method::GET,
            &format!("/object/item/{id}"),
            None,
            Duration::from_secs(60),
        )
        .await?;
        return serde_json::from_value::<VaultItem>(fresh)
            .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected item payload: {e}")));
    }
    serde_json::from_value::<VaultItem>(data)
        .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected item payload: {e}")))
}

#[tauri::command]
pub async fn delete_item(app: AppHandle, id: String) -> Result<(), AppError> {
    valid_id(&id)?;
    bw::serve_request(
        &app,
        Method::DELETE,
        &format!("/object/item/{id}"),
        None,
        Duration::from_secs(60),
    )
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn get_totp(app: AppHandle, id: String) -> Result<String, AppError> {
    valid_id(&id)?;
    let data = bw::serve_request(
        &app,
        Method::GET,
        &format!("/object/totp/{id}"),
        None,
        Duration::from_secs(20),
    )
    .await
    .map_err(|e| {
        if e.code == "bw_error" {
            AppError::new("totp_unavailable", e.message)
        } else {
            e
        }
    })?;
    let string: StringData = serde_json::from_value(data)
        .map_err(|e| AppError::new("totp_unavailable", format!("Unexpected TOTP response: {e}")))?;
    let code = string.data.trim().to_string();
    if code.is_empty() {
        return Err(AppError::new("totp_unavailable", "No TOTP code was returned."));
    }
    Ok(code)
}

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------

fn encode_component(raw: &str) -> String {
    let mut out = String::new();
    for b in raw.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[tauri::command]
pub async fn generate_secret(app: AppHandle, options: GenerateOptions) -> Result<String, AppError> {
    let passphrase = options.kind == "passphrase";
    let separator = {
        let trimmed = options.separator.trim();
        if trimmed.is_empty() || trimmed == "empty" {
            "-".to_string()
        } else if trimmed == "space" || trimmed == " " {
            "space".to_string()
        } else {
            trimmed.chars().next().map(|c| c.to_string()).unwrap_or_else(|| "-".to_string())
        }
    };

    let query = if passphrase {
        format!(
            "passphrase=true&words={}&separator={}&capitalize={}&includeNumber={}",
            options.words.clamp(3, 12),
            encode_component(&separator),
            options.capitalize,
            options.include_number
        )
    } else {
        let length = options.length.clamp(5, 128);
        let mut parts = vec![format!("length={length}")];
        if options.uppercase {
            parts.push("uppercase=true".to_string());
        }
        if options.lowercase {
            parts.push("lowercase=true".to_string());
        }
        if options.number {
            parts.push("number=true".to_string());
        }
        if options.special {
            parts.push("special=true".to_string());
        }
        if parts.len() == 1 {
            // Fall back to the CLI default character set (-uln).
            parts.push("uppercase=true".to_string());
            parts.push("lowercase=true".to_string());
            parts.push("number=true".to_string());
        }
        parts.join("&")
    };

    let path = format!("/generate?{query}");
    match bw::serve_request(&app, Method::GET, &path, None, Duration::from_secs(20)).await {
        Ok(data) => {
            let string: StringData = serde_json::from_value(data).map_err(|e| {
                AppError::new("generate_failed", format!("Unexpected generator response: {e}"))
            })?;
            Ok(string.data)
        }
        Err(e) if e.code == "unauthenticated" || e.code == "sidecar_missing" || e.code == "bw_unreachable" => {
            // Not logged in yet: fall back to the CLI generator (it works without a session).
            let mut args: Vec<String> = vec!["generate".to_string()];
            if passphrase {
                args.extend([
                    "--passphrase".to_string(),
                    "--words".to_string(),
                    options.words.clamp(3, 12).to_string(),
                    "--separator".to_string(),
                    if separator == "space" { " ".to_string() } else { separator.clone() },
                ]);
                if options.capitalize {
                    args.push("--capitalize".to_string());
                }
                if options.include_number {
                    args.push("--includeNumber".to_string());
                }
            } else {
                args.push("--length".to_string());
                args.push(options.length.clamp(5, 128).to_string());
                if options.uppercase {
                    args.push("--uppercase".to_string());
                }
                if options.lowercase {
                    args.push("--lowercase".to_string());
                }
                if options.number {
                    args.push("--number".to_string());
                }
                if options.special {
                    args.push("--special".to_string());
                }
            }
            let out = bw::run_bw(&app, &args, &[], Duration::from_secs(30)).await?;
            if !out.success {
                return Err(AppError::new("generate_failed", bw::error_text(&out)));
            }
            Ok(bw::strip_ansi(&out.stdout).trim().to_string())
        }
        Err(e) => Err(e),
    }
}

// ---------------------------------------------------------------------------
// Clipboard
// ---------------------------------------------------------------------------

#[tauri::command]
pub async fn copy_secret(
    app: AppHandle,
    text: String,
    label: String,
    ttl_secs: Option<u64>,
) -> Result<Option<ClipboardArmed>, AppError> {
    let text = Zeroizing::new(text);
    let default_ttl = app.state::<AppState>().settings_snapshot().clipboard_clear_seconds as u64;
    let ttl = ttl_secs.unwrap_or(default_ttl).min(3600);
    clipboard::copy_secret(&app, &text, &label, ttl)
}

#[tauri::command]
pub async fn clear_clipboard(app: AppHandle) -> Result<(), AppError> {
    clipboard::disarm(&app, "manual");
    Ok(())
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

pub fn apply_capture(app: &AppHandle, enabled: bool) {
    if let Some(window) = app.get_webview_window("main") {
        match window.hwnd() {
            Ok(hwnd) => {
                if let Err(e) = security::set_capture_protection(hwnd.0, enabled) {
                    eprintln!("Lemonade: could not update capture protection: {e}");
                }
            }
            Err(e) => eprintln!("Lemonade: main window handle unavailable: {e}"),
        }
    }
}

#[tauri::command]
pub async fn get_settings(app: AppHandle) -> Result<Settings, AppError> {
    Ok(app.state::<AppState>().settings_snapshot())
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, patch: SettingsPatch) -> Result<Settings, AppError> {
    let state = app.state::<AppState>();
    let _guard = state.settings_lock.lock().await;
    let mut next = state.settings_snapshot();
    next.apply(&patch);
    settings::save(&app, &next).map_err(|e| AppError::new("settings_save_failed", e))?;
    *state.settings.lock().unwrap_or_else(|e| e.into_inner()) = next.clone();
    if patch.capture_protection.is_some() {
        apply_capture(&app, next.capture_protection);
    }
    Ok(next)
}

#[tauri::command]
pub async fn set_capture_protection(app: AppHandle, enabled: bool) -> Result<Settings, AppError> {
    update_settings(
        app,
        SettingsPatch {
            capture_protection: Some(enabled),
            ..Default::default()
        },
    )
    .await
}

// ---------------------------------------------------------------------------
// Windows Hello quick unlock
// ---------------------------------------------------------------------------

fn store_hello_credential(app: &AppHandle, password: &str) -> Result<(), AppError> {
    let state = app.state::<AppState>();
    if !state.settings_snapshot().hello_quick_unlock
        || !state.hello_available.load(Ordering::SeqCst)
    {
        return Ok(());
    }
    let sealed = security::dpapi_protect(password.as_bytes())
        .map_err(|e| AppError::new("dpapi_failed", e))?;
    let dir = settings::app_dir(app);
    std::fs::create_dir_all(&dir).map_err(|e| AppError::new("io_error", e.to_string()))?;
    std::fs::write(settings::quick_unlock_path(app), sealed)
        .map_err(|e| AppError::new("io_error", e.to_string()))
}

fn capture_hello_credential(app: &AppHandle, password: &str) {
    let _ = store_hello_credential(app, password);
}

fn wipe_hello_credential(app: &AppHandle) {
    let path = settings::quick_unlock_path(app);
    if path.exists() {
        let _ = std::fs::remove_file(path);
    }
}

#[tauri::command]
pub async fn hello_status(app: AppHandle) -> Result<HelloStatus, AppError> {
    Ok(hello_snapshot(&app))
}

#[tauri::command]
pub async fn hello_set_enabled(app: AppHandle, enabled: bool) -> Result<HelloStatus, AppError> {
    let state = app.state::<AppState>();
    if enabled {
        if !state.hello_available.load(Ordering::SeqCst) {
            let reason = state
                .hello_reason
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .clone()
                .unwrap_or_else(|| "Windows Hello is not available on this device.".to_string());
            return Err(AppError::new("hello_unavailable", reason));
        }
        let verified = tauri::async_runtime::spawn_blocking(|| {
            security::hello_verify("Enable Windows Hello quick unlock for Lemonade")
        })
        .await
        .map_err(|e| AppError::new("hello_failed", e.to_string()))?
        .map_err(|e| AppError::new("hello_failed", e))?;
        if !verified {
            return Err(AppError::new(
                "hello_cancelled",
                "Windows Hello verification was cancelled.",
            ));
        }
    }

    let _guard = state.settings_lock.lock().await;
    let mut next = state.settings_snapshot();
    next.hello_quick_unlock = enabled;
    settings::save(&app, &next).map_err(|e| AppError::new("settings_save_failed", e))?;
    *state.settings.lock().unwrap_or_else(|e| e.into_inner()) = next;
    if enabled {
        // Only one quick-unlock method can be active at a time.
        let _pin_guard = state.pin_lock.lock().await;
        wipe_pin(&app);
    } else {
        wipe_hello_credential(&app);
    }
    Ok(hello_snapshot(&app))
}

#[tauri::command]
pub async fn hello_quick_unlock(app: AppHandle) -> Result<VaultStatus, AppError> {
    let state = app.state::<AppState>();
    if !state.settings_snapshot().hello_quick_unlock {
        return Err(AppError::new(
            "hello_disabled",
            "Windows Hello quick unlock is turned off in Settings.",
        ));
    }
    if !state.hello_available.load(Ordering::SeqCst) {
        return Err(AppError::new(
            "hello_unavailable",
            "Windows Hello is not available on this device. Unlock with your master password.",
        ));
    }

    let verified = tauri::async_runtime::spawn_blocking(|| security::hello_verify("Unlock your Lemonade vault"))
        .await
        .map_err(|e| AppError::new("hello_failed", e.to_string()))?
        .map_err(|e| AppError::new("hello_failed", e))?;
    if !verified {
        return Err(AppError::new(
            "hello_cancelled",
            "Windows Hello verification was cancelled.",
        ));
    }

    let path = settings::quick_unlock_path(&app);
    let sealed = std::fs::read(&path).map_err(|_| {
        AppError::new(
            "no_credential",
            "No Windows Hello credential is stored yet. Unlock once with your master password first.",
        )
    })?;
    let plain = security::dpapi_unprotect(&sealed).map_err(|_| {
        wipe_hello_credential(&app);
        AppError::new(
            "credential_invalid",
            "The stored quick-unlock credential could not be read. Unlock with your master password.",
        )
    })?;
    let password = Zeroizing::new(String::from_utf8(plain.to_vec()).map_err(|_| {
        wipe_hello_credential(&app);
        AppError::new("credential_invalid", "The stored quick-unlock credential is invalid.")
    })?);

    bw::ensure_serve(&app).await?;
    match bw::serve_request(
        &app,
        Method::POST,
        "/unlock",
        Some(json!({ "password": password.as_str() })),
        Duration::from_secs(120),
    )
    .await
    {
        Ok(_) => {
            let _ = store_hello_credential(&app, &password);
            bw::live_status(&app).await
        }
        Err(e) => {
            if e.code == "bw_error" {
                // The stored master password was rejected (e.g. it changed on the server).
                wipe_hello_credential(&app);
                Err(AppError::new(
                    "credential_stale",
                    "The saved quick-unlock credential is no longer valid. Unlock with your master password.",
                ))
            } else {
                Err(e)
            }
        }
    }
}

#[tauri::command]
pub async fn hello_forget(app: AppHandle) -> Result<HelloStatus, AppError> {
    wipe_hello_credential(&app);
    Ok(hello_snapshot(&app))
}

// ---------------------------------------------------------------------------
// PIN unlock
// ---------------------------------------------------------------------------
//
// The master password is sealed with DPAPI (current Windows user) and an
// iterated SHA-256 key derived from a random 16-byte salt + the PIN as DPAPI
// entropy, so a wrong PIN cannot decrypt it. Both the sealed blob (`pinunlock.bin`)
// and the DPAPI-sealed failure counter (`pinunlock.fail`, bound to the same salt)
// are checked under an async mutex; missing/tampered counter files or
// `PIN_MAX_ATTEMPTS` consecutive failures wipe the stored PIN credential.

const PIN_MAX_ATTEMPTS: u32 = 5;
const PIN_MAGIC: &[u8; 4] = b"LPN2";
const PIN_SALT_LEN: usize = 16;
const PIN_KDF_ROUNDS: u32 = 50_000;

fn derive_pin_entropy(salt: &[u8; PIN_SALT_LEN], pin: &str) -> Zeroizing<Vec<u8>> {
    use sha2::{Digest, Sha256};

    let mut hasher = Sha256::new();
    hasher.update(b"Lemonade-PIN-v2:");
    hasher.update(salt);
    hasher.update(pin.as_bytes());
    let mut state: Zeroizing<[u8; 32]> = Zeroizing::new(hasher.finalize().into());

    for _ in 1..PIN_KDF_ROUNDS {
        let mut round = Sha256::new();
        round.update(&*state);
        round.update(salt);
        *state = round.finalize().into();
    }

    Zeroizing::new(state.to_vec())
}

fn valid_pin(pin: &str) -> Result<(), AppError> {
    if pin.len() != 6 || !pin.chars().all(|c| c.is_ascii_digit()) {
        return Err(AppError::new("invalid_pin", "Enter a 6-digit PIN."));
    }
    Ok(())
}

fn parse_pin_blob(raw: &[u8]) -> Option<([u8; PIN_SALT_LEN], &[u8])> {
    if raw.len() <= PIN_MAGIC.len() + PIN_SALT_LEN || &raw[..PIN_MAGIC.len()] != PIN_MAGIC {
        return None;
    }
    let mut salt = [0u8; PIN_SALT_LEN];
    salt.copy_from_slice(&raw[PIN_MAGIC.len()..PIN_MAGIC.len() + PIN_SALT_LEN]);
    Some((salt, &raw[PIN_MAGIC.len() + PIN_SALT_LEN..]))
}

fn read_sealed_pin_failures(app: &AppHandle, expected_salt: &[u8; PIN_SALT_LEN]) -> Option<u32> {
    let sealed = std::fs::read(settings::pin_failures_path(app)).ok()?;
    let plain = security::dpapi_unprotect(&sealed).ok()?;
    if plain.len() != PIN_SALT_LEN + 4 {
        return None;
    }
    if &plain[..PIN_SALT_LEN] != expected_salt {
        return None;
    }
    let mut count_bytes = [0u8; 4];
    count_bytes.copy_from_slice(&plain[PIN_SALT_LEN..]);
    Some(u32::from_le_bytes(count_bytes))
}

fn write_sealed_pin_failures(
    app: &AppHandle,
    salt: &[u8; PIN_SALT_LEN],
    failures: u32,
) -> Result<(), AppError> {
    let mut payload = [0u8; PIN_SALT_LEN + 4];
    payload[..PIN_SALT_LEN].copy_from_slice(salt);
    payload[PIN_SALT_LEN..].copy_from_slice(&failures.to_le_bytes());
    let sealed = security::dpapi_protect(&payload)
        .map_err(|e| AppError::new("dpapi_failed", e))?;
    std::fs::write(settings::pin_failures_path(app), sealed)
        .map_err(|e| AppError::new("io_error", e.to_string()))
}

fn wipe_pin(app: &AppHandle) {
    let _ = std::fs::remove_file(settings::pin_unlock_path(app));
    let _ = std::fs::remove_file(settings::pin_failures_path(app));
}

fn pin_snapshot(app: &AppHandle) -> PinStatus {
    let Ok(raw) = std::fs::read(settings::pin_unlock_path(app)) else {
        return PinStatus {
            enabled: false,
            attempts_left: PIN_MAX_ATTEMPTS,
        };
    };
    let Some((salt, _)) = parse_pin_blob(&raw) else {
        return PinStatus {
            enabled: false,
            attempts_left: 0,
        };
    };
    let Some(failures) = read_sealed_pin_failures(app, &salt) else {
        return PinStatus {
            enabled: false,
            attempts_left: 0,
        };
    };
    PinStatus {
        enabled: true,
        attempts_left: PIN_MAX_ATTEMPTS.saturating_sub(failures),
    }
}

#[tauri::command]
pub async fn pin_status(app: AppHandle) -> Result<PinStatus, AppError> {
    let state = app.state::<AppState>();
    let _guard = state.pin_lock.lock().await;
    Ok(pin_snapshot(&app))
}

/// Sets (or replaces) the PIN. The master password is re-verified by the local
/// `bw` service before anything is stored.
#[tauri::command]
pub async fn pin_set(app: AppHandle, password: String, pin: String) -> Result<PinStatus, AppError> {
    let state = app.state::<AppState>();
    let _guard = state.pin_lock.lock().await;
    let password = Zeroizing::new(password);
    let pin = Zeroizing::new(pin.trim().to_string());
    valid_pin(&pin)?;
    if password.is_empty() {
        return Err(AppError::new("empty_password", "Enter your master password."));
    }

    bw::ensure_serve(&app).await?;
    if let Err(e) = bw::serve_request(
        &app,
        Method::POST,
        "/unlock",
        Some(json!({ "password": password.as_str() })),
        Duration::from_secs(120),
    )
    .await
    {
        return Err(if e.code == "bw_error" {
            AppError::new("invalid_password", "That master password is incorrect.")
        } else {
            e
        });
    }

    let mut salt = [0u8; PIN_SALT_LEN];
    security::random_bytes(&mut salt).map_err(|e| AppError::new("rng_failed", e))?;
    let entropy = derive_pin_entropy(&salt, &pin);
    let sealed = security::dpapi_protect_with(password.as_bytes(), Some(&entropy))
        .map_err(|e| AppError::new("dpapi_failed", e))?;

    let mut blob = Vec::with_capacity(PIN_MAGIC.len() + PIN_SALT_LEN + sealed.len());
    blob.extend_from_slice(PIN_MAGIC);
    blob.extend_from_slice(&salt);
    blob.extend_from_slice(&sealed);

    let dir = settings::app_dir(&app);
    std::fs::create_dir_all(&dir).map_err(|e| AppError::new("io_error", e.to_string()))?;
    std::fs::write(settings::pin_unlock_path(&app), blob)
        .map_err(|e| AppError::new("io_error", e.to_string()))?;
    write_sealed_pin_failures(&app, &salt, 0)?;

    // Only one quick-unlock method can be active at a time: turn off Windows Hello.
    {
        let _sguard = state.settings_lock.lock().await;
        let mut next = state.settings_snapshot();
        if next.hello_quick_unlock {
            next.hello_quick_unlock = false;
            let _ = settings::save(&app, &next);
            *state.settings.lock().unwrap_or_else(|e| e.into_inner()) = next;
        }
        wipe_hello_credential(&app);
    }

    Ok(pin_snapshot(&app))
}

#[tauri::command]
pub async fn pin_disable(app: AppHandle) -> Result<PinStatus, AppError> {
    let state = app.state::<AppState>();
    let _guard = state.pin_lock.lock().await;
    wipe_pin(&app);
    Ok(pin_snapshot(&app))
}

#[tauri::command]
pub async fn pin_unlock(app: AppHandle, pin: String) -> Result<VaultStatus, AppError> {
    let state = app.state::<AppState>();
    let _guard = state.pin_lock.lock().await;
    let pin = Zeroizing::new(pin.trim().to_string());
    valid_pin(&pin)?;

    let raw = std::fs::read(settings::pin_unlock_path(&app)).map_err(|_| {
        AppError::new("no_pin", "No PIN is set up. Unlock with your master password.")
    })?;
    let Some((salt, sealed)) = parse_pin_blob(&raw) else {
        wipe_pin(&app);
        return Err(AppError::new(
            "credential_invalid",
            "PIN configuration was reset. Unlock with your master password and set a new PIN.",
        ));
    };
    let Some(current_failures) = read_sealed_pin_failures(&app, &salt) else {
        wipe_pin(&app);
        return Err(AppError::new(
            "credential_invalid",
            "PIN state was missing or altered, so PIN unlock was reset. Use your master password.",
        ));
    };
    if current_failures >= PIN_MAX_ATTEMPTS {
        wipe_pin(&app);
        return Err(AppError::new(
            "pin_locked_out",
            "Too many wrong PINs. PIN unlock was turned off – use your master password.",
        ));
    }

    let entropy = derive_pin_entropy(&salt, &pin);
    let plain = match security::dpapi_unprotect_with(sealed, Some(&entropy)) {
        Ok(p) => p,
        Err(_) => {
            let failures = current_failures + 1;
            if failures >= PIN_MAX_ATTEMPTS {
                wipe_pin(&app);
                return Err(AppError::new(
                    "pin_locked_out",
                    "Too many wrong PINs. PIN unlock was turned off – use your master password.",
                ));
            }
            let _ = write_sealed_pin_failures(&app, &salt, failures);
            let left = PIN_MAX_ATTEMPTS - failures;
            return Err(AppError::new(
                "pin_incorrect",
                format!(
                    "Wrong PIN. {left} attempt{} left.",
                    if left == 1 { "" } else { "s" }
                ),
            ));
        }
    };
    let _ = write_sealed_pin_failures(&app, &salt, 0);

    let password = Zeroizing::new(String::from_utf8(plain.to_vec()).map_err(|_| {
        wipe_pin(&app);
        AppError::new("credential_invalid", "The stored PIN credential is invalid.")
    })?);

    bw::ensure_serve(&app).await?;
    match bw::serve_request(
        &app,
        Method::POST,
        "/unlock",
        Some(json!({ "password": password.as_str() })),
        Duration::from_secs(120),
    )
    .await
    {
        Ok(_) => bw::live_status(&app).await,
        Err(e) if e.code == "bw_error" => {
            // The master password changed since the PIN was set.
            wipe_pin(&app);
            Err(AppError::new(
                "credential_stale",
                "Your master password changed, so the PIN was reset. Unlock with your master password.",
            ))
        }
        Err(e) => Err(e),
    }
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

/// Opens an http(s) URL in the user's default browser. Other schemes are rejected.
#[tauri::command]
#[allow(deprecated)]
pub async fn open_uri(app: AppHandle, url: String) -> Result<(), AppError> {
    use tauri_plugin_shell::ShellExt;
    let raw = url.trim();
    if raw.is_empty() {
        return Err(AppError::new("invalid_url", "There is no website URL to open."));
    }
    let candidate = if raw.contains("://") {
        raw.to_string()
    } else {
        format!("https://{raw}")
    };
    let parsed = url::Url::parse(&candidate)
        .map_err(|_| AppError::new("invalid_url", "That website address is not a valid URL."))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(AppError::new(
            "invalid_url",
            "Only http:// and https:// links can be opened.",
        ));
    }
    app.shell()
        .open(parsed.to_string(), None::<tauri_plugin_shell::open::Program>)
        .map_err(|e| AppError::new("open_failed", format!("Could not open the link: {e}")))?;
    Ok(())
}
