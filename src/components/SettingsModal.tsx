import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CircleCheck,
  ClipboardCheck,
  Fingerprint,
  Globe,
  HardDrive,
  Hash,
  Info,
  LogOut,
  Minimize2,
  Monitor,
  Moon,
  ShieldCheck,
  Timer,
  TriangleAlert,
} from "lucide-react";

import { api, errorCode, errorMessage } from "../lib/ipc";
import { toast } from "../lib/toast";
import type { HelloStatus, PinStatus, Settings, SettingsPatch, Versions } from "../lib/types";
import { cn, serverLabel } from "../lib/utils";
import { Button, Segmented, Switch } from "./ui/controls";
import { Modal } from "./ui/Modal";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  hello: HelloStatus;
  versions: Versions;
  dataDir: string;
  serverUrl: string | null;
  onSettingsChange: (settings: Settings) => void;
  onHelloChange: (hello: HelloStatus) => void;
  onLogout: () => Promise<void>;
}

const IDLE_OPTIONS = [
  { value: 1, label: "1 min" },
  { value: 5, label: "5 min" },
  { value: 15, label: "15 min" },
];

const CLIPBOARD_OPTIONS = [
  { value: 15, label: "15s" },
  { value: 30, label: "30s" },
  { value: 60, label: "60s" },
  { value: 0, label: "Off" },
];

function Row({
  icon: Icon,
  title,
  description,
  children,
  stacked,
}: {
  icon: typeof Timer;
  title: string;
  description: string;
  children: React.ReactNode;
  stacked?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex gap-3.5 border-b border-white/[0.055] px-4 py-3.5 last:border-b-0",
        stacked ? "flex-col" : "items-center justify-between",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.035] text-slate-300">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-[12.5px] font-medium text-slate-100">{title}</p>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      <div className={cn("shrink-0", stacked && "pl-[46px]")}>{children}</div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 mt-5 px-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500 first:mt-0">
      {children}
    </h3>
  );
}

