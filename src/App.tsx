import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence } from "motion/react";
import { RefreshCw, ShieldAlert } from "lucide-react";

import { api, errorMessage } from "./lib/ipc";
import { toast } from "./lib/toast";
import { DEFAULT_SETTINGS } from "./lib/types";
import type {
  HelloStatus,
  Settings,
  SettingsPatch,
  VaultStatus,
  Versions,
} from "./lib/types";
import { serverLabel } from "./lib/utils";
import { useClipboardEvents } from "./hooks/useClipboardEvents";
import { useIdleLock } from "./hooks/useIdleLock";
import { LockScreen } from "./components/LockScreen";
import { Logo } from "./components/Logo";
import { Onboarding } from "./components/Onboarding";
import { SettingsModal } from "./components/SettingsModal";
import { Titlebar } from "./components/Titlebar";
import { ToastHost } from "./components/ToastHost";
import { VaultShell } from "./components/VaultShell";
import { Button } from "./components/ui/controls";

type Phase = "loading" | "ready" | "error";

function lockReasonDescription(reason: string): string {
  switch (reason) {
    case "idle":
      return "The vault was idle and locked itself automatically.";
    case "minimize":
      return "The window was minimized, so the vault locked.";
    case "session-lock":
      return "Windows was locked, so the vault locked.";
    case "suspend":
      return "The PC went to sleep, so the vault locked.";
    default:
      return "Unlock with your master password or Windows Hello.";
  }
}

function BootSplash() {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-radial-hero">
      <div className="pointer-events-none absolute left-1/2 top-[-220px] h-[460px] w-[760px] -translate-x-1/2 rounded-full bg-lemon/[0.08] blur-[120px]" />
      <div className="relative">
        <div className="absolute inset-0 -m-3 animate-pulse rounded-[26px] bg-lemon/15 blur-2xl" />
        <Logo className="relative h-16 w-16 animate-pulse" />
      </div>
      <p className="relative mt-6 text-[13px] font-medium tracking-[-0.005em] text-slate-200">
        Opening your vault…
      </p>
      <p className="relative mt-1.5 text-[11.5px] text-slate-500">
        Starting the bundled Bitwarden CLI sidecar
      </p>
    </div>
  );
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center bg-radial-hero px-8">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/25 bg-rose-500/10 text-rose-300">
        <ShieldAlert className="h-6 w-6" />
      </span>
      <h1 className="mt-5 text-[18px] font-semibold tracking-[-0.02em] text-slate-50">
        Lemonade couldn’t start
      </h1>
      <p className="mt-2 max-w-[420px] break-words text-center text-[12.5px] leading-relaxed text-slate-400">
        {message}
      </p>
      <Button variant="primary" size="md" className="mt-6" onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" />
        Try again
      </Button>
      <p className="mt-4 max-w-[420px] text-center text-[11px] leading-relaxed text-slate-600">
        Make sure the bundled <span className="mono">bw</span> sidecar is intact and that{" "}
        <span className="mono">%APPDATA%\Lemonade</span> is writable.
      </p>
    </div>
  );
}

