import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ClipboardCheck,
  Fingerprint,
  Globe,
  HardDrive,
  Hash,
  KeyRound,
  LogOut,
  Minimize2,
  Monitor,
  Moon,
  Timer,
  TriangleAlert,
} from "lucide-react";

import { api, errorCode, errorMessage } from "../lib/ipc";
import { toast } from "../lib/toast";
import type { HelloStatus, PinStatus, Settings, SettingsPatch, Versions } from "../lib/types";
import { cn, serverLabel } from "../lib/utils";
import { Button, Segmented, Switch } from "./ui/controls";
import { Modal } from "./ui/Modal";
import { PinInput } from "./ui/PinInput";

type UnlockMode = "password" | "pin" | "hello";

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
  void dataDir;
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

  const activeUnlockMode: UnlockMode = pinSetupOpen
    ? "pin"
    : pinStatus?.enabled
      ? "pin"
      : hello.enabled && hello.available
        ? "hello"
        : "password";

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

  const selectUnlockMode = async (mode: UnlockMode) => {
    if (busy || mode === activeUnlockMode) return;
    setLocalError(null);

    if (mode === "pin") {
      setPinSetupOpen(true);
      return;
    }

    resetPinForm();

    if (mode === "password") {
      setBusy("unlock-mode");
      try {
        if (pinStatus?.enabled) {
          const nextPin = await api.pinDisable();
          setPinStatus(nextPin);
        }
        if (hello.enabled) {
          const nextHello = await api.helloSetEnabled(false);
          onHelloChange(nextHello);
          onSettingsChange({ ...settings, helloQuickUnlock: false });
        }
        toast("info", "Unlock method updated", "Master password is now required to unlock.");
      } catch (err) {
        setLocalError(errorMessage(err));
      } finally {
        setBusy(null);
      }
      return;
    }

    // mode === "hello"
    if (!hello.available) {
      setLocalError(hello.reason || "Windows Hello is not available on this device.");
      return;
    }
    setBusy("hello");
    try {
      const nextHello = await api.helloSetEnabled(true);
      onHelloChange(nextHello);
      onSettingsChange({ ...settings, helloQuickUnlock: nextHello.enabled });
      setPinStatus({ enabled: false, attemptsLeft: 5 });
      toast(
        "success",
        "Windows Hello enabled",
        nextHello.hasCredential
          ? "You can now unlock with Windows Hello."
          : "Unlock once with your master password to finish setup.",
      );
    } catch (err) {
      const code = errorCode(err);
      if (code === "hello_cancelled") {
        toast("info", "Windows Hello cancelled", "Nothing was changed.");
      } else {
        const message = errorMessage(err);
        setLocalError(message);
        toast("error", "Couldn’t enable Windows Hello", message);
      }
    } finally {
      setBusy(null);
    }
  };

  const savePin = async () => {
    if (busy) return;
    if (!/^\d{6}$/.test(pinNew)) {
      setLocalError("Enter a 6-digit PIN.");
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
      onHelloChange({ ...hello, enabled: false, hasCredential: false });
      onSettingsChange({ ...settings, helloQuickUnlock: false });
      resetPinForm();
      toast("success", "PIN unlock enabled", "You can now unlock Lemonade with your 6-digit PIN.");
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      setPinPassword("");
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
      toast("success", "Windows Hello reset", "Unlock once with your master password next time.");
    } catch (err) {
      const message = errorMessage(err);
      setLocalError(message);
      toast("error", "Couldn’t reset Windows Hello", message);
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

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!loggingOut) onClose();
      }}
      title="Settings"
      description={`Signed in to ${serverLabel(serverUrl)} · Lemonade ${versions.app}`}
      className="max-w-[580px]"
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

      <SectionTitle>Unlock method</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={activeUnlockMode === "pin" ? Hash : activeUnlockMode === "hello" ? Fingerprint : KeyRound}
          title="How Lemonade unlocks"
          description={
            activeUnlockMode === "pin"
              ? "Unlock with your 6-digit PIN. Five wrong attempts automatically require your master password."
              : activeUnlockMode === "hello"
                ? hello.hasCredential
                  ? "Unlock with Windows Hello (fingerprint, face, or Windows PIN)."
                  : "Windows Hello is selected — unlock once with your master password to finish setup."
                : "Your master password is required every time you unlock."
          }
          stacked
        >
          <Segmented<UnlockMode>
            value={activeUnlockMode}
            onChange={(mode) => void selectUnlockMode(mode)}
            className={cn(busy !== null && "pointer-events-none opacity-60")}
            options={[
              { value: "password", label: "Master password" },
              { value: "pin", label: "PIN" },
              { value: "hello", label: "Windows Hello" },
            ]}
          />
        </Row>

        {pinStatus?.enabled && !pinSetupOpen ? (
          <Row icon={Hash} title="6-digit PIN" description="Change your active unlock PIN.">
            <Button variant="ghost" size="sm" onClick={() => setPinSetupOpen(true)} disabled={busy !== null}>
              Change PIN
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
              <div className="space-y-4 px-4 py-4">
                <div>
                  <p className="mb-2 text-center text-[11.5px] font-medium text-slate-300">
                    Choose a 6-digit PIN
                  </p>
                  <PinInput
                    value={pinNew}
                    onChange={setPinNew}
                    disabled={busy !== null}
                    autoFocus
                    label="New PIN"
                  />
                </div>
                <div>
                  <p className="mb-2 text-center text-[11.5px] font-medium text-slate-300">
                    Repeat PIN
                  </p>
                  <PinInput
                    value={pinConfirm}
                    onChange={setPinConfirm}
                    disabled={busy !== null}
                    label="Repeat PIN"
                  />
                </div>
                <div className="mx-auto max-w-[310px] space-y-2.5">
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={pinPassword}
                    onChange={(e) => setPinPassword(e.target.value)}
                    placeholder="Master password (to confirm)"
                    aria-label="Master password"
                    className="field"
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={resetPinForm} disabled={busy !== null}>
                      Cancel
                    </Button>
                    <Button type="submit" variant="primary" size="sm" loading={busy === "pin"} disabled={busy !== null}>
                      Save PIN
                    </Button>
                  </div>
                </div>
              </div>
            </motion.form>
          ) : null}
        </AnimatePresence>

        {hello.enabled && hello.available && hello.hasCredential && !pinSetupOpen ? (
          <Row
            icon={HardDrive}
            title="Reset Windows Hello"
            description="Clears saved quick unlock on this PC so you re-enter your master password next time."
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void forgetHello()}
              loading={busy === "forget"}
              disabled={busy !== null}
              className="text-slate-400 hover:text-rose-300"
            >
              Reset
            </Button>
          </Row>
        ) : null}
      </div>

      <SectionTitle>Security &amp; privacy</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={Monitor}
          title="Screen-capture protection"
          description="Hides Lemonade from screen recorders, screen shares, and snipping tools."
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
          description="Fetch login icons from your Bitwarden server. Off by default to keep visited domains private."
        >
          <Switch
            checked={settings.showFavicons}
            disabled={busy !== null}
            onChange={(showFavicons) => void applyPatch("favicons", { showFavicons })}
            label="Website favicons"
          />
        </Row>
      </div>

      <SectionTitle>Locking</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={Timer}
          title="Auto-lock after inactivity"
          description="Locks the vault and clears all decrypted items from memory."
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
          description="Locks automatically when you lock Windows (Win+L) or put your PC to sleep."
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
          description="Automatically clears copied passwords and codes from the clipboard after the selected delay."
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

      <SectionTitle>Account</SectionTitle>
      <div className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025]">
        <Row
          icon={LogOut}
          title="Sign out of this account"
          description="Locks the vault, clears the clipboard, and removes your local session from this PC."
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
