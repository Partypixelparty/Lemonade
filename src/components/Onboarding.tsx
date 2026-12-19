import { useState } from "react";
import type { FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ClipboardCheck,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  GlobeLock,
  Info,
  KeyRound,
  LockKeyhole,
  Mail,
  Monitor,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";

import { api, errorMessage } from "../lib/ipc";
import { spring } from "../lib/motion";
import { toast } from "../lib/toast";
import { TWO_FACTOR_METHODS } from "../lib/types";
import type { LoginResult, ServerRegion, VaultStatus, Versions } from "../lib/types";
import { cn, regionOf } from "../lib/utils";
import { Button, Field, Segmented, TextInput } from "./ui/controls";

interface OnboardingProps {
  vault: VaultStatus;
  versions: Versions;
  onStatusChange: (status: VaultStatus) => void;
}

type Step = "server" | "login";
type LoginMode = "password" | "apikey";

const REGIONS: Array<{
  id: ServerRegion;
  title: string;
  subtitle: string;
  url: string;
}> = [
  { id: "us", title: "United States", subtitle: "bitwarden.com", url: "https://vault.bitwarden.com" },
  { id: "eu", title: "Europe", subtitle: "bitwarden.eu", url: "https://vault.bitwarden.eu" },
  { id: "custom", title: "Self-hosted", subtitle: "Vaultwarden or custom", url: "https://vault.example.com" },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Official Bitwarden CLI",
    text: "All encryption, syncing and key derivation stays inside the bundled bw binary.",
  },
  {
    icon: Fingerprint,
    title: "Windows Hello quick unlock",
    text: "Gate a DPAPI-sealed credential behind your PIN, fingerprint or face.",
  },
  {
    icon: ClipboardCheck,
    title: "Self-clearing clipboard",
    text: "Copied secrets are verified and scrubbed on a timer you control.",
  },
  {
    icon: Monitor,
    title: "Screen-capture protection",
    text: "WDA_EXCLUDEFROMCAPTURE hides the vault from recorders and snipping tools.",
  },
];

function looksLikeDeviceVerification(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("new device") ||
    lower.includes("verification email") ||
    lower.includes("verify your email") ||
    lower.includes("device verification") ||
    (lower.includes("device") && lower.includes("verif"))
  );
}