export function SettingsModal({
  open,
  onClose,
  settings,
  hello,
  versions,
  dataDir,
  serverUrl,
  onSettingsChange,
  onHelloChange,
  onLogout,
}: SettingsModalProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pinStatus, setPinStatus] = useState<PinStatus | null>(null);
  const [pinSetupOpen, setPinSetupOpen] = useState(false);
  const [pinPassword, setPinPassword] = useState("");
  const [pinNew, setPinNew] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");

  const resetPinForm = () => {
    setPinSetupOpen(false);
    setPinPassword("");
    setPinNew("");
    setPinConfirm("");
  };

  useEffect(() => {
    if (!open) {
      setConfirmLogout(false);
      setLocalError(null);
      setBusy(null);
      resetPinForm();
      return;
    }
    api
      .pinStatus()
      .then(setPinStatus)
      .catch(() => setPinStatus({ enabled: false, attemptsLeft: 0 }));
  }, [open]);

  const savePin = async () => {
    if (busy) return;
    if (!/^\d{4,16}$/.test(pinNew)) {
      setLocalError("The PIN must be 4 to 16 digits (6+ digits recommended).");
      return;
    }
    if (pinNew !== pinConfirm) {
      setLocalError("The two PINs don’t match.");
      return;
    }
    if (!pinPassword) {
      setLocalError("Enter your master password to confirm.");
      return;
    }
    setBusy("pin");
    setLocalError(null);
    try {
      const next = await api.pinSet(pinPassword, pinNew);
      setPinStatus(next);
      resetPinForm();
      toast("success", "PIN unlock enabled", "You can now unlock Lemonade with your PIN.");
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      setPinPassword("");
    } finally {
      setBusy(null);
    }
  };

  const disablePin = async () => {
    if (busy) return;
    setBusy("pin");
    setLocalError(null);
    try {
      const next = await api.pinDisable();
      setPinStatus(next);
      resetPinForm();
      toast("info", "PIN unlock disabled", "The sealed PIN credential was wiped from this PC.");
    } catch (err) {
      setLocalError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const applyPatch = async (key: string, patch: SettingsPatch) => {
    if (busy) return;
    setBusy(key);
    setLocalError(null);
    try {
      const next = await api.updateSettings(patch);
      onSettingsChange(next);
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      toast("error", "Couldn’t save setting", message);
    } finally {
      setBusy(null);
    }
  };

  const toggleHello = async (enabled: boolean) => {
    if (busy) return;
    setBusy("hello");
    setLocalError(null);
    try {
      const next = await api.helloSetEnabled(enabled);
      onHelloChange(next);
      onSettingsChange({ ...settings, helloQuickUnlock: next.enabled });
      if (enabled) {
        toast(
          "success",
          "Windows Hello quick unlock enabled",
          next.hasCredential
            ? "You can now unlock with Windows Hello."
            : "Unlock once with your master password to seal the credential for this PC.",
        );
      } else {
        toast("info", "Windows Hello quick unlock disabled", "The saved credential was wiped from this PC.");
      }
    } catch (err) {
      const code = errorCode(err);
      if (code === "hello_cancelled") {
        toast("info", "Windows Hello was cancelled", "Nothing was changed.");
      } else {
        const message = errorMessage(err);
        setLocalError(message);
        toast("error", "Couldn’t change Windows Hello", message);
      }
    } finally {
      setBusy(null);
    }
  };

  const forgetHello = async () => {
    if (busy) return;
    setBusy("forget");
    setLocalError(null);
    try {
      const next = await api.helloForget();
      onHelloChange(next);
      toast("success", "Saved credential removed", "Unlock with your master password next time.");
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      toast("error", "Couldn’t remove credential", message);
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    if (!confirmLogout) {
      setConfirmLogout(true);
      window.setTimeout(() => setConfirmLogout(false), 5000);
      return;
    }
    setLoggingOut(true);
    setLocalError(null);
    try {
      await onLogout();
      onClose();
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      toast("error", "Couldn’t sign out", message);
    } finally {
      setLoggingOut(false);
    }
  };

  const helloReady = hello.available;
  const helloStatusLabel = !hello.available
    ? "Not available on this PC"
    : hello.enabled
      ? hello.hasCredential
        ? "Enabled · credential sealed"
        : "Enabled · unlock once to save credential"
      : "Off";

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!loggingOut) onClose();
      }}
      title="Settings"
      description={`Signed in to ${serverLabel(serverUrl)} · Lemonade ${versions.app}`}
      className="max-w-[600px]"
      footer={
        <Button variant="ghost" size="sm" onClick={onClose} disabled={loggingOut}>
          Done
        </Button>
      }
    >
      <AnimatePresence initial={false}>
        {localError ? (
          <motion.div
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: "auto", marginBottom: 14 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            className="overflow-hidden"
          >
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-[11.5px] leading-4 text-rose-200">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
              <span>{localError}</span>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <SectionTitle>Security &amp; privacy</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={Monitor}
          title="Screen-capture protection"
          description="Uses WDA_EXCLUDEFROMCAPTURE so recorders, screen shares and snipping tools see a blank window."
        >
          <Switch
            checked={settings.captureProtection}
            disabled={busy !== null}
            onChange={(captureProtection) => void applyPatch("capture", { captureProtection })}
            label="Screen-capture protection"
          />
        </Row>
        <Row
          icon={Globe}
          title="Website favicons"
          description="Fetch login icons from your Bitwarden icon server. Off by default because icon requests send item hostnames."
        >
          <Switch
            checked={settings.showFavicons}
            disabled={busy !== null}
            onChange={(showFavicons) => void applyPatch("favicons", { showFavicons })}
            label="Website favicons"
          />
        </Row>
        <Row
          icon={ShieldCheck}
          title="Localhost-only sidecar"
          description="bw serve listens on 127.0.0.1 with a random port chosen at launch; secrets never touch the WebView."
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2.5 py-1 text-[10.5px] font-medium text-emerald-200">
            <CircleCheck className="h-3 w-3" />
            Active
          </span>
        </Row>
      </div>

      <SectionTitle>Locking</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={Timer}
          title="Auto-lock after inactivity"
          description="The vault locks and every cached secret is purged from the interface."
          stacked
        >
          <Segmented<number>
            value={settings.autoLockMinutes}
            onChange={(autoLockMinutes) => void applyPatch("idle", { autoLockMinutes })}
            options={IDLE_OPTIONS}
            className={cn(busy === "idle" && "pointer-events-none opacity-60")}
          />
        </Row>
        <Row
          icon={Minimize2}
          title="Lock when minimized"
          description="Minimizing Lemonade immediately locks the vault."
        >
          <Switch
            checked={settings.lockOnMinimize}
            disabled={busy !== null}
            onChange={(lockOnMinimize) => void applyPatch("minimize", { lockOnMinimize })}
            label="Lock when minimized"
          />
        </Row>
        <Row
          icon={Moon}
          title="Lock on Windows lock or sleep"
          description="Locks when the session is locked (Win+L) or the PC suspends."
        >
          <Switch
            checked={settings.lockOnSuspend}
            disabled={busy !== null}
            onChange={(lockOnSuspend) => void applyPatch("suspend", { lockOnSuspend })}
            label="Lock on Windows lock or sleep"
          />
        </Row>
      </div>

      <SectionTitle>Clipboard</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={ClipboardCheck}
          title="Clear copied secrets after"
          description="A Tokio timer verifies the clipboard still holds the copied value (SHA-256) before wiping it."
          stacked
        >
          <Segmented<number>
            value={settings.clipboardClearSeconds}
            onChange={(clipboardClearSeconds) =>
              void applyPatch("clipboard", { clipboardClearSeconds })
            }
            options={CLIPBOARD_OPTIONS}
            className={cn(busy === "clipboard" && "pointer-events-none opacity-60")}
          />
        </Row>
      </div>

      <SectionTitle>Unlock methods</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={Hash}
          title="Unlock with PIN"
          description="A 4–16 digit PIN (6+ recommended) derives an iterated SHA-256 key for Windows DPAPI. 5 wrong attempts wipe it."
        >
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "hidden text-right text-[10.5px] leading-4 sm:block",
                pinStatus?.enabled ? "text-emerald-300/90" : "text-slate-500",
              )}
            >
              {pinStatus?.enabled ? "Enabled" : "Off"}
            </span>
            <Switch
              checked={!!pinStatus?.enabled || pinSetupOpen}
              disabled={busy !== null || pinStatus === null}
              onChange={(value) => {
                if (value) {
                  setLocalError(null);
                  setPinSetupOpen(true);
                } else if (pinStatus?.enabled) {
                  void disablePin();
                } else {
                  resetPinForm();
                }
              }}
              label="Unlock with PIN"
            />
          </div>
        </Row>
        {pinStatus?.enabled && !pinSetupOpen ? (
          <Row icon={HardDrive} title="Change PIN" description="Set a new PIN. Your master password is required.">
            <Button variant="ghost" size="sm" onClick={() => setPinSetupOpen(true)} disabled={busy !== null}>
              Change
            </Button>
          </Row>
        ) : null}
        <AnimatePresence initial={false}>
          {pinSetupOpen ? (
            <motion.form
              key="pin-form"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden border-b border-white/[0.055]"
              onSubmit={(e) => {
                e.preventDefault();
                void savePin();
              }}
            >
              <div className="grid grid-cols-2 gap-2.5 px-4 py-3.5 pl-[62px]">
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={16}
                  value={pinNew}
                  onChange={(e) => setPinNew(e.target.value.replace(/\D/g, "").slice(0, 16))}
                  placeholder="New PIN (4–16 digits)"
                  aria-label="New PIN"
                  className="field mono tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal"
                  autoFocus
                />
                <input
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={16}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 16))}
                  placeholder="Repeat PIN"
                  aria-label="Repeat PIN"
                  className="field mono tracking-[0.2em] placeholder:font-sans placeholder:tracking-normal"
                />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={pinPassword}
                  onChange={(e) => setPinPassword(e.target.value)}
                  placeholder="Master password (to confirm)"
                  aria-label="Master password"
                  className="field col-span-2"
                />
                <div className="col-span-2 flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={resetPinForm} disabled={busy !== null}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" size="sm" loading={busy === "pin"} disabled={busy !== null}>
                    Save PIN
                  </Button>
                </div>
              </div>
            </motion.form>
          ) : null}
        </AnimatePresence>
        <Row
          icon={Fingerprint}
          title="Quick unlock with Windows Hello"
          description={
            hello.available
              ? "Verify with your PIN, fingerprint or face, then a DPAPI-sealed master password is released to the local bw service."
              : hello.reason || "Windows Hello is not set up on this device. Use your master password to unlock."
          }
        >
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "hidden text-right text-[10.5px] leading-4 sm:block",
                hello.enabled && hello.hasCredential ? "text-emerald-300/90" : "text-slate-500",
              )}
            >
              {helloStatusLabel}
            </span>
            <Switch
              checked={hello.enabled && helloReady}
              disabled={busy !== null || !helloReady}
              onChange={(value) => void toggleHello(value)}
              label="Quick unlock with Windows Hello"
            />
          </div>
        </Row>
        {hello.enabled && helloReady ? (
          <Row
            icon={HardDrive}
            title="Sealed credential"
            description={
              hello.hasCredential
                ? "The encrypted master password lives in %APPDATA%\\Lemonade\\quickunlock.bin and only your Windows account can unseal it."
                : "No credential is stored yet. The next successful master-password unlock will seal it for quick unlock."
            }
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void forgetHello()}
              loading={busy === "forget"}
              disabled={busy !== null || !hello.hasCredential}
              className="text-slate-400 hover:text-rose-300"
            >
              Forget
            </Button>
          </Row>
        ) : null}
      </div>

      <SectionTitle>About</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <div className="grid grid-cols-3 gap-3 border-b border-white/[0.055] px-4 py-3.5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-600">Lemonade</p>
            <p className="mono mt-0.5 text-[12px] text-slate-200">v{versions.app}</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-600">
              Bitwarden CLI
            </p>
            <p className="mono mt-0.5 text-[12px] text-slate-200">
              {versions.bw ? `v${versions.bw}` : "bundled"}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-slate-600">Tauri</p>
            <p className="mono mt-0.5 text-[12px] text-slate-200">v{versions.tauri}</p>
          </div>
        </div>
        <Row
          icon={Info}
          title="Profile folder"
          description="Isolated bw profile (BITWARDENCLI_APPDATA_DIR) plus settings and the optional Hello blob."
        >
          <span className="mono block max-w-[170px] truncate text-right text-[10.5px] text-slate-400" title={dataDir}>
            {dataDir}
          </span>
        </Row>
        <Row
          icon={LogOut}
          title="Sign out of this account"
          description="Locks the vault, clears the clipboard, removes the saved Hello and PIN credentials and logs bw out of this PC."
        >
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void handleLogout()}
            loading={loggingOut}
            disabled={busy !== null || loggingOut}
            className={cn(
              confirmLogout
                ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200"
                : "text-rose-400/90 hover:bg-rose-500/10 hover:text-rose-300",
            )}
          >
            {loggingOut ? null : <LogOut className="h-3.5 w-3.5" />}
            {confirmLogout ? "Click again to sign out" : "Sign out"}
          </Button>
        </Row>
      </div>
    </Modal>
  );
}
