//! Bitwarden CLI (`bw`) integration.
//!
//! Realities this module is built around:
//!  * `bw serve` refuses to start when the isolated profile is not logged in
//!    ("You are not logged in."), because it calls `exitIfNotAuthed()`. It
//!    *does* start while the vault is locked, and exposes `/unlock`, `/lock`,
//!    `/status`, `/sync`, `/list/object/*`, `/object/*`, `/generate`.
//!  * `bw serve` binds a plain HTTP port with no authentication, so we bind a
//!    random free loopback port, keep it in Rust-only state and spawn the
//!    sidecar on `127.0.0.1:<ephemeral>`.
//!  * Every response is `{ "success": bool, "message"?: string, "data"?: any }`.
//!    List endpoints wrap the array again in `data.data`.
//!  * `bw login` is the only way to authenticate; passwords are passed via the
//!    `--passwordenv` environment variable, never as command-line arguments.

use std::net::TcpListener;
use std::sync::atomic::Ordering;
use std::time::Duration;

use reqwest::Method;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_shell::process::CommandEvent;
use tauri_plugin_shell::ShellExt;
use zeroize::Zeroize;

use crate::error::AppError;
use crate::models::VaultStatus;
use crate::settings::bw_data_dir;
use crate::state::{now_ms, AppState};

pub const BW_APPDATA_ENV: &str = "BITWARDENCLI_APPDATA_DIR";
const HOST: &str = "127.0.0.1";

// ---------------------------------------------------------------------------
// CLI invocation
// ---------------------------------------------------------------------------

/// Result of a one-shot `bw` CLI invocation. The captured output is wiped from
/// memory when the value is dropped (it can contain session keys).
pub struct CliOutput {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

impl Drop for CliOutput {
    fn drop(&mut self) {
        self.stdout.zeroize();
        self.stderr.zeroize();
    }
}

/// Removes ANSI colour escapes from CLI output.
pub fn strip_ansi(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                // Consume until the final byte of the CSI sequence.
                for n in chars.by_ref() {
                    if ('@'..='~').contains(&n) {
                        break;
                    }
                }
            }
            continue;
        }
        out.push(c);
    }
    out
}

/// Human readable error text from a failed CLI call.
pub fn error_text(out: &CliOutput) -> String {
    let stderr = strip_ansi(&out.stderr);
    let stdout = strip_ansi(&out.stdout);
    let pick = if !stderr.trim().is_empty() { stderr } else { stdout };
    let mut lines: Vec<&str> = pick
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        // The bundled CLI prints a one-time notice while creating its data dir.
        .filter(|l| !l.starts_with("Could not find dir") && !l.starts_with("Could not find data file"))
        .collect();
    // Prefer the most specific (last) line – bw prints errors last.
    let msg = lines.pop().unwrap_or("The Bitwarden CLI reported an error.").to_string();
    msg
}

/// Runs the bundled `bw` sidecar with a hard timeout.
///
/// Secrets are only ever passed through environment variables (e.g.
/// `BW_MASTER_PASSWORD` consumed by `--passwordenv`), never in `args`.
pub async fn run_bw(
    app: &AppHandle,
    args: &[String],
    envs: &[(&str, &str)],
    timeout: Duration,
) -> Result<CliOutput, AppError> {
    let bw_dir = bw_data_dir(app);
    let _ = std::fs::create_dir_all(&bw_dir);

    let sidecar = app
        .shell()
        .sidecar("bw")
        .map_err(|e| AppError::new("sidecar_missing", format!("The bundled Bitwarden CLI could not be located: {e}")))?;

    let mut cmd = sidecar
        .env(BW_APPDATA_ENV, bw_dir.to_string_lossy().to_string())
        .env("BW_NOINTERACTION", "true")
        .env("NO_COLOR", "1");
    for (key, value) in envs {
        cmd = cmd.env(*key, *value);
    }
    cmd = cmd.args(args.iter().map(|a| a.as_str()));

    let output = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| AppError::new("cli_timeout", "The Bitwarden CLI did not respond in time."))?
        .map_err(|e| AppError::new("cli_failed", format!("Could not run the Bitwarden CLI: {e}")))?;

    let success = output.status.success();
    Ok(CliOutput {
        success,
        stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
    })
}

