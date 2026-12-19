import { useEffect, useState } from "react";
import type { RefObject } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnimatePresence, motion } from "motion/react";
import { Copy, Lock, Minus, RefreshCw, Search, Square, X } from "lucide-react";

import { cn } from "../lib/utils";
import { Logo } from "./Logo";

interface TitlebarProps {
  unlocked: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onLock: () => void;
  onSync: () => void;
  syncing: boolean;
  serverLabelText?: string | null;
}

function CaptionButton({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-10 w-[46px] items-center justify-center text-slate-400 outline-none transition-colors duration-100",
        danger
          ? "hover:bg-[#e81123] hover:text-white"
          : "hover:bg-white/[0.08] hover:text-slate-100",
      )}
    >
      {children}
    </button>
  );
}

export function Titlebar({
  unlocked,
  search,
  onSearchChange,
  searchInputRef,
  onLock,
  onSync,
  syncing,
  serverLabelText,
}: TitlebarProps) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;

    win
      .isMaximized()
      .then((value) => {
        if (!disposed) setMaximized(value);
      })
      .catch(() => {});

    win
      .onResized(() => {
        win
          .isMaximized()
          .then((value) => {
            if (!disposed) setMaximized(value);
          })
          .catch(() => {});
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
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (!unlocked) return;
        event.preventDefault();
        const input = searchInputRef.current;
        if (input) {
          input.focus();
          input.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [unlocked, searchInputRef]);

  const win = getCurrentWindow();
  const minimize = () => void win.minimize().catch(() => {});
  const toggleMaximize = () => void win.toggleMaximize().catch(() => {});
  const close = () => void win.close().catch(() => {});

  return (
    <header
      data-tauri-drag-region
      className="relative z-30 flex h-10 shrink-0 select-none items-stretch border-b border-hairline bg-[#0B0D10]/95"
    >
      {/* Brand (left spacer balances right actions so search stays centered) */}
      <div
        data-tauri-drag-region
        className="flex min-w-0 flex-1 items-center gap-2 pl-3 pr-2 lg:pl-3.5"
      >
        <span data-tauri-drag-region className="pointer-events-none flex items-center gap-2">
          <Logo className="h-[19px] w-[19px] shrink-0" />
          <span className="hidden text-[13px] font-semibold tracking-[-0.01em] text-slate-100 sm:inline">
            Lemonade
          </span>
          {serverLabelText && unlocked ? (
            <span className="ml-1 hidden rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[10px] font-medium text-slate-500 lg:inline">
              {serverLabelText}
            </span>
          ) : null}
        </span>
      </div>

      {/* Centered Search */}
      <div className="flex w-[min(380px,38vw)] min-w-[180px] shrink-0 items-center justify-center px-2" data-tauri-drag-region>
        {unlocked ? (
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (search) onSearchChange("");
                  else e.currentTarget.blur();
                }
              }}
              spellCheck={false}
              autoComplete="off"
              placeholder="Search vault…"
              aria-label="Search vault"
              className="h-7 w-full rounded-lg border border-white/[0.07] bg-white/[0.035] pl-8 pr-16 text-[12.5px] text-slate-200 outline-none transition-colors placeholder:text-slate-500 hover:border-white/[0.12] focus:border-lemon/40 focus:bg-white/[0.055] focus:ring-2 focus:ring-lemon/15"
            />
            <span className="pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    onSearchChange("");
                    searchInputRef.current?.focus();
                  }}
                  className="pointer-events-auto rounded p-0.5 text-slate-500 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <>
                  <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px text-[9.5px] font-medium text-slate-500">
                    Ctrl
                  </kbd>
                  <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px text-[9.5px] font-medium text-slate-500">
                    K
                  </kbd>
                </>
              )}
            </span>
          </div>
        ) : null}
      </div>

      {/* Actions */}
      <div className="flex min-w-0 flex-1 items-stretch justify-end" data-tauri-drag-region>
        {unlocked ? (
          <>
            <button
              type="button"
              onClick={onSync}
              disabled={syncing}
              title="Sync vault"
              aria-label="Sync vault"
              className="group flex items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-slate-400 outline-none transition-colors hover:bg-white/[0.06] hover:text-slate-100 disabled:opacity-70"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5 transition-colors",
                  syncing ? "animate-spin text-lemon" : "group-hover:text-lemon",
                )}
              />
              <span className="hidden sm:inline">{syncing ? "Syncing…" : "Sync"}</span>
            </button>
            <button
              type="button"
              onClick={onLock}
              title="Lock vault (Ctrl+L)"
              aria-label="Lock vault"
              className="group mr-1.5 flex items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-slate-400 outline-none transition-colors hover:bg-lemon/10 hover:text-lemon"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lock</span>
              <span className="hidden items-center gap-0.5 xl:inline-flex">
                <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px text-[9.5px] font-medium text-slate-500 group-hover:text-lemon/80">
                  Ctrl
                </kbd>
                <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px text-[9.5px] font-medium text-slate-500 group-hover:text-lemon/80">
                  L
                </kbd>
              </span>
            </button>
            <span className="my-2.5 w-px bg-hairline" />
          </>
        ) : null}

        <CaptionButton label={maximized ? "Restore" : "Maximize"} onClick={toggleMaximize}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={maximized ? "restore" : "max"}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{ duration: 0.1 }}
              className="flex"
            >
              {maximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
            </motion.span>
          </AnimatePresence>
        </CaptionButton>
        <CaptionButton label="Minimize" onClick={minimize}>
          <Minus className="h-3.5 w-3.5" />
        </CaptionButton>
        <CaptionButton label="Close" onClick={close} danger>
          <X className="h-4 w-4" />
        </CaptionButton>
      </div>
    </header>
  );
}
