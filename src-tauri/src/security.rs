//! Windows platform security helpers:
//!  * `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` – anti screen-capture
//!  * `UserConsentVerifier` (WinRT) – native Windows Hello prompt
//!  * `CryptProtectData` / `CryptUnprotectData` (DPAPI) – seals the optional
//!    quick-unlock credential to the current Windows user
//!  * `WTSRegisterSessionNotification` + a window subclass – detects session
//!    lock and suspend so the vault can lock itself automatically

use std::ffi::c_void;
use std::sync::OnceLock;

use tauri::AppHandle;
use zeroize::{Zeroize, Zeroizing};
use windows::core::{HSTRING, PCWSTR};
use windows::Security::Credentials::UI::{
    UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability,
};
use windows::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, HLOCAL, HWND, LPARAM, LRESULT, LocalFree, WPARAM};
use windows::Win32::NetworkManagement::IpHelper::{
    GetExtendedTcpTable, MIB_TCPROW_OWNER_PID, MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
};
use windows::Win32::Networking::WinSock::AF_INET;
use windows::Win32::Security::Cryptography::{
    BCryptGenRandom, BCRYPT_USE_SYSTEM_PREFERRED_RNG, CryptProtectData, CryptUnprotectData,
    CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};
use windows::Win32::System::RemoteDesktop::{
    WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
};
use windows::Win32::UI::Shell::{DefSubclassProc, SetWindowSubclass};
use windows::Win32::UI::WindowsAndMessaging::{
    SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_MONITOR, WDA_NONE,
};

const WM_WTSSESSION_CHANGE: u32 = 0x02B1;
const WM_POWERBROADCAST: u32 = 0x0218;
const WTS_SESSION_LOCK: u32 = 0x7;
const PBT_APMSUSPEND: u32 = 0x0004;
const SUBCLASS_ID: usize = 0x5655_4931; // "VUI1"

static APP: OnceLock<AppHandle> = OnceLock::new();

// ---------------------------------------------------------------------------
// Anti-screenshot protection
// ---------------------------------------------------------------------------

/// Applies (or removes) capture protection on the main window.
/// `WDA_EXCLUDEFROMCAPTURE` makes the window invisible to screen recorders,
/// snipping tools and most remote capture paths (Windows 10 2004+). On older
/// builds we fall back to `WDA_MONITOR` which shows a black box instead.
pub fn set_capture_protection(hwnd_raw: *mut c_void, enabled: bool) -> Result<(), String> {
    let hwnd = HWND(hwnd_raw);
    unsafe {
        if !enabled {
            SetWindowDisplayAffinity(hwnd, WDA_NONE).map_err(|e| e.message())?;
            return Ok(());
        }
        if SetWindowDisplayAffinity(hwnd, WDA_EXCLUDEFROMCAPTURE).is_ok() {
            return Ok(());
        }
        SetWindowDisplayAffinity(hwnd, WDA_MONITOR).map_err(|e| e.message())
    }
}

// ---------------------------------------------------------------------------
// Session lock / suspend notifications
// ---------------------------------------------------------------------------

pub fn register_app(app: &AppHandle) {
    let _ = APP.set(app.clone());
}

/// Subclasses the main window so it receives `WM_WTSSESSION_CHANGE` (Windows
/// lock/unlock) and `WM_POWERBROADCAST` (sleep / suspend).
pub fn install_session_hooks(hwnd_raw: *mut c_void) -> Result<(), String> {
    let hwnd = HWND(hwnd_raw);
    unsafe {
        let ok = SetWindowSubclass(hwnd, Some(subclass_proc), SUBCLASS_ID, 0);
        if !ok.as_bool() {
            return Err("SetWindowSubclass failed".to_string());
        }
        WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION).map_err(|e| e.message())?;
    }
    Ok(())
}

