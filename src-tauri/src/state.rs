//! Shared application state. Everything secret-free lives here; the long-lived
//! `bw serve` child process handle and the ephemeral loopback port are kept in
//! Rust-only state so the WebView can never learn or talk to the port itself.

use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU32, AtomicU64, Ordering};
use std::sync::Mutex as StdMutex;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri_plugin_shell::process::CommandChild;

use crate::settings::Settings;

/// A secret currently sitting on the clipboard, waiting to be scrubbed.
pub struct ClipArm {
    /// SHA-256 of the copied text. Only the digest is retained – never the secret.
    pub digest: [u8; 32],
    pub label: String,
    pub generation: u64,
}

pub struct AppState {
    /// Loopback port of the running `bw serve` sidecar (0 = not running).
    pub port: AtomicU16,
    /// PID of the spawned `bw serve` child process (0 = not running).
    pub serve_pid: AtomicU32,
    /// Handle to the sidecar child process. Never held across an `.await`.
    pub serve: StdMutex<Option<CommandChild>>,
    /// Serialises spawning / tearing down the sidecar.
    pub lifecycle: tokio::sync::Mutex<()>,
    /// Serialises settings reads/writes to prevent lost-update races.
    pub settings_lock: tokio::sync::Mutex<()>,
    /// Serialises PIN verification, setup and wipe operations.
    pub pin_lock: tokio::sync::Mutex<()>,
    /// Localhost HTTP client (`no_proxy` so loopback traffic never hits a system proxy).
    pub http: reqwest::Client,
    pub clipboard: StdMutex<Option<ClipArm>>,
    pub clip_gen: AtomicU64,
    pub settings: StdMutex<Settings>,
    pub hello_available: AtomicBool,
    pub hello_reason: StdMutex<Option<String>>,
    pub last_lock_ms: AtomicU64,
    pub bw_version: StdMutex<Option<String>>,
    pub shutting_down: AtomicBool,
}

impl AppState {
    pub fn new(settings: Settings, hello_available: bool, hello_reason: Option<String>) -> Self {
        let http = reqwest::Client::builder()
            .no_proxy()
            .connect_timeout(std::time::Duration::from_secs(2))
            .timeout(std::time::Duration::from_secs(90))
            .build()
            .expect("failed to build loopback HTTP client");
        Self {
            port: AtomicU16::new(0),
            serve_pid: AtomicU32::new(0),
            serve: StdMutex::new(None),
            lifecycle: tokio::sync::Mutex::new(()),
            settings_lock: tokio::sync::Mutex::new(()),
            pin_lock: tokio::sync::Mutex::new(()),
            http,
            clipboard: StdMutex::new(None),
            clip_gen: AtomicU64::new(0),
            settings: StdMutex::new(settings),
            hello_available: AtomicBool::new(hello_available),
            hello_reason: StdMutex::new(hello_reason),
            last_lock_ms: AtomicU64::new(0),
            bw_version: StdMutex::new(None),
            shutting_down: AtomicBool::new(false),
        }
    }

    pub fn port(&self) -> u16 {
        self.port.load(Ordering::SeqCst)
    }

    pub fn set_port(&self, port: u16) {
        self.port.store(port, Ordering::SeqCst);
    }

    pub fn serve_pid(&self) -> u32 {
        self.serve_pid.load(Ordering::SeqCst)
    }

    pub fn set_serve_pid(&self, pid: u32) {
        self.serve_pid.store(pid, Ordering::SeqCst);
    }

    pub fn settings_snapshot(&self) -> Settings {
        self.settings
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
