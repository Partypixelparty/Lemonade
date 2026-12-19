import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";

import { springSnappy } from "../lib/motion";
import { cn } from "../lib/utils";
import { IconButton } from "./ui/controls";

interface CopyButtonProps {
  text: string | null | undefined;
  label: string;
  onCopy: (text: string, label: string) => Promise<boolean>;
  size?: "sm" | "md";
  className?: string;
  stopPropagation?: boolean;
  title?: string;
}

/**
 * Icon button that calls the Rust clipboard scrubber and morphs from a copy
 * glyph to a checkmark when the write succeeded.
 */
export function CopyButton({
  text,
  label,
  onCopy,
  size = "md",
  className,
  stopPropagation = false,
  title,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    };
  }, []);

  const handleClick = async (event: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) event.stopPropagation();
    if (!text) return;
    const ok = await onCopy(text, label);
    if (!ok) return;
    setCopied(true);
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <IconButton
      label={title ?? `Copy ${label.toLowerCase()}`}
      size={size}
      onClick={handleClick}
      disabled={!text}
      className={cn(copied && "text-emerald-300", className)}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? "check" : "copy"}
          initial={{ scale: 0.5, opacity: 0, rotate: copied ? -25 : 0 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          exit={{ scale: 0.5, opacity: 0 }}
          transition={springSnappy}
          className="flex items-center justify-center"
        >
          {copied ? (
            <Check className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} strokeWidth={2.5} />
          ) : (
            <Copy className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} />
          )}
        </motion.span>
      </AnimatePresence>
    </IconButton>
  );
}