unsafe extern "system" fn subclass_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _uid: usize,
    _refdata: usize,
) -> LRESULT {
    let code = wparam.0 as usize as u32;
    if msg == WM_WTSSESSION_CHANGE && code == WTS_SESSION_LOCK {
        notify_system_event("session-lock");
    } else if msg == WM_POWERBROADCAST && code == PBT_APMSUSPEND {
        notify_system_event("suspend");
    }
    DefSubclassProc(hwnd, msg, wparam, lparam)
}

fn notify_system_event(reason: &'static str) {
    if let Some(app) = APP.get() {
        crate::bw::trigger_system_lock(app, reason);
    }
}

// ---------------------------------------------------------------------------
// Windows Hello (UserConsentVerifier)
// ---------------------------------------------------------------------------

fn ensure_com() {
    // WinRT activation needs an initialized apartment on the calling thread.
    // MTA is fine for a worker thread and is a no-op if already initialized.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

/// Returns `(available, reason_if_not)`.
pub fn hello_availability() -> (bool, Option<String>) {
    ensure_com();
    let result = (|| -> windows::core::Result<UserConsentVerifierAvailability> {
        let op = UserConsentVerifier::CheckAvailabilityAsync()?;
        op.get()
    })();

    match result {
        Ok(v) if v == UserConsentVerifierAvailability::Available => (true, None),
        Ok(v) => {
            let reason = if v == UserConsentVerifierAvailability::DeviceNotPresent {
                "Windows Hello is not set up on this device."
            } else if v == UserConsentVerifierAvailability::NotConfiguredForUser {
                "Set up a Windows Hello PIN, fingerprint or face in Windows Settings first."
            } else if v == UserConsentVerifierAvailability::DisabledByPolicy {
                "Windows Hello is disabled by policy on this device."
            } else if v == UserConsentVerifierAvailability::DeviceBusy {
                "Windows Hello is busy right now. Try again in a moment."
            } else {
                "Windows Hello is not available."
            };
            (false, Some(reason.to_string()))
        }
        Err(e) => (
            false,
            Some(format!("Windows Hello is not available: {}", e.message())),
        ),
    }
}

/// Shows the native Windows Hello prompt. Blocks the calling (worker) thread
/// until the user verifies, cancels, or the prompt times out.
/// Returns `Ok(true)` only when the user was positively verified.
pub fn hello_verify(reason: &str) -> Result<bool, String> {
    ensure_com();
    let message = HSTRING::from(reason);
    let op = UserConsentVerifier::RequestVerificationAsync(&message).map_err(|e| e.message())?;
    let result = op.get().map_err(|e| e.message())?;
    Ok(result == UserConsentVerificationResult::Verified)
}

// ---------------------------------------------------------------------------
// DPAPI (current-user sealed blob)
// ---------------------------------------------------------------------------

/// Encrypts `plain` with the current Windows user's DPAPI key.
pub fn dpapi_protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    dpapi_protect_with(plain, None)
}