/// `bw status --raw` – works in every state (also when `bw serve` is not running).
pub async fn cli_status(app: &AppHandle) -> Result<VaultStatus, AppError> {
    let out = run_bw(
        app,
        &["status".to_string(), "--raw".to_string()],
        &[],
        Duration::from_secs(45),
    )
    .await?;
    if !out.success {
        return Err(AppError::new("bw_error", error_text(&out)));
    }
    let trimmed = strip_ansi(&out.stdout).trim().to_string();
    serde_json::from_str::<VaultStatus>(&trimmed)
        .map_err(|e| AppError::new("bw_parse_error", format!("Unexpected status output from the Bitwarden CLI: {e}")))
}

fn parse_status_data(data: Option<Value>) -> Option<VaultStatus> {
    let mut data = data?;
    // `bw serve` wraps the status as `{ object: "template", template: { ... } }`.
    if let Some(inner) = data.get_mut("template").map(Value::take) {
        data = inner;
    }
    let status = serde_json::from_value::<VaultStatus>(data).ok()?;
    // All fields default, so an unexpected shape would parse
    // with an empty status – only trust a real value.
    if matches!(status.status.as_str(), "unlocked" | "locked" | "unauthenticated") {
        Some(status)
    } else {
        None
    }
}

/// Best-effort live status: prefers the running `bw serve`, falls back to the CLI.
pub async fn live_status(app: &AppHandle) -> Result<VaultStatus, AppError> {
    let state = app.state::<AppState>();
    let port = state.port();
    let pid = state.serve_pid();
    if port != 0 && pid != 0 && crate::security::loopback_listener_pid(port) == Some(pid) {
        if let Ok(env) = send_once(app, port, Method::GET, "/status", None, Duration::from_secs(6)).await {
            if env.success {
                if let Some(status) = parse_status_data(env.data) {
                    return Ok(status);
                }
            }
        }
    }
    cli_status(app).await
}

pub async fn fetch_bw_version(app: &AppHandle) -> Option<String> {
    let out = run_bw(app, &["--version".to_string()], &[], Duration::from_secs(30))
        .await
        .ok()?;
    if !out.success {
        return None;
    }
    let v = strip_ansi(&out.stdout).trim().to_string();
    if v.is_empty() {
        None
    } else {
        Some(v)
    }
}

// ---------------------------------------------------------------------------
// Loopback `bw serve` supervision
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
struct RawEnvelope {
    #[serde(default)]
    success: bool,
    #[serde(default)]
    message: Option<String>,
    #[serde(default)]
    data: Option<Value>,
}

