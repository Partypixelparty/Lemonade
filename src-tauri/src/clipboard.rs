//! Clipboard scrubber.
//!
//! Secrets are only ever written to the clipboard from Rust. A Tokio timer
//! later reads the clipboard back, hashes it and – if the content is still the
//! secret we placed there – wipes it. The React layer only receives countdown
//! events so it can show the "clears in Ns" pill.

use std::sync::atomic::Ordering;
use std::time::Duration;

use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_clipboard_manager::ClipboardExt;
use zeroize::Zeroize;

use crate::error::AppError;
use crate::state::{now_ms, AppState, ClipArm};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardArmed {
    pub label: String,
    pub expires_at: u64,
    pub ttl_seconds: u64,
}

fn digest(text: &str) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(text.as_bytes());
    hasher.finalize().into()
}

fn lock<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Writes `text` to the OS clipboard and arms the scrub timer.
/// Returns `None` when the timer is disabled (`ttl_secs == 0`).
pub fn copy_secret(
    app: &AppHandle,
    text: &str,
    label: &str,
    ttl_secs: u64,
) -> Result<Option<ClipboardArmed>, AppError> {
    let state = app.state::<AppState>();

    app.clipboard()
        .write_text(text.to_string())
        .map_err(|e| AppError::new("clipboard_error", format!("Could not access the clipboard: {e}")))?;

    let generation = state.clip_gen.fetch_add(1, Ordering::SeqCst) + 1;

    if ttl_secs == 0 {
        // Auto-clear disabled: make sure a previously armed timer can no longer fire.
        *lock(&state.clipboard) = None;
        return Ok(None);
    }

    let expires_at = now_ms() + ttl_secs * 1000;
    *lock(&state.clipboard) = Some(ClipArm {
        digest: digest(text),
        label: label.to_string(),
        generation,
    });

    let payload = ClipboardArmed {
        label: label.to_string(),
        expires_at,
        ttl_seconds: ttl_secs,
    };
    let _ = app.emit("clipboard:armed", &payload);

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(ttl_secs)).await;
        let state = handle.state::<AppState>();
        let arm = {
            let mut guard = lock(&state.clipboard);
            match guard.as_ref() {
                Some(a) if a.generation == generation => guard.take(),
                _ => None,
            }
        };
        if let Some(arm) = arm {
            scrub(&handle, arm, "timeout");
        }
    });

    Ok(Some(payload))
}

/// Immediately clears the clipboard if it still holds our secret and cancels
/// any pending timer.
pub fn disarm(app: &AppHandle, reason: &'static str) {
    let state = app.state::<AppState>();
    state.clip_gen.fetch_add(1, Ordering::SeqCst);
    let arm = lock(&state.clipboard).take();
    if let Some(arm) = arm {
        scrub(app, arm, reason);
    }
}

fn scrub(app: &AppHandle, arm: ClipArm, reason: &'static str) {
    let mut cleared = false;
    match app.clipboard().read_text() {
        Ok(mut current) => {
            if digest(&current) == arm.digest {
                // Overwrite with an empty string rather than leaving an error or stale content.
                cleared = app.clipboard().write_text(String::new()).is_ok();
            }
            current.zeroize();
        }
        Err(_) => {
            // Clipboard holds non-text data or is locked by another process: leave it alone.
        }
    }
    let _ = app.emit(
        "clipboard:cleared",
        serde_json::json!({ "label": arm.label, "cleared": cleared, "reason": reason }),
    );
}
