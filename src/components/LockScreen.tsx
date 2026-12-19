import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import { api, errorCode, errorMessage } from "../lib/ipc";
import { spring } from "../lib/motion";
import { toast } from "../lib/toast";
import type { HelloStatus, PinStatus, Settings, VaultStatus } from "../lib/types";
import { serverLabel } from "../lib/utils";
import { Logo } from "./Logo";
import { Button } from "./ui/controls";
import { PinInput } from "./ui/PinInput";

type ConfiguredMethod = "password" | "pin" | "hello";

interface LockScreenProps {
  vault: VaultStatus;
  settings: Settings;
  hello: HelloStatus;
  onUnlocked: (status: VaultStatus) => void;
  onUnauthenticated: () => void;
  onLogout: () => Promise<void>;
  onRefreshHello: () => void | Promise<void>;
}

const FROST_ROWS = [
  ["w-28", "w-44", "w-20"],
  ["w-36", "w-52", "w-24"],
  ["w-24", "w-40", "w-16"],
  ["w-32", "w-48", "w-28"],
  ["w-40", "w-36", "w-20"],
  ["w-28", "w-56", "w-24"],
  ["w-36", "w-44", "w-16"],
];

export function LockScreen({
  vault,
  settings,
  hello,
  onUnlocked,
  onUnauthenticated,
  onLogout,
  onRefreshHello,
}: LockScreenProps) {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"password" | "pin" | "hello" | "logout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [pinStatus, setPinStatus] = useState<PinStatus | null>(null);
  const [pinValue, setPinValue] = useState("");
  const [usePasswordFallback, setUsePasswordFallback] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const helloReady = hello.available && hello.enabled && hello.hasCredential;
  const pinReady = !!pinStatus?.enabled;
  const configured: ConfiguredMethod = pinReady ? "pin" : helloReady ? "hello" : "password";
  const active: ConfiguredMethod = usePasswordFallback ? "password" : configured;
  const email = vault.userEmail ?? "your account";

  useEffect(() => {
    api
      .pinStatus()
      .then(setPinStatus)
      .catch(() => setPinStatus({ enabled: false, attemptsLeft: 0 }));
  }, []);

  useEffect(() => {
    if (active === "password") {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
      return () => window.clearTimeout(timer);
    }
  }, [active]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!password) {
      setError("Enter your master password to unlock the vault.");
      inputRef.current?.focus();
      return;
    }
    const attempt = password;
    setPassword("");
    setError(null);
    setBusy("password");
    try {
      const status = await api.unlock(attempt);
      if (status.status === "unlocked") {
        onUnlocked(status);
      } else if (status.status === "unauthenticated") {
        onUnauthenticated();
      } else {
        setError("The vault is still locked. Please try again.");
        inputRef.current?.focus();
      }
    } catch (err) {
      const code = errorCode(err);
      if (code === "unauthenticated") {
        onUnauthenticated();
      } else if (code === "unlock_failed") {
        setError("Incorrect master password. Check Caps Lock and try again.");
      } else {
        setError(errorMessage(err));
      }
    } finally {
      setBusy(null);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  };

  const submitPin = async (pinToTry: string) => {
    if (busy) return;
    if (pinToTry.length !== 6) {
      setError("Enter your 6-digit PIN.");
      return;
    }
    setPinValue("");
    setError(null);
    setBusy("pin");
    try {
      const status = await api.pinUnlock(pinToTry);
      if (status.status === "unlocked") {
        onUnlocked(status);
      } else if (status.status === "unauthenticated") {
        onUnauthenticated();
      } else {
        setError("The vault is still locked. Try again or use your master password.");
      }
    } catch (err) {
      const code = errorCode(err);
      if (code === "unauthenticated") {
        onUnauthenticated();
        return;
      }
      setError(errorMessage(err));
      if (
        code === "pin_locked_out" ||
        code === "credential_stale" ||
        code === "credential_invalid" ||
        code === "no_pin"
      ) {
        setPinStatus({ enabled: false, attemptsLeft: 0 });
        setUsePasswordFallback(false);
      }
    } finally {
      setBusy(null);
    }
  };

  const handlePinForm = (event: FormEvent) => {
    event.preventDefault();
    void submitPin(pinValue);
  };

  const handleHello = async () => {
    if (busy) return;
    setError(null);
    setBusy("hello");
    try {
      const status = await api.helloQuickUnlock();
      if (status.status === "unlocked") {
        onUnlocked(status);
      } else if (status.status === "unauthenticated") {
        onUnauthenticated();
      } else {
        setError("The vault is still locked. Use your master password.");
      }
    } catch (err) {
      const code = errorCode(err);
      if (code === "hello_cancelled") {
        toast("info", "Windows Hello was cancelled", "Try again or use your master password.");
      } else if (code === "unauthenticated") {
        onUnauthenticated();
      } else {
        setError(errorMessage(err));
      }
      await onRefreshHello();
    } finally {
      setBusy(null);
    }
  };

  const handleLogout = async () => {
    if (busy) return;
    if (!confirmLogout) {
      setConfirmLogout(true);
      window.setTimeout(() => setConfirmLogout(false), 4000);
      return;
    }
    setBusy("logout");
    setError(null);
    try {
      await onLogout();
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      setConfirmLogout(false);
      toast("error", "Couldn’t sign out", message);
    } finally {
      setBusy(null);
    }
  };

  const errorBanner = (
    <AnimatePresence initial={false}>
      {error ? (
        <motion.div
          initial={{ opacity: 0, height: 0, marginTop: 0 }}
          animate={{ opacity: 1, height: "auto", marginTop: 14 }}
          exit={{ opacity: 0, height: 0, marginTop: 0 }}
          transition={{ duration: 0.18 }}
          className="overflow-hidden"
        >
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-left text-[12px] leading-[18px] text-rose-200">
            <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  return (
    <motion.div
      key="lock"
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={spring}
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-radial-hero p-4"
    >
      {/* Blurred vault silhouette behind the frosted glass card */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 flex opacity-[0.42] blur-[4px]">
          <div className="w-[210px] border-r border-white/[0.06] bg-panel/60 p-6">
            <div className="mb-7 h-7 w-28 rounded-lg bg-white/[0.08]" />
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="mb-2.5 flex items-center gap-2.5">
                <div className="h-5 w-5 rounded-md bg-white/[0.08]" />
                <div className="h-3 w-24 rounded bg-white/[0.07]" />
              </div>
            ))}
          </div>
          <div className="w-[290px] border-r border-white/[0.06] bg-panel/40 p-4">
            {FROST_ROWS.map((row, i) => (
              <div key={i} className="mb-3 flex items-center gap-3 rounded-xl bg-white/[0.025] p-3">
                <div className="h-8 w-8 rounded-lg bg-lemon/20" />
                <div className="space-y-1.5">
                  <div className={`h-2.5 rounded bg-white/[0.14] ${row[0]}`} />
                  <div className={`h-2 rounded bg-white/[0.07] ${row[1]}`} />
                </div>
              </div>
            ))}
          </div>
          <div className="flex-1 p-7">
            <div className="mb-5 flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-lemon/25" />
              <div className="h-4 w-40 rounded bg-white/[0.12]" />
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="mb-4 h-11 rounded-xl bg-white/[0.05]" />
            ))}
          </div>
        </div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D10]/50 via-[#0B0D10]/[0.72] to-[#0B0D10]/[0.92]" />
        <div className="absolute left-1/2 top-[-220px] h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-lemon/[0.10] blur-[130px]" />
      </div>

      <motion.div
        layout
        transition={spring}
        className="relative z-10 w-[410px] max-w-[92vw]"
      >
        <div className="glass relative overflow-hidden rounded-[22px] border border-white/[0.09] p-6 shadow-panel sm:p-7">
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

          <div className="flex flex-col items-center text-center">
            <div className="relative mb-3.5">
              <div className="absolute inset-0 -m-2 rounded-2xl bg-lemon/20 blur-xl" />
              <Logo className="relative h-14 w-14 rounded-[14px] drop-shadow-[0_8px_24px_rgba(0,0,0,0.6)]" />
            </div>
            <h1 className="text-[21px] font-semibold tracking-[-0.02em] text-slate-50">
              {active === "pin" ? "Enter PIN code" : "Unlock Lemonade"}
            </h1>
            <p className="mt-1 max-w-[320px] truncate text-[12.5px] text-slate-400" title={email}>
              {email}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-slate-400">
                <LockKeyhole className="h-3 w-3 text-lemon" />
                Encrypted vault
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[10.5px] font-medium text-slate-400">
                <ShieldCheck className="h-3 w-3 text-emerald-300" />
                {serverLabel(vault.serverUrl)}
              </span>
            </div>
          </div>

          {active === "hello" ? (
            <div className="mt-6">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                onClick={handleHello}
                loading={busy === "hello"}
                disabled={busy !== null}
              >
                {busy === "hello" ? null : <Fingerprint className="h-[18px] w-[18px]" />}
                Unlock with Windows Hello
              </Button>
              {errorBanner}
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setError(null);
                  setUsePasswordFallback(true);
                }}
                className="mt-3.5 block w-full text-center text-[11.5px] text-slate-400 transition-colors hover:text-slate-200 disabled:opacity-50"
              >
                Use master password instead
              </button>
            </div>
          ) : active === "pin" ? (
            <form onSubmit={handlePinForm} className="mt-6" noValidate>
              <PinInput
                value={pinValue}
                onChange={(next) => {
                  setPinValue(next);
                  if (error) setError(null);
                }}
                onComplete={(completed) => {
                  void submitPin(completed);
                }}
                disabled={busy !== null}
                autoFocus
                label="Unlock PIN"
              />

              {errorBanner}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="mt-5 w-full"
                disabled={busy !== null || pinValue.length < 6}
                loading={busy === "pin"}
              >
                {busy === "pin" ? null : <LockKeyhole className="h-[17px] w-[17px]" />}
                Unlock
              </Button>

              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setError(null);
                  setPinValue("");
                  setUsePasswordFallback(true);
                }}
                className="mt-3.5 block w-full text-center text-[11.5px] text-slate-400 transition-colors hover:text-slate-200 disabled:opacity-50"
              >
                Use master password instead
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6" noValidate>
              {hello.enabled && hello.available && !hello.hasCredential ? (
                <p className="mb-3 rounded-lg border border-lemon/20 bg-lemon/[0.06] px-3 py-2 text-center text-[11.5px] text-lemon-soft">
                  Enter your master password once to finish enabling Windows Hello.
                </p>
              ) : null}
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  ref={inputRef}
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Master password"
                  aria-label="Master password"
                  autoComplete="current-password"
                  spellCheck={false}
                  disabled={busy !== null}
                  className="h-11 w-full rounded-xl border border-white/[0.09] bg-white/[0.035] pl-10 pr-11 text-[14px] text-slate-100 outline-none transition-colors placeholder:text-slate-500 hover:border-white/[0.14] focus:border-lemon/45 focus:bg-white/[0.06] focus:ring-2 focus:ring-lemon/15 disabled:opacity-60"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showPassword ? "Hide master password" : "Show master password"}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition-colors hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {errorBanner}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="mt-4 w-full"
                disabled={busy !== null}
                loading={busy === "password"}
              >
                {busy === "password" ? null : <LockKeyhole className="h-[17px] w-[17px]" />}
                Unlock vault
              </Button>

              {usePasswordFallback && configured !== "password" ? (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => {
                    setError(null);
                    setPassword("");
                    setUsePasswordFallback(false);
                  }}
                  className="mt-3.5 block w-full text-center text-[11.5px] text-slate-400 transition-colors hover:text-slate-200 disabled:opacity-50"
                >
                  {configured === "pin" ? "Back to PIN" : "Back to Windows Hello"}
                </button>
              ) : null}
            </form>
          )}

          <div className="mt-5 flex items-center justify-between gap-2 border-t border-hairline pt-3.5 text-[11px] text-slate-500">
            <span>Locks after {settings.autoLockMinutes} min idle</span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={busy !== null}
              className={`rounded-md px-2 py-1 font-medium transition-colors disabled:opacity-50 ${
                confirmLogout
                  ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                  : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-200"
              }`}
            >
              {busy === "logout" ? "Signing out…" : confirmLogout ? "Click again to sign out" : "Sign out"}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