fn lock<T>(m: &std::sync::Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

async fn health(app: &AppHandle, port: u16, expected_pid: u32) -> bool {
    if expected_pid == 0 {
        return false;
    }
    if crate::security::loopback_listener_pid(port) != Some(expected_pid) {
        return false;
    }
    let state = app.state::<AppState>();
    let Ok(resp) = state
        .http
        .get(format!("http://{HOST}:{port}/status"))
        .timeout(Duration::from_millis(1500))
        .send()
        .await
    else {
        return false;
    };
    if !resp.status().is_success() {
        return false;
    }
    match resp.json::<RawEnvelope>().await {
        Ok(env) => env.success && parse_status_data(env.data).is_some(),
        Err(_) => false,
    }
}

fn pick_free_port() -> Result<u16, AppError> {
    let listener = TcpListener::bind((HOST, 0))
        .map_err(|e| AppError::new("port_unavailable", format!("Could not reserve a loopback port: {e}")))?;
    let port = listener
        .local_addr()
        .map_err(|e| AppError::new("port_unavailable", e.to_string()))?
        .port();
    drop(listener);
    Ok(port)
}

/// Stops the sidecar (if any) and forgets its port.
pub fn invalidate_serve(app: &AppHandle) {
    let state = app.state::<AppState>();
    state.set_port(0);
    state.set_serve_pid(0);
    let previous = { lock(&state.serve).take() };
    if let Some(child) = previous {
        let _ = child.kill();
    }
}

/// Ensures a `bw serve` sidecar is running on an ephemeral loopback port and
/// returns that port. The vault must be logged in for `bw serve` to start.
pub async fn ensure_serve(app: &AppHandle) -> Result<u16, AppError> {
    let state = app.state::<AppState>();

    let existing = state.port();
    let existing_pid = state.serve_pid();
    if existing != 0 && health(app, existing, existing_pid).await {
        return Ok(existing);
    }

    let _guard = state.lifecycle.lock().await;

    // Another task may have spawned the sidecar while we waited for the lock.
    let existing = state.port();
    let existing_pid = state.serve_pid();
    if existing != 0 && health(app, existing, existing_pid).await {
        return Ok(existing);
    }
    invalidate_serve(app);

    let status = cli_status(app).await?;
    if status.is_unauthenticated() {
        return Err(AppError::new(
            "unauthenticated",
            "You are not logged in. Sign in to Bitwarden first.",
        ));
    }

    let bw_dir = bw_data_dir(app).to_string_lossy().to_string();
    let mut last_problem = String::from("no attempt made");

    for _attempt in 0..3 {
        let port = pick_free_port()?;
        let port_s = port.to_string();

        let spawned = app
            .shell()
            .sidecar("bw")
            .map_err(|e| AppError::new("sidecar_missing", format!("The bundled Bitwarden CLI could not be located: {e}")))?
            .env(BW_APPDATA_ENV, bw_dir.clone())
            .env("BW_NOINTERACTION", "true")
            .env("NO_COLOR", "1")
            .args(["serve", "--hostname", HOST, "--port", &port_s])
            .spawn()
            .map_err(|e| AppError::new("bw_spawn_failed", format!("Could not start the local Bitwarden service: {e}")))?;

        let (mut rx, child) = spawned;
        let child_pid = child.pid();
        let terminated = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let term_flag = terminated.clone();

        // Drain the child's stdout/stderr events so its pipes can never fill up.
        tauri::async_runtime::spawn(async move {
            while let Some(_event) = rx.recv().await {
                if matches!(_event, CommandEvent::Terminated(_)) {
                    term_flag.store(true, Ordering::SeqCst);
                    break;
                }
            }
        });

        let mut ready = false;
        for _ in 0..120 {
            tokio::time::sleep(Duration::from_millis(150)).await;
            if terminated.load(Ordering::SeqCst) {
                last_problem = "the service exited before listening".to_string();
                break;
            }
            if let Some(owner) = crate::security::loopback_listener_pid(port) {
                if owner != child_pid {
                    last_problem = "another process claimed the reserved loopback port".to_string();
                    break;
                }
            }
            if health(app, port, child_pid).await {
                ready = true;
                break;
            }
        }

        if ready {
            *lock(&state.serve) = Some(child);
            state.set_serve_pid(child_pid);
            state.set_port(port);
            return Ok(port);
        }

        if last_problem == "no attempt made" {
            last_problem = "the service did not answer on its loopback port".to_string();
        }
        let _ = child.kill();
    }

    Err(AppError::new(
        "bw_serve_failed",
        format!("The local Bitwarden service failed to start ({last_problem})."),
    ))
}

async fn send_once(
    app: &AppHandle,
    port: u16,
    method: Method,
    path: &str,
    body: Option<Value>,
    timeout: Duration,
) -> Result<RawEnvelope, String> {
    let state = app.state::<AppState>();
    let url = format!("http://{HOST}:{port}{path}");
    let mut req = state.http.request(method, &url).timeout(timeout);
    if let Some(b) = body {
        req = req.json(&b);
    }
    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    serde_json::from_str::<RawEnvelope>(&text)
        .map_err(|e| format!("unexpected response (HTTP {status}): {e}"))
}

/// Maps a `bw` error message to a structured error code.
pub fn map_bw_message(message: Option<String>) -> AppError {
    let msg = message.unwrap_or_else(|| "The Bitwarden CLI returned an error.".to_string());
    let lower = msg.to_lowercase();
    if lower.contains("vault is locked") {
        AppError::new("locked", msg)
    } else if lower.contains("not logged in") {
        AppError::new("unauthenticated", msg)
    } else {
        AppError::new("bw_error", msg)
    }
}

/// Performs an authenticated call against the local `bw serve` instance.
/// If the connection fails (sidecar crashed) it is transparently restarted and
/// the request retried once.
pub async fn serve_request(
    app: &AppHandle,
    method: Method,
    path: &str,
    body: Option<Value>,
    timeout: Duration,
) -> Result<Value, AppError> {
    let mut last_err = String::new();
    for attempt in 0..2 {
        let port = ensure_serve(app).await?;
        let pid = app.state::<AppState>().serve_pid();
        if pid == 0 || crate::security::loopback_listener_pid(port) != Some(pid) {
            last_err = "sidecar port ownership verification failed".to_string();
            invalidate_serve(app);
            continue;
        }
        match send_once(app, port, method.clone(), path, body.clone(), timeout).await {
            Ok(env) => {
                if env.success {
                    return Ok(env.data.unwrap_or(Value::Null));
                }
                return Err(map_bw_message(env.message));
            }
            Err(e) => {
                last_err = e;
                if attempt == 0 {
                    invalidate_serve(app);
                }
            }
        }
    }
    Err(AppError::new(
        "bw_unreachable",
        format!("Could not reach the local Bitwarden service: {last_err}"),
    ))
}

/// Sends `POST /lock` to the running sidecar (if any). Errors are ignored.
pub async fn post_lock(app: &AppHandle) {
    let state = app.state::<AppState>();
    let port = state.port();
    let pid = state.serve_pid();
    if port != 0 && pid != 0 && crate::security::loopback_listener_pid(port) == Some(pid) {
        let _ = send_once(app, port, Method::POST, "/lock", None, Duration::from_secs(4)).await;
    }
}

/// Locks the vault: `POST /lock`, scrubs any armed clipboard secret, notifies
/// the WebView so it can purge its caches, and returns the fresh status.
pub async fn lock_now(app: &AppHandle, reason: &str) -> Result<VaultStatus, AppError> {
    post_lock(app).await;
    crate::clipboard::disarm(app, "lock");
    let _ = app.emit("vault:locked", json!({ "reason": reason }));
    live_status(app).await
}

/// Called from Win32 window messages (minimize) and the session/power subclass
/// (Windows lock, suspend). Respects the user's settings and debounces bursts.
pub fn trigger_system_lock(app: &AppHandle, reason: &'static str) {
    let state = app.state::<AppState>();
    if state.shutting_down.load(Ordering::SeqCst) {
        return;
    }
    let settings = state.settings_snapshot();
    let allowed = match reason {
        "minimize" => settings.lock_on_minimize,
        "session-lock" | "suspend" => settings.lock_on_suspend,
        _ => true,
    };
    if !allowed {
        return;
    }
    let now = now_ms();
    let last = state.last_lock_ms.load(Ordering::SeqCst);
    if now.saturating_sub(last) < 1200 {
        return;
    }
    state.last_lock_ms.store(now, Ordering::SeqCst);

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        let _ = lock_now(&handle, reason).await;
    });
}

