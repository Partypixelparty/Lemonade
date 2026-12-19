import { forwardRef, useId } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { motion } from "motion/react";
import { Loader2 } from "lucide-react";

import { spring } from "../../lib/motion";
import { cn } from "../../lib/utils";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("animate-spin", className ?? "h-4 w-4")} />;
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "subtle";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-lemon font-semibold text-[#1A1503] shadow-[0_10px_28px_-12px_rgba(245,213,71,0.65)] hover:bg-lemon-soft",
  secondary:
    "border border-white/[0.08] bg-white/[0.04] text-slate-200 hover:border-white/[0.14] hover:bg-white/[0.08] hover:text-white",
  ghost: "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100",
  danger: "bg-rose-500/90 font-medium text-white hover:bg-rose-500",
  subtle: "bg-lemon/10 font-medium text-lemon hover:bg-lemon/[0.16]",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-[12.5px]",
  md: "h-9 gap-2 rounded-lg px-4 text-[13px]",
  lg: "h-11 gap-2 rounded-xl px-5 text-sm",
  icon: "h-8 w-8 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-lemon/50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  tone?: "default" | "danger" | "accent";
  size?: "sm" | "md";
}

export function IconButton({
  label,
  tone = "default",
  size = "md",
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-lemon/50 disabled:cursor-not-allowed disabled:opacity-40",
        size === "md" ? "h-8 w-8" : "h-7 w-7",
        tone === "default" && "text-slate-400 hover:bg-white/[0.07] hover:text-slate-100",
        tone === "accent" && "text-lemon hover:bg-lemon/10 hover:text-lemon-soft",
        tone === "danger" && "text-rose-400 hover:bg-rose-500/15 hover:text-rose-300",
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  leading?: ReactNode;
  trailing?: ReactNode;
  invalid?: boolean;
  wrapperClassName?: string;
}

export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { leading, trailing, invalid, className, wrapperClassName, ...rest },
  ref,
) {
  return (
    <div className={cn("relative", wrapperClassName)}>
      {leading ? (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">{leading}</span>
      ) : null}
      <input
        ref={ref}
        {...rest}
        className={cn(
          "field h-9",
          leading ? "pl-9" : null,
          trailing ? "pr-10" : null,
          invalid && "border-rose-500/50 focus:border-rose-500/60 focus:ring-rose-500/15",
          className,
        )}
      />
      {trailing ? <span className="absolute right-1 top-1/2 -translate-y-1/2">{trailing}</span> : null}
    </div>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function TextArea({ className, ...rest }, ref) {
    return <textarea ref={ref} {...rest} className={cn("field min-h-[92px] resize-y leading-relaxed", className)} />;
  },
);

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {children}
      {hint ? <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border px-[3px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-lemon/50 disabled:cursor-not-allowed disabled:opacity-40",
        checked ? "border-lemon/60 bg-lemon/80" : "border-white/10 bg-white/[0.06]",
      )}
    >
      {/* Animate `x` only: Motion owns `transform`, so Tailwind translate classes would be overwritten. */}
      <motion.span
        initial={false}
        animate={{ x: checked ? 20 : 0 }}
        transition={spring}
        className={cn(
          "block h-4 w-4 rounded-full shadow-[0_1px_4px_rgba(0,0,0,0.5)] transition-colors duration-200",
          checked ? "bg-[#141102]" : "bg-slate-300",
        )}
      />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
  size = "md",
  fullWidth = false,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
  fullWidth?: boolean;
}) {
  const layoutId = useId();
  return (
    <div
      className={cn(
        "rounded-lg border border-white/[0.07] bg-white/[0.03] p-0.5",
        fullWidth ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative rounded-[7px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-lemon/40",
              fullWidth && "flex-1",
              size === "md" ? "px-3 py-1.5 text-[12.5px]" : "px-2.5 py-1 text-[11.5px]",
              active ? "text-slate-100" : "text-slate-500 hover:text-slate-300",
            )}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                transition={spring}
                className="absolute inset-0 rounded-[7px] bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]"
              />
            ) : null}
            <span className="relative z-10 flex items-center justify-center gap-1.5">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}
