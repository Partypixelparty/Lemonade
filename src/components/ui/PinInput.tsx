import { useEffect, useRef } from "react";

import { cn } from "../../lib/utils";

interface PinInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (pin: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  length?: number;
  label?: string;
}

/**
 * Six-box grouped PIN input inspired by Proton Pass: displays typed digits
 * clearly in 3+3 rounded tiles with automatic focus advance, backspace stepping
 * and multi-digit paste support.
 */
export function PinInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = false,
  length = 6,
  label = "PIN code",
}: PinInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const timer = window.setTimeout(() => refs.current[0]?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [autoFocus, disabled]);

  const setAt = (index: number, char: string) => {
    const nextArr = [...digits];
    nextArr[index] = char;
    const joined = nextArr.join("").slice(0, length);
    onChange(joined);
    if (char && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
    if (char && joined.length === length && !nextArr.includes("")) {
      onComplete?.(joined);
    }
  };

  const renderBox = (index: number) => {
    const digit = digits[index];
    return (
      <input
        key={index}
        ref={(el) => {
          refs.current[index] = el;
        }}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={1}
        value={digit}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-label={`${label} digit ${index + 1}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const clean = e.target.value.replace(/\D/g, "");
          if (!clean) {
            setAt(index, "");
            return;
          }
          if (clean.length > 1) {
            const pasted = clean.slice(0, length);
            onChange(pasted);
            const focusIdx = Math.min(pasted.length, length - 1);
            refs.current[focusIdx]?.focus();
            if (pasted.length === length) onComplete?.(pasted);
            return;
          }
          setAt(index, clean);
        }}
        onKeyDown={(e) => {
          if (e.key === "Backspace") {
            e.preventDefault();
            if (digits[index]) {
              const nextArr = [...digits];
              nextArr[index] = "";
              onChange(nextArr.join(""));
            } else if (index > 0) {
              const nextArr = [...digits];
              nextArr[index - 1] = "";
              onChange(nextArr.join(""));
              refs.current[index - 1]?.focus();
            }
          } else if (e.key === "ArrowLeft" && index > 0) {
            e.preventDefault();
            refs.current[index - 1]?.focus();
          } else if (e.key === "ArrowRight" && index < length - 1) {
            e.preventDefault();
            refs.current[index + 1]?.focus();
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
          if (!pasted) return;
          onChange(pasted);
          const focusIdx = Math.min(pasted.length, length - 1);
          refs.current[focusIdx]?.focus();
          if (pasted.length === length) onComplete?.(pasted);
        }}
        className={cn(
          "mono h-12 w-10 rounded-xl border text-center text-[19px] font-semibold text-slate-50 outline-none transition-all duration-150 caret-lemon sm:w-11",
          digit
            ? "border-white/[0.22] bg-white/[0.06]"
            : "border-white/[0.10] bg-white/[0.03]",
          "hover:border-white/[0.22] focus:border-lemon/75 focus:bg-white/[0.07] focus:ring-2 focus:ring-lemon/25 disabled:opacity-50",
        )}
      />
    );
  };

  const splitAt = Math.floor(length / 2);

  return (
    <div className="flex items-center justify-center gap-3.5" role="group" aria-label={label}>
      <div className="flex items-center gap-2">
        {Array.from({ length: splitAt }, (_, i) => renderBox(i))}
      </div>
      <div className="flex items-center gap-2">
        {Array.from({ length: length - splitAt }, (_, i) => renderBox(i + splitAt))}
      </div>
    </div>
  );
}
