<div align="center">

<img src="src-tauri/icons/128x128.png" alt="Lemonade logo" width="88" height="88" />

# Lemonade

**A fast, native Windows desktop client for Bitwarden & Vaultwarden.**

*When life gives you lemons (or Bitwarden), make Lemonade.* 🍋

Built with **Tauri v2**, **Rust**, and **React 19** — wrapping the official **Bitwarden CLI (`bw`)** in a dark-first, frameless Windows UI with native security hardening.

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-F5D547?style=flat-square)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/Platform-Windows%2010%2F11%20(x64)-181C24?style=flat-square)](#installation)
[![Tauri v2](https://img.shields.io/badge/Built%20with-Tauri%20v2-24C8DB?style=flat-square)](https://v2.tauri.app/)
[![Bitwarden CLI](https://img.shields.io/badge/Engine-Bitwarden%20CLI%202026.11.2-175DDC?style=flat-square)](https://github.com/bitwarden/clients)

</div>

---

## Why Lemonade?

Lemonade does **not** re-implement cryptography, vault syncing, or TOTP algorithms. Instead, all encryption, key derivation, and server communication are handled by the official, unmodified **Bitwarden CLI (`bw`)**, while Lemonade provides a responsive, 60 fps native Windows experience with tight OS-level security controls.

### Key Features

- **Single Active Unlock Method** — Choose between **Master Password**, a **6-Digit PIN** (with individual visible digit boxes), or **Windows Hello** (fingerprint, face, or Windows PIN). Only one unlock method is active at a time.
- **3-Pane Vault Workspace** — Customizable sidebar (collapsible icon rail, Favorites, Types, Folders, inline Password/Passphrase Generator), virtualized item list (`@tanstack/react-virtual`), and a detailed inspector.
- **Full Lossless CRUD** — Create, edit, favorite, and delete Logins (multiple URIs with match rules, passwords, TOTP secrets), Cards, Identities, Secure Notes, and Custom Fields without dropping server metadata (`reprompt`, `collectionIds`, `attachments`, `passwordHistory`, linked fields).
- **Live TOTP Authenticator Ring** — 30-second countdown ring powered by `GET /object/totp/:id` from the local `bw` service.
- **Instant Fuzzy Search (`Ctrl+K`)** — Searches item names, usernames, URIs, and folder names only; passwords, TOTP seeds, and notes are never indexed.
- **Digest-Verified Clipboard Scrubber** — All clipboard writes happen in Rust. An armed Tokio timer re-reads the clipboard, verifies the SHA-256 digest matches the copied secret, and wipes it automatically (15s / 30s / 60s / Off) with a live countdown toast.
- **Automatic Locking** — Locks on inactivity (1 / 5 / 15 min), window minimize, Windows session lock (`Win+L`), system suspend, `Ctrl+L`, or app exit. Locking purges the React Query cache and all UI state.
- **Screen-Capture Protection** — Uses Win32 `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` by default so screen recorders, screen shares, and snipping tools see a blank window.
- **Privacy-First Favicons** — Off by default so item hostnames are never leaked to icon servers unless you explicitly opt in under **Settings → Security & privacy**.

---

## Architecture

```
┌──────────────────────────── Lemonade.exe (Tauri v2) ────────────────────────────┐
│                                                                                 │
│  React 19 + TypeScript WebView (no shell, clipboard, fs, or HTTP permissions)   │
│    Onboarding → LockScreen (PIN / Password / Hello) → VaultShell (3-pane)       │
│         │  typed #[tauri::command] IPC only — never speaks HTTP to bw           │
│         ▼                                                                       │
│  Rust Core                                                                      │
│    • bw.rs        – spawns `bw serve` on 127.0.0.1:<ephemeral port>, verifies   │
│                     listener PID via Win32 GetExtendedTcpTable before requests  │
│    • clipboard.rs – writes secrets, SHA-256 digest check + Tokio auto-wipe      │
│    • security.rs  – WDA_EXCLUDEFROMCAPTURE, Win32 session/power hooks,          │
│                     Windows Hello (UserConsentVerifier), DPAPI + BCryptGenRandom│
│    • settings.rs  – %APPDATA%\Lemonade\settings.json                            │
│    • state.rs     – AppState (settings, serve child & PID, locks, clipboard)    │
│                                                                                 │
│  Sidecar: bw.exe (official Bitwarden CLI 2026.11.2, OSS build)                  │
│    BITWARDENCLI_APPDATA_DIR = %APPDATA%\Lemonade\bwdata  (isolated profile)     │
└─────────────────────────────────────────────────────────────────────────────────┘
```

---

## Security Model & Threat Boundaries

| Concern | How Lemonade handles it |
| --- | --- |
| **WebView isolation** | Decrypted items are displayed only while unlocked. The WebView has **zero** shell, filesystem, clipboard, or raw HTTP permissions (`capabilities/default.json`), `withGlobalTauri: false`, `freezePrototype: true`, and a strict CSP. |
| **Master password handling** | Passed to `bw login` via `BW_MASTER_PASSWORD` (`--passwordenv`), never in process arguments, and wrapped in `Zeroizing<String>` in Rust. |
| **Local sidecar protection** | `bw serve` binds `127.0.0.1` on an ephemeral port kept in Rust `AppState` (`no_proxy()` set). Before every request (including `POST /unlock`), Rust queries `GetExtendedTcpTable` to verify the listening socket belongs to the spawned `bw.exe` PID, defeating TOCTOU port-hijack races. *(Note: upstream `bw serve` has no HTTP bearer auth, so other processes running under the same Windows user can still reach loopback while unlocked; locking sends `POST /lock` and exit kills the child.)* |
| **Windows Hello quick unlock** | Strictly opt-in and can only be enabled after `UserConsentVerifier` verification. Seals the master password with Windows DPAPI (`CryptProtectData`, current-user scope) to `%APPDATA%\Lemonade\quickunlock.bin`. |
| **PIN quick unlock** | Optional 6-digit PIN derives a 50,000-round salted SHA-256 entropy key (`BCryptGenRandom` salt) mixed into DPAPI (`pinunlock.bin`) alongside a DPAPI-sealed failure counter (`pinunlock.fail`). 5 consecutive wrong attempts or missing/altered state wipe the PIN. |
| **DPAPI local tradeoff** | Both Hello and PIN blobs rely on current-user Windows DPAPI. Malware running inside your unlocked Windows session as the same user can invoke DPAPI directly or brute-force PINs offline, so leave quick unlock off on untrusted/shared machines. |
| **Clipboard scrubbing** | Overwrites the clipboard with an empty string only if the SHA-256 digest still matches the copied secret. *(Windows Clipboard History / Cloud Clipboard may still retain entries if enabled at the OS level.)* |
| **External URLs & servers** | Self-hosted server URLs require `https://` (except `localhost` / `127.0.0.1`). Only `http(s)` links can be opened via the default browser. |

---

## Installation

Download the latest release from the [**Releases**](https://github.com/Partypixelparty/Lemonade/releases) page:

- **Installer (recommended):** `Lemonade_1.0.0_x64-setup.exe` (per-user NSIS installer, no admin required)
- **Portable:** extract the portable archive and keep `Lemonade.exe`, `bw.exe`, and `WebView2Loader.dll` together in the same folder.

### Auth Notes

- **Cloud & Self-Hosted:** Supports `bitwarden.com`, `bitwarden.eu`, and self-hosted Bitwarden / Vaultwarden instances.
- **Two-Step Login:** Supports Authenticator App (`method 0`), Email Code (`method 1`), and Duo (`method 2`).
- **New-Device Protection:** If Bitwarden requires new-device email approval, approve the device from your email/web vault or sign in using your **Personal API Key** (`client_id` + `client_secret`) directly inside Onboarding.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Focus vault search (when unlocked) |
| `Ctrl+L` | Lock the vault immediately |
| `Esc` | Clear search · close modals and drawers |

---

## Building from Source

### Prerequisites

- **Windows 10/11 (x64)** (WebView2 is preinstalled on Windows 10/11)
- **Node.js 20+**
- **Rust (stable)** — tested with `stable-x86_64-pc-windows-gnu` (WinLibs MinGW GCC) or `stable-x86_64-pc-windows-msvc`

### 1. Clone & install frontend dependencies

```powershell
git clone https://github.com/Partypixelparty/Lemonade.git
cd Lemonade
npm.cmd install
```

### 2. Fetch the official Bitwarden CLI sidecar

The 137 MB `bw.exe` sidecar binary is not committed to git. Download the official OSS release into `src-tauri\binaries\` with:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\fetch-bw.ps1
```

### 3. Run or build

```powershell
# Development (Vite on :5273 + Tauri window)
npm.cmd run tauri dev

# Typecheck & Rust unit tests
npm.cmd run typecheck
cargo test --manifest-path src-tauri\Cargo.toml --lib

# Production build (use a space-free CARGO_TARGET_DIR if your repo path contains spaces)
$env:CARGO_TARGET_DIR = "$env:TEMP\lemonade-release"
npm.cmd run tauri build
```

> **Note:** On Windows systems where PowerShell execution policy blocks `npm`, use `npm.cmd`.

### Browser-Only Visual QA Harness

`qa/` provides a mock-IPC browser harness (not included in release builds) for testing UI states without a Bitwarden account:

```powershell
node .\node_modules\vite\bin\vite.js --config qa/vite.config.ts
# Open http://localhost:5275/qa/index.html
# Switch screens: localStorage.setItem("qa-phase", "unlocked" | "locked" | "unauthenticated")
```

---

## Project Structure

```text
src/                    React 19 + TypeScript frontend
  App.tsx               Boot, phase routing, idle/Ctrl+L lock, sync
  components/           Titlebar, Onboarding, LockScreen, VaultShell, Sidebar,
                        ItemList, ItemRow, DetailPane, ItemDrawer, SettingsModal,
                        GeneratorPopover, TotpRing, ToastHost, Favicon, Logo
  hooks/                useIdleLock, useClipboardEvents
  lib/                  types, typed IPC wrapper, fuzzy search, motion, utils

src-tauri/              Rust + Tauri v2 backend
  src/bw.rs             bw CLI runner & PID-verified `bw serve` supervisor
  src/commands.rs       Typed #[tauri::command] IPC handlers
  src/security.rs       Capture protection, Win32 hooks, Windows Hello, DPAPI, TCP PID check
  src/clipboard.rs      Digest-verified clipboard scrubber
  src/models.rs         Strict serde models & lossless cipher merging
  src/settings.rs       Settings persistence & legacy VaultUI -> Lemonade migration
  src/state.rs          Thread-safe AppState

scripts/                Helper scripts (fetch-bw.ps1)
qa/                     Browser-only visual QA harness
```

---

## License

Lemonade is free, open-source software licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE](LICENSE) for the full text.

> Lemonade is an independent desktop client and is not affiliated with or endorsed by Bitwarden, Inc.