export default function App() {
  const queryClient = useQueryClient();

  const [phase, setPhase] = useState<Phase>("loading");
  const [bootError, setBootError] = useState<string | null>(null);
  const [vault, setVault] = useState<VaultStatus | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [hello, setHello] = useState<HelloStatus>({
    available: false,
    enabled: false,
    hasCredential: false,
    reason: null,
  });
  const [versions, setVersions] = useState<Versions>({ app: "1.0.0", bw: null, tauri: "2" });
  const [dataDir, setDataDir] = useState("");
  const [search, setSearch] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const bootSeq = useRef(0);
  const { clip, setClip } = useClipboardEvents();

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  const boot = useCallback(async () => {
    const seq = ++bootSeq.current;
    setPhase("loading");
    setBootError(null);
    try {
      const data = await api.bootstrap();
      if (seq !== bootSeq.current) return;
      setVault(data.vault);
      setSettings(data.settings);
      setHello(data.hello);
      setVersions(data.versions);
      setDataDir(data.dataDir);
      setPhase("ready");
    } catch (err) {
      if (seq !== bootSeq.current) return;
      setBootError(errorMessage(err));
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const refreshHello = useCallback(async () => {
    try {
      const next = await api.helloStatus();
      setHello(next);
    } catch {
      // Non-fatal: the lock screen falls back to the master password.
    }
  }, []);

  // The bundled CLI version is resolved in the background by Rust right after
  // startup, so refresh versions once shortly after boot completes.
  useEffect(() => {
    if (phase !== "ready") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .bootstrap()
        .then((data) => {
          if (cancelled) return;
          setVersions(data.versions);
          setHello(data.hello);
        })
        .catch(() => {});
    }, 1400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [phase]);

  // -------------------------------------------------------------------------
  // Locking
  // -------------------------------------------------------------------------

  const triggerLock = useCallback(async (reason: string): Promise<boolean> => {
    try {
      const status = await api.lock(reason);
      setVault(status);
      return true;
    } catch (err) {
      toast("error", "Couldn’t lock the vault", errorMessage(err));
      return false;
    }
  }, []);

  // Rust emits `vault:locked` for manual, idle and system-triggered locks.
  // Purge every cached secret from the query cache and UI state here.
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    listen<{ reason: string }>("vault:locked", (event) => {
      if (disposed) return;
      const reason = event.payload?.reason ?? "manual";
      queryClient.clear();
      setSearch("");
      setSettingsOpen(false);
      setClip(null);
      setVault((prev) => (prev ? { ...prev, status: "locked" } : prev));
      if (reason !== "shutdown") {
        toast("info", "Vault locked", lockReasonDescription(reason), 3200);
      }
    })
      .then((off) => {
        if (disposed) off();
        else unlisten = off;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [queryClient, setClip]);

  const unlocked = phase === "ready" && vault?.status === "unlocked";

  // Optimistic settings update serialized through a queue so rapid toggles
  // cannot resolve out of order or overwrite newer values.
  const settingsQueueRef = useRef(Promise.resolve());
  const handleUpdateSettings = useCallback((patch: SettingsPatch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    settingsQueueRef.current = settingsQueueRef.current.then(async () => {
      try {
        const saved = await api.updateSettings(patch);
        setSettings(saved);
      } catch (err) {
        toast("error", "Couldn’t save setting", errorMessage(err));
        try {
          const fresh = await api.getSettings();
          setSettings(fresh);
        } catch {
          // ignore
        }
      }
    });
  }, []);

  useIdleLock(unlocked, settings.autoLockMinutes, () => triggerLock("idle"));

  useEffect(() => {
    if (!unlocked) return;
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "l"
      ) {
        event.preventDefault();
        void triggerLock("manual");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unlocked, triggerLock]);

  // -------------------------------------------------------------------------
  // Auth transitions
  // -------------------------------------------------------------------------

  const handleUnlocked = useCallback(
    (status: VaultStatus) => {
      setVault(status);
      setSearch("");
      void refreshHello();
    },
    [refreshHello],
  );

  const handleOnboardingStatus = useCallback(
    (status: VaultStatus) => {
      setVault(status);
      if (status.status === "locked") void refreshHello();
    },
    [refreshHello],
  );

  const handleUnauthenticated = useCallback(() => {
    queryClient.clear();
    setSearch("");
    setSettingsOpen(false);
    setClip(null);
    setVault((prev) => (prev ? { ...prev, status: "unauthenticated" } : prev));
    void refreshHello();
  }, [queryClient, refreshHello, setClip]);

  const handleLogout = useCallback(async () => {
    const status = await api.logout();
    queryClient.clear();
    setSearch("");
    setSettingsOpen(false);
    setClip(null);
    setVault(status);
    void refreshHello();
    toast(
      "success",
      "Signed out",
      "Local session cleared. Your encrypted vault stays safe on the server.",
    );
  }, [queryClient, refreshHello, setClip]);

  // -------------------------------------------------------------------------
  // Sync + clipboard
  // -------------------------------------------------------------------------

  const handleSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const status = await api.sync();
      setVault(status);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["items"] }),
        queryClient.invalidateQueries({ queryKey: ["folders"] }),
      ]);
      toast("success", "Vault synced", "Everything is up to date.");
    } catch (err) {
      toast("error", "Sync failed", errorMessage(err));
    } finally {
      setSyncing(false);
    }
  }, [queryClient, syncing]);

  const handleClearClipboard = useCallback(() => {
    api
      .clearClipboard()
      .then(() => setClip(null))
      .catch((err) => toast("error", "Couldn’t clear the clipboard", errorMessage(err)));
  }, [setClip]);

  const handleClearSearch = useCallback(() => {
    setSearch("");
    searchInputRef.current?.focus();
  }, []);

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-base font-sans text-slate-200 antialiased selection:bg-lemon/25 selection:text-white">
      <Titlebar
        unlocked={unlocked}
        search={search}
        onSearchChange={setSearch}
        searchInputRef={searchInputRef}
        onLock={() => void triggerLock("manual")}
        onSync={() => void handleSync()}
        syncing={syncing}
        serverLabelText={unlocked && vault ? serverLabel(vault.serverUrl) : null}
      />

      <main className="relative flex min-h-0 flex-1 flex-col">
        {phase === "loading" ? (
          <BootSplash />
        ) : phase === "error" ? (
          <BootError message={bootError ?? "Unknown startup error."} onRetry={() => void boot()} />
        ) : vault ? (
          <AnimatePresence mode="wait" initial={false}>
            {vault.status === "unauthenticated" ? (
              <Onboarding
                key="onboarding"
                vault={vault}
                versions={versions}
                onStatusChange={handleOnboardingStatus}
              />
            ) : vault.status === "locked" ? (
              <LockScreen
                key="lock"
                vault={vault}
                settings={settings}
                hello={hello}
                onUnlocked={handleUnlocked}
                onUnauthenticated={handleUnauthenticated}
                onLogout={handleLogout}
                onRefreshHello={refreshHello}
              />
            ) : (
              <VaultShell
                key="vault"
                vault={vault}
                search={search}
                onClearSearch={handleClearSearch}
                onOpenSettings={() => setSettingsOpen(true)}
                onClipboardArmed={setClip}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
              />
            )}
          </AnimatePresence>
        ) : null}
      </main>

      <ToastHost clip={clip} onClearClipboard={handleClearClipboard} />

      {vault ? (
        <SettingsModal
          open={settingsOpen && vault.status === "unlocked"}
          onClose={() => setSettingsOpen(false)}
          settings={settings}
          hello={hello}
          versions={versions}
          dataDir={dataDir}
          serverUrl={vault.serverUrl}
          onSettingsChange={setSettings}
          onHelloChange={setHello}
          onLogout={handleLogout}
        />
      ) : null}
    </div>
  );
}