/// Graceful shutdown: lock the vault, wipe the clipboard, kill the sidecar.
/// Invoked on `RunEvent::ExitRequested` and `RunEvent::Exit`.
pub fn shutdown(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.shutting_down.swap(true, Ordering::SeqCst) {
        return;
    }
    let port = state.port();
    let pid = state.serve_pid();
    if port != 0 && pid != 0 && crate::security::loopback_listener_pid(port) == Some(pid) {
        let _ = tauri::async_runtime::block_on(async {
            let client = reqwest::Client::builder()
                .no_proxy()
                .timeout(Duration::from_millis(1200))
                .build();
            if let Ok(client) = client {
                let _ = client.post(format!("http://{HOST}:{port}/lock")).send().await;
            }
        });
    }
    crate::clipboard::disarm(app, "shutdown");
    invalidate_serve(app);
}

/// Validates and normalises a self-hosted server URL supplied during onboarding.
pub fn normalize_server_url(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim().trim_end_matches('/').to_string();
    let parsed = url::Url::parse(&trimmed).map_err(|_| {
        AppError::new(
            "invalid_server",
            "Enter a valid server URL such as https://vault.example.com",
        )
    })?;
    if !matches!(parsed.scheme(), "https" | "http") || parsed.host_str().is_none() {
        return Err(AppError::new(
            "invalid_server",
            "The server URL must start with https:// (http:// is only accepted for localhost or 127.0.0.1).",
        ));
    }
    if parsed.scheme() == "http" {
        let host = parsed.host_str().unwrap_or("");
        if !matches!(host, "localhost" | "127.0.0.1" | "::1") {
            return Err(AppError::new(
                "invalid_server",
                "Use https:// for remote servers. Plain http:// is only accepted for localhost or 127.0.0.1.",
            ));
        }
    }
    Ok(trimmed)
}