export function Onboarding({ vault, versions, onStatusChange }: OnboardingProps) {
  const initialRegion = regionOf(vault.serverUrl);
  const [step, setStep] = useState<Step>("server");
  const [region, setRegion] = useState<ServerRegion>(initialRegion);
  const [customUrl, setCustomUrl] = useState(initialRegion === "custom" ? (vault.serverUrl ?? "") : "");

  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);

  const [twoFactor, setTwoFactor] = useState(false);
  const [method, setMethod] = useState(0);
  const [code, setCode] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const clearMessages = () => {
    setError(null);
    setInfo(null);
  };

  // -------------------------------------------------------------------------
  // Step 1 – server
  // -------------------------------------------------------------------------

  const handleConfigure = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    clearMessages();
    if (region === "custom" && !customUrl.trim()) {
      setError("Enter the URL of your self-hosted Bitwarden or Vaultwarden server.");
      return;
    }
    setBusy("server");
    try {
      const status = await api.configureServer(region, region === "custom" ? customUrl.trim() : null);
      onStatusChange(status);
      setStep("login");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // -------------------------------------------------------------------------
  // Step 2 – login
  // -------------------------------------------------------------------------

  const applyLoginResult = async (result: LoginResult) => {
    if (result.status === "two_factor_required") {
      setTwoFactor(true);
      clearMessages();
      setInfo(
        result.message
          ? `${result.message} Choose a two-step method and enter the code.`
          : "This account uses two-step login. Choose a method and enter the code.",
      );
      return;
    }
    setTwoFactor(false);
    setPassword("");
    setCode("");
    let status = result.vault;
    if (!status) {
      try {
        status = await api.checkVaultStatus();
      } catch {
        status = null;
      }
    }
    if (result.status === "locked" && result.message) {
      toast("info", "Signed in", result.message);
    } else if (result.status === "unlocked") {
      toast("success", "Vault unlocked", "Welcome back to Lemonade.");
    }
    if (status) onStatusChange(status);
  };

  const handleLoginError = (err: unknown) => {
    const message = errorMessage(err);
    const lower = message.toLowerCase();
    const rejected =
      lower.includes("invalid") ||
      lower.includes("incorrect") ||
      lower.includes("failed") ||
      lower.includes("expired") ||
      lower.includes("too many") ||
      lower.includes("rate limit");
    if (
      !rejected &&
      (lower.includes("code is required") ||
        lower.includes("no provider selected") ||
        lower.includes("two-step login is required") ||
        lower.includes("two-factor") ||
        lower.includes("two factor"))
    ) {
      setTwoFactor(true);
      setInfo("This account uses two-step login. Choose a method and enter the code.");
      return;
    }
    if (looksLikeDeviceVerification(message)) {
      setError(
        "Bitwarden requires new-device verification. Approve the sign-in from your email (or sign in with a personal API key), then try again. The bundled bw CLI cannot complete new-device email verification non-interactively.",
      );
      return;
    }
    if (
      lower.includes("username or password is incorrect") ||
      lower.includes("invalid master password") ||
      lower.includes("invalid credentials") ||
      lower.includes("login failed")
    ) {
      setError("Incorrect email or master password. Check both and try again.");
      return;
    }
    setError(message);
  };

  const handlePasswordLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    clearMessages();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter the email address of your Bitwarden account.");
      return;
    }
    if (!password) {
      setError("Enter your master password.");
      return;
    }
    setBusy("login");
    try {
      const result = await api.login(trimmedEmail, password);
      await applyLoginResult(result);
    } catch (err) {
      handleLoginError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleVerify = async (event?: FormEvent, emailOnly = false) => {
    event?.preventDefault();
    if (busy) return;
    clearMessages();
    const trimmedCode = code.trim();
    if (!emailOnly && !trimmedCode) {
      setError("Enter the verification code from your chosen two-step method.");
      return;
    }
    setBusy("2fa");
    try {
      const result = await api.login(email.trim(), password, method, emailOnly ? null : trimmedCode);
      if (result.status === "two_factor_required") {
        const msgLower = (result.message ?? "").toLowerCase();
        const looksLikeCodePrompt =
          msgLower.includes("code is required") ||
          msgLower.includes("two-step login is required") ||
          msgLower === "";
        if ((emailOnly || (method === 1 && !trimmedCode)) && looksLikeCodePrompt) {
          setInfo("Verification code sent. Check your email inbox and enter the code here.");
        } else if (result.message) {
          setError(result.message);
        }
        return;
      }
      await applyLoginResult(result);
    } catch (err) {
      handleLoginError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleApiKeyLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    clearMessages();
    if (!clientId.trim() || !clientSecret.trim()) {
      setError("Enter both the client_id and client_secret from your personal API key.");
      return;
    }
    setBusy("apikey");
    try {
      const result = await api.loginApiKey(clientId.trim(), clientSecret.trim());
      setClientSecret("");
      await applyLoginResult(result);
    } catch (err) {
      handleLoginError(err);
    } finally {
      setBusy(null);
    }
  };

  const selectedServerLabel =
    region === "us" ? "bitwarden.com" : region === "eu" ? "bitwarden.eu" : customUrl.trim() || "self-hosted";

  return (
    <motion.div
      key="onboarding"
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={spring}
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto scroll-area bg-radial-hero p-6"
    >
      <div className="pointer-events-none absolute left-1/2 top-[-240px] h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-lemon/[0.09] blur-[130px]" />

      <div className="relative z-10 my-auto grid w-full max-w-[1020px] grid-cols-1 overflow-hidden rounded-[26px] border border-white/[0.09] glass shadow-panel lg:grid-cols-[1fr_1.1fr]">
        {/* ---------------------------------------------------------------- */}
        {/* Brand / feature panel                                             */}
        {/* ---------------------------------------------------------------- */}
        <div className="relative hidden flex-col justify-between overflow-hidden p-8 lg:flex">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-lemon/[0.10] via-transparent to-[#7dd3fc]/[0.04]" />
          <div className="pointer-events-none absolute -left-24 bottom-[-120px] h-[320px] w-[320px] rounded-full bg-lemon/[0.08] blur-[90px]" />

          <div className="relative">
            <div className="inline-flex items-center gap-2 rounded-full border border-lemon/20 bg-lemon/[0.07] px-3 py-1 text-[11px] font-medium text-lemon">
              <Sparkles className="h-3 w-3" />
              Bitwarden CLI {versions.bw ? `v${versions.bw}` : "bundled"}
            </div>
            <h1 className="mt-6 text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] text-slate-50">
              Passwords, squeezed
              <br />
              <span className="text-gradient">fresh on Windows.</span>
            </h1>
            <p className="mt-4 max-w-[360px] text-[13.5px] leading-relaxed text-slate-400">
              Lemonade is a fast, frameless desktop client for your Bitwarden account. The official{" "}
              <span className="mono text-slate-300">bw</span> engine does the cryptography and syncing –
              Lemonade makes it sweet to use.
            </p>

            <ul className="mt-8 space-y-4">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <li key={feature.title} className="flex gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-lemon">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[13px] font-medium text-slate-100">{feature.title}</p>
                      <p className="mt-0.5 max-w-[330px] text-[12px] leading-relaxed text-slate-400">
                        {feature.text}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="relative mt-8 flex items-center gap-2 border-t border-hairline pt-5 text-[11px] text-slate-500">
            <LockKeyhole className="h-3.5 w-3.5 text-emerald-300/80" />
            Local bw profile: <span className="mono text-slate-400">%APPDATA%\Lemonade\bwdata</span>
          </div>
        </div>

        {/* ---------------------------------------------------------------- */}
        {/* Form panel                                                        */}
        {/* ---------------------------------------------------------------- */}
        <div className="relative border-l border-hairline/0 bg-[#0E1116]/40 p-7 sm:p-8 lg:border-l lg:border-l-hairline">
          {/* Step indicator */}
          <div className="mb-7 flex items-center gap-2 text-[11.5px] font-medium">
            <button
              type="button"
              onClick={() => {
                if (step === "login") {
                  clearMessages();
                  setStep("server");
                }
              }}
              disabled={step === "server"}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors",
                step === "server"
                  ? "border-lemon/35 bg-lemon/10 text-lemon"
                  : "border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[9.5px] font-bold",
                  step === "server" ? "bg-lemon text-[#1A1503]" : "bg-white/10 text-slate-300",
                )}
              >
                {step === "login" ? <Check className="h-2.5 w-2.5" /> : "1"}
              </span>
              Server
            </button>
            <span className="h-px w-6 bg-hairline" />
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors",
                step === "login"
                  ? "border-lemon/35 bg-lemon/10 text-lemon"
                  : "border-white/[0.06] bg-transparent text-slate-500",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[9.5px] font-bold",
                  step === "login" ? "bg-lemon text-[#1A1503]" : "bg-white/[0.07] text-slate-400",
                )}
              >
                2
              </span>
              Sign in
            </span>
            <span className="ml-auto text-[11px] text-slate-500">Lemonade {versions.app}</span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {step === "server" ? (
              <motion.form
                key="step-server"
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2 }}
                onSubmit={handleConfigure}
                className="flex min-h-[430px] flex-col"
              >
                <div>
                  <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-50">
                    Connect your vault
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">
                    Choose where your encrypted vault lives. Lemonade configures the bundled Bitwarden
                    CLI with <span className="mono text-slate-300">bw config server</span>.
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-3 gap-2.5">
                  {REGIONS.map((entry) => {
                    const active = region === entry.id;
                    const Icon = entry.id === "custom" ? GlobeLock : Globe;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => {
                          setRegion(entry.id);
                          clearMessages();
                        }}
                        className={cn(
                          "relative rounded-xl border p-3.5 text-left outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-lemon/40",
                          active
                            ? "border-lemon/45 bg-lemon/[0.07] shadow-[0_0_0_1px_rgba(245,213,71,0.12),0_10px_30px_-16px_rgba(245,213,71,0.45)]"
                            : "border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14] hover:bg-white/[0.045]",
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={cn(
                              "flex h-8 w-8 items-center justify-center rounded-lg",
                              active ? "bg-lemon/15 text-lemon" : "bg-white/[0.05] text-slate-400",
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span
                            className={cn(
                              "flex h-4 w-4 items-center justify-center rounded-full border transition-colors",
                              active ? "border-lemon bg-lemon text-[#1A1503]" : "border-white/15",
                            )}
                          >
                            {active ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                          </span>
                        </div>
                        <p className="mt-3 text-[12.5px] font-semibold text-slate-100">{entry.title}</p>
                        <p className="mt-0.5 truncate text-[10.5px] text-slate-500">{entry.subtitle}</p>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence initial={false}>
                  {region === "custom" ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0, marginTop: 0 }}
                      animate={{ opacity: 1, height: "auto", marginTop: 18 }}
                      exit={{ opacity: 0, height: 0, marginTop: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <Field
                        label="Server URL"
                        hint="HTTPS is required for remote servers; plain http:// is accepted only for localhost / 127.0.0.1."
                      >
                        <TextInput
                          value={customUrl}
                          onChange={(e) => setCustomUrl(e.target.value)}
                          placeholder="https://vault.example.com"
                          spellCheck={false}
                          autoComplete="off"
                          leading={<GlobeLock className="h-3.5 w-3.5" />}
                        />
                      </Field>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <p className="text-[11.5px] leading-relaxed text-slate-400">
                    {region === "custom"
                      ? "Self-hosted setups (Vaultwarden, Bitwarden Server) use their own icons endpoint and login flow. Make sure the server URL is reachable from this PC."
                      : `You will sign in at ${selectedServerLabel}. Your email and master password go only to that server through the official Bitwarden CLI.`}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  {[
                    { icon: Globe, step: "01", title: "Connect", text: "Point bw at your server" },
                    { icon: KeyRound, step: "02", title: "Sign in", text: "Authenticate with Bitwarden" },
                    { icon: LockKeyhole, step: "03", title: "Unlock", text: "Master password or Hello" },
                  ].map((entry) => {
                    const Icon = entry.icon;
                    return (
                      <div
                        key={entry.step}
                        className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2"
                      >
                        <span className="mono flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-lemon/10 text-[9px] font-semibold text-lemon">
                          {entry.step}
                        </span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 text-[11px] font-medium text-slate-200">
                            <Icon className="h-3 w-3 text-slate-500" />
                            {entry.title}
                          </span>
                          <span className="mt-0.5 block truncate text-[10px] text-slate-500">{entry.text}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                <AnimatePresence initial={false}>
                  {error ? (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="mt-4 flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2.5 text-[12px] leading-5 text-rose-200"
                    >
                      <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                      <span>{error}</span>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div className="mt-auto flex items-center justify-between gap-3 pt-7">
                  <p className="text-[11px] text-slate-500">
                    Current region: <span className="text-slate-300">{selectedServerLabel}</span>
                  </p>
                  <Button type="submit" variant="primary" size="lg" loading={busy === "server"}>
                    {busy === "server" ? null : <ArrowRight className="h-4 w-4" />}
                    Continue
                  </Button>
                </div>
              </motion.form>
            ) : (
              <motion.div
                key="step-login"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 14 }}
                transition={{ duration: 0.2 }}
                className="flex min-h-[430px] flex-col"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-50">
                      Sign in to Bitwarden
                    </h2>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">
                      Authenticate once with the bundled CLI. After this, Lemonade keeps a local session
                      that only unlocks on this PC.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearMessages();
                      setStep("server");
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/[0.07] bg-white/[0.03] px-2 py-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:border-white/[0.14] hover:text-slate-200"
                    title="Change server"
                  >
                    <Globe className="h-3 w-3 text-lemon" />
                    {selectedServerLabel}
                  </button>
                </div>

                <div className="mt-5">
                  <Segmented<LoginMode>
                    value={mode}
                    onChange={(value) => {
                      setMode(value);
                      clearMessages();
                      setTwoFactor(false);
                    }}
                    options={[
                      { value: "password", label: "Email & master password" },
                      { value: "apikey", label: "Personal API key" },
                    ]}
                    className="w-full [&>button]:flex-1"
                  />
                </div>

                <AnimatePresence initial={false}>
                  {error ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0, marginTop: 0 }}
                      animate={{ opacity: 1, height: "auto", marginTop: 16 }}
                      exit={{ opacity: 0, height: 0, marginTop: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2.5 text-[12px] leading-5 text-rose-200">
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                        <span>{error}</span>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <AnimatePresence initial={false}>
                  {info ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0, marginTop: 0 }}
                      animate={{ opacity: 1, height: "auto", marginTop: 16 }}
                      exit={{ opacity: 0, height: 0, marginTop: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="flex items-start gap-2 rounded-lg border border-sky-400/20 bg-sky-400/[0.07] px-3 py-2.5 text-[12px] leading-5 text-sky-100">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                        <span>{info}</span>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                {mode === "password" ? (
                  twoFactor ? (
                    <form onSubmit={handleVerify} className="mt-5 flex flex-1 flex-col">
                      <div className="flex items-center gap-2.5 rounded-xl border border-lemon/20 bg-lemon/[0.05] px-3.5 py-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lemon/15 text-lemon">
                          <ShieldCheck className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium text-slate-100">Two-step verification</p>
                          <p className="truncate text-[11px] text-slate-400">
                            Signing in as {email.trim() || "your account"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTwoFactor(false);
                            clearMessages();
                          }}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
                        >
                          <ChevronLeft className="h-3 w-3" />
                          Back
                        </button>
                      </div>

                      <div className="mt-4">
                        <label className="label">Verification method</label>
                        <div className="grid grid-cols-3 gap-2">
                          {TWO_FACTOR_METHODS.map((option) => {
                            const active = method === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() => {
                                  setMethod(option.value);
                                  clearMessages();
                                }}
                                className={cn(
                                  "rounded-lg border px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lemon/40",
                                  active
                                    ? "border-lemon/40 bg-lemon/[0.08]"
                                    : "border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14]",
                                )}
                              >
                                <p
                                  className={cn(
                                    "text-[11.5px] font-medium",
                                    active ? "text-lemon" : "text-slate-200",
                                  )}
                                >
                                  {option.label}
                                </p>
                                <p className="mt-0.5 text-[10px] leading-tight text-slate-500">
                                  {option.hint}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-4">
                        <Field
                          label="Verification code"
                          hint={
                            method === 1
                              ? "Use “Send code” to request a fresh code by email, then paste it here."
                              : method === 0
                                ? "Enter the current 6-digit code from your authenticator app."
                                : "Enter the passcode generated by Duo."
                          }
                        >
                          <TextInput
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                            placeholder={method === 0 ? "123 456" : "Verification code"}
                            autoFocus
                            spellCheck={false}
                            autoComplete="one-time-code"
                            className="mono tracking-[0.08em]"
                            leading={<KeyRound className="h-3.5 w-3.5" />}
                          />
                        </Field>
                      </div>

                      <div className="mt-auto flex items-center justify-end gap-2.5 pt-6">
                        {method === 1 ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="md"
                            onClick={() => void handleVerify(undefined, true)}
                            disabled={busy !== null}
                            loading={busy === "2fa"}
                          >
                            {busy === "2fa" ? null : <Mail className="h-3.5 w-3.5" />}
                            Send code
                          </Button>
                        ) : null}
                        <Button
                          type="submit"
                          variant="primary"
                          size="lg"
                          disabled={busy !== null}
                          loading={busy === "2fa" && method !== 1}
                        >
                          {busy === "2fa" && method !== 1 ? null : (
                            <LockKeyhole className="h-4 w-4" />
                          )}
                          Verify &amp; sign in
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handlePasswordLogin} className="mt-5 flex flex-1 flex-col">
                      <div className="space-y-3.5">
                        <Field label="Email address">
                          <TextInput
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            autoComplete="username"
                            spellCheck={false}
                            leading={<Mail className="h-3.5 w-3.5" />}
                            className="h-10"
                          />
                        </Field>
                        <Field
                          label="Master password"
                          hint="Passed to bw login through an environment variable (--passwordenv), never as a command-line argument."
                        >
                          <TextInput
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Your master password"
                            autoComplete="current-password"
                            spellCheck={false}
                            leading={<LockKeyhole className="h-3.5 w-3.5" />}
                            className="h-10"
                            trailing={
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label={showPassword ? "Hide password" : "Show password"}
                                onClick={() => setShowPassword((v) => !v)}
                                className="rounded-md p-1.5 text-slate-500 transition-colors hover:text-slate-200"
                              >
                                {showPassword ? (
                                  <EyeOff className="h-4 w-4" />
                                ) : (
                                  <Eye className="h-4 w-4" />
                                )}
                              </button>
                            }
                          />
                        </Field>
                      </div>

                      <div className="mt-auto pt-6">
                        <Button
                          type="submit"
                          variant="primary"
                          size="lg"
                          className="w-full"
                          loading={busy === "login"}
                          disabled={busy !== null}
                        >
                          {busy === "login" ? null : <ArrowRight className="h-4 w-4" />}
                          Sign in
                        </Button>
                        <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
                          Your master password travels only via environment variable to the local{" "}
                          <span className="mono">bw</span> CLI and is zeroized in Rust when sign-in finishes.
                        </p>
                      </div>
                    </form>
                  )
                ) : (
                  <form onSubmit={handleApiKeyLogin} className="mt-5 flex flex-1 flex-col">
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-3 text-[11.5px] leading-relaxed text-slate-400">
                      <span className="font-medium text-slate-200">Personal API key</span> — create one
                      in the Bitwarden web vault under{" "}
                      <span className="text-slate-300">Account settings → Security → Keys</span>. The API
                      key signs the device in without your master password; you still unlock the vault on
                      the next screen.
                    </div>
                    <div className="mt-4 space-y-3.5">
                      <Field label="client_id">
                        <TextInput
                          value={clientId}
                          onChange={(e) => setClientId(e.target.value)}
                          placeholder="user.xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                          spellCheck={false}
                          autoComplete="off"
                          className="mono h-10 text-[12px]"
                          leading={<KeyRound className="h-3.5 w-3.5" />}
                        />
                      </Field>
                      <Field label="client_secret">
                        <TextInput
                          type={showSecret ? "text" : "password"}
                          value={clientSecret}
                          onChange={(e) => setClientSecret(e.target.value)}
                          placeholder="Your API client secret"
                          spellCheck={false}
                          autoComplete="off"
                          className="mono h-10 text-[12px]"
                          leading={<LockKeyhole className="h-3.5 w-3.5" />}
                          trailing={
                            <button
                              type="button"
                              tabIndex={-1}
                              aria-label={showSecret ? "Hide client secret" : "Show client secret"}
                              onClick={() => setShowSecret((v) => !v)}
                              className="rounded-md p-1.5 text-slate-500 transition-colors hover:text-slate-200"
                            >
                              {showSecret ? (
                                <EyeOff className="h-4 w-4" />
                              ) : (
                                <Eye className="h-4 w-4" />
                              )}
                            </button>
                          }
                        />
                      </Field>
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
                      Passed to <span className="mono text-slate-400">bw login --apikey</span> via{" "}
                      <span className="mono text-slate-400">BW_CLIENTID</span> and{" "}
                      <span className="mono text-slate-400">BW_CLIENTSECRET</span> environment variables.
                    </p>

                    <div className="mt-auto pt-6">
                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        className="w-full"
                        loading={busy === "apikey"}
                        disabled={busy !== null}
                      >
                        {busy === "apikey" ? null : <KeyRound className="h-4 w-4" />}
                        Sign in with API key
                      </Button>
                    </div>
                  </form>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}
