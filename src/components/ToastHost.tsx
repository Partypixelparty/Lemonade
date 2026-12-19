import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CircleAlert, CircleCheck, ClipboardCheck, Info, TriangleAlert, X } from "lucide-react";

import { spring, springSnappy } from "../lib/motion";
import { toastStore, useToasts } from "../lib/toast";
import type { ToastItem } from "../lib/toast";
import type { ClipboardState } from "../lib/types";
import { cn } from "../lib/utils";

function ToastCard({ item }: { item: ToastItem }) {
  useEffect(() => {
    const timer = window.setTimeout(() => toastStore.dismiss(item.id), item.duration);
    return () => window.clearTimeout(timer);
  }, [item.id, item.duration]);

  const icon =
    item.kind === "success" ? (
      <CircleCheck className="h-[18px] w-[18px] text-emerald-300" />
    ) : item.kind === "error" ? (
      <CircleAlert className="h-[18px] w-[18px] text-rose-300" />
    ) : item.kind === "warning" ? (
      <TriangleAlert className="h-[18px] w-[18px] text-amber-300" />
    ) : (
      <Info className="h-[18px] w-[18px] text-lemon" />
    );

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 18, scale: 0.94 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 28, scale: 0.94 }}
      transition={spring}
      className={cn(
        "pointer-events-auto flex w-[340px] items-start gap-2.5 rounded-xl border bg-panel/95 p-3 pr-2 shadow-popover backdrop-blur-xl",
        item.kind === "error"
          ? "border-rose-500/25"
          : item.kind === "success"
            ? "border-emerald-400/20"
            : item.kind === "warning"
              ? "border-amber-400/25"
              : "border-white/[0.08]",
      )}
      role="status"
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-medium leading-5 text-slate-100">{item.title}</p>
        {item.description ? (
          <p className="mt-0.5 break-words text-[11.5px] leading-4 text-slate-400">{item.description}</p>
        ) : null}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => toastStore.dismiss(item.id)}
        className="rounded-md p-1 text-slate-500 transition-colors hover:bg-white/[0.07] hover:text-slate-200"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </motion.div>
  );
}

function ClipboardPill({
  clip,
  onClearClipboard,
}: {
  clip: ClipboardState;
  onClearClipboard: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, [clip.expiresAt, clip.ttlSeconds, clip.label]);

  const remainingMs = Math.max(0, clip.expiresAt - now);
  const remaining = Math.ceil(remainingMs / 1000);
  const ratio = clip.ttlSeconds > 0 ? Math.min(1, remainingMs / (clip.ttlSeconds * 1000)) : 0;
  const urgent = remaining <= 5;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.95 }}
      transition={spring}
      className="pointer-events-auto relative w-[340px] overflow-hidden rounded-xl border border-lemon/25 bg-[#151712]/95 shadow-popover backdrop-blur-xl"
    >
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lemon/[0.12] text-lemon">
          <ClipboardCheck className="h-4 w-4" />
          <motion.span
            className="absolute inset-0 rounded-lg border border-lemon/40"
            animate={{ opacity: [0.7, 0.15, 0.7], scale: [1, 1.08, 1] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-medium text-slate-100">
            {clip.label} copied to clipboard
          </p>
          <p className="text-[11px] text-slate-400">
            {remaining > 0 ? "Auto-clears in " : "Clearing clipboard…"}
            {remaining > 0 ? (
              <span className={cn("mono tabular-nums", urgent ? "text-rose-300" : "text-lemon")}>
                {remaining}s
              </span>
            ) : null}
          </p>
        </div>
        <button
          type="button"
          onClick={onClearClipboard}
          className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-white"
        >
          Clear now
        </button>
      </div>
      <motion.div
        className={cn("absolute bottom-0 left-0 h-[2px]", urgent ? "bg-rose-400" : "bg-lemon")}
        animate={{ width: `${Math.round(ratio * 100)}%` }}
        transition={springSnappy}
      />
    </motion.div>
  );
}

export function ToastHost({
  clip,
  onClearClipboard,
}: {
  clip: ClipboardState | null;
  onClearClipboard: () => void;
}) {
  const toasts = useToasts();

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[340px] flex-col items-end gap-2">
      <AnimatePresence initial={false}>
        {clip ? <ClipboardPill key="clip-pill" clip={clip} onClearClipboard={onClearClipboard} /> : null}
      </AnimatePresence>
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <ToastCard key={t.id} item={t} />
        ))}
      </AnimatePresence>
    </div>
  );
}