/// Like [`dpapi_protect`], but mixes `entropy` (e.g. a PIN) into the key: the
/// blob can only be unsealed again with exactly the same entropy.
pub fn dpapi_protect_with(plain: &[u8], entropy: Option<&[u8]>) -> Result<Vec<u8>, String> {
    unsafe {
        let input = CRYPT_INTEGER_BLOB {
            cbData: plain.len() as u32,
            pbData: plain.as_ptr() as *mut u8,
        };
        let entropy_blob = entropy.map(|e| CRYPT_INTEGER_BLOB {
            cbData: e.len() as u32,
            pbData: e.as_ptr() as *mut u8,
        });
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(
            &input,
            PCWSTR::null(),
            entropy_blob.as_ref().map(|b| b as *const CRYPT_INTEGER_BLOB),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
        .map_err(|e| e.message())?;

        let mut sealed = Vec::with_capacity(output.cbData as usize);
        if !output.pbData.is_null() {
            sealed.extend_from_slice(std::slice::from_raw_parts(output.pbData, output.cbData as usize));
            let _ = LocalFree(Some(HLOCAL(output.pbData as *mut c_void)));
        }
        Ok(sealed)
    }
}

/// Decrypts a blob produced by [`dpapi_protect`]. The returned buffer is
/// zeroized automatically when dropped.
pub fn dpapi_unprotect(blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
    dpapi_unprotect_with(blob, None)
}

/// Decrypts a blob produced by [`dpapi_protect_with`]. Fails if `entropy` differs.
pub fn dpapi_unprotect_with(blob: &[u8], entropy: Option<&[u8]>) -> Result<Zeroizing<Vec<u8>>, String> {
    unsafe {
        let mut input = CRYPT_INTEGER_BLOB {
            cbData: blob.len() as u32,
            pbData: blob.as_ptr() as *mut u8,
        };
        let entropy_blob = entropy.map(|e| CRYPT_INTEGER_BLOB {
            cbData: e.len() as u32,
            pbData: e.as_ptr() as *mut u8,
        });
        let mut output = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(
            &mut input,
            None,
            entropy_blob.as_ref().map(|b| b as *const CRYPT_INTEGER_BLOB),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
        .map_err(|e| e.message())?;

        let mut plain: Zeroizing<Vec<u8>> = Zeroizing::new(Vec::with_capacity(output.cbData as usize));
        if !output.pbData.is_null() {
            plain.extend_from_slice(std::slice::from_raw_parts(output.pbData, output.cbData as usize));
            // Wipe the unprotected copy owned by the OS allocator before freeing it.
            std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize).zeroize();
            let _ = LocalFree(Some(HLOCAL(output.pbData as *mut c_void)));
        }
        Ok(plain)
    }
}

/// Fills `buf` using the Windows CSPRNG (`BCryptGenRandom`).
pub fn random_bytes(buf: &mut [u8]) -> Result<(), String> {
    unsafe {
        BCryptGenRandom(None, buf, BCRYPT_USE_SYSTEM_PREFERRED_RNG)
            .ok()
            .map_err(|e| e.message())
    }
}

/// Returns the PID owning a listening IPv4 socket on `127.0.0.1:<port>` (or
/// `0.0.0.0:<port>`), if any. Used to defeat TOCTOU port-hijack races before
/// sending secrets to `bw serve`.
pub fn loopback_listener_pid(port: u16) -> Option<u32> {
    let loopback_addr = u32::from_ne_bytes([127, 0, 0, 1]);
    let port_be = port.to_be() as u32;
    let mut size: u32 = 0;

    unsafe {
        let rc = GetExtendedTcpTable(
            None,
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        );
        if rc != ERROR_INSUFFICIENT_BUFFER.0 || size == 0 {
            return None;
        }
        let mut buf = vec![0u8; size as usize];
        let rc = GetExtendedTcpTable(
            Some(buf.as_mut_ptr() as *mut c_void),
            &mut size,
            false,
            AF_INET.0 as u32,
            TCP_TABLE_OWNER_PID_LISTENER,
            0,
        );
        if rc != 0 || (size as usize) < std::mem::size_of::<u32>() {
            return None;
        }

        let header = std::ptr::read_unaligned(buf.as_ptr() as *const u32);
        let rows_ptr = buf.as_ptr().add(std::mem::offset_of!(MIB_TCPTABLE_OWNER_PID, table))
            as *const MIB_TCPROW_OWNER_PID;
        let max_rows = (buf.len().saturating_sub(std::mem::offset_of!(MIB_TCPTABLE_OWNER_PID, table)))
            / std::mem::size_of::<MIB_TCPROW_OWNER_PID>();
        let count = (header as usize).min(max_rows);

        for i in 0..count {
            let row = std::ptr::read_unaligned(rows_ptr.add(i));
            if (row.dwLocalPort & 0xFFFF) == port_be && row.dwLocalAddr == loopback_addr {
                return Some(row.dwOwningPid);
            }
        }
    }
    None
}
