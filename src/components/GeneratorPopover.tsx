import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, RefreshCw, TriangleAlert } from "lucide-react";

import { api, errorMessage } from "../lib/ipc";
import { DEFAULT_GENERATE_OPTIONS } from "../lib/types";
import type { GenerateOptions } from "../lib/types";
import { cn } from "../lib/utils";
import { CopyButton } from "./CopyButton";
import { Button, Segmented, Switch } from "./ui/controls";

interface GeneratorPopoverProps {
  onCopy: (text: string, label: string) => Promise<boolean>;
  onUse?: (value: string) => void;
  onClose?: () => void;
}

const CHARSET_KEYS = ["uppercase", "lowercase", "number", "special"] as const;
type CharsetKey = (typeof CHARSET_KEYS)[number];

const CHARSET_LABELS: Record<CharsetKey, string> = {
  uppercase: "A-Z",
  lowercase: "a-z",
  number: "0-9",
  special: "!@#",
};

const SEPARATORS: Array<{ value: string; label: string }> = [
  { value: "-", label: "Dash  -" },
  { value: ".", label: "Dot  ." },
  { value: "_", label: "Underscore  _" },
  { value: " ", label: "Space" },
  { value: "/", label: "Slash  /" },
];

function SliderRow({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-400">{label}</span>
        <span className="mono rounded-md border border-white/[0.07] bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-slate-200">
          {value}
        </span>
      </div>
      <input
        type="range"
        className="slider w-full"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className={cn("text-[12px]", disabled ? "text-slate-500" : "text-slate-300")}>{label}</span>
      <Switch checked={checked} disabled={disabled} onChange={onChange} label={label} />
    </div>
  );
}

export function GeneratorPopover({ onCopy, onUse, onClose }: GeneratorPopoverProps) {
  const [options, setOptions] = useState<GenerateOptions>({ ...DEFAULT_GENERATE_OPTIONS });
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const generate = useCallback(async (next: GenerateOptions, force = false) => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    if (force) setSecret("");
    try {
      const value = await api.generateSecret(next);
      if (id === requestId.current) setSecret(value);
    } catch (err) {
      if (id === requestId.current) {
        setError(errorMessage(err));
        setSecret("");
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void generate(options);
    }, 70);
    return () => window.clearTimeout(timer);
  }, [options, generate]);

  const toggleCharset = (key: CharsetKey) => {
    setOptions((prev) => {
      if (prev[key] && CHARSET_KEYS.filter((k) => prev[k]).length === 1) {
        // Keep at least one character set enabled.
        return prev;
      }
      return { ...prev, [key]: !prev[key] };
    });
  };

  const isPassphrase = options.kind === "passphrase";

  return (
    <div className="w-[304px]">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="text-[13px] font-semibold tracking-[-0.01em] text-slate-100">Password generator</p>
          <p className="text-[10.5px] text-slate-500">Powered by the bundled bw CLI</p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
          >
            Done
          </button>
        ) : null}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-lemon/20 bg-[#0C0E12] p-3">
        <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-lemon/50 to-transparent" />
        {error ? (
          <div className="flex min-h-[44px] items-center gap-2 text-[11.5px] leading-4 text-rose-300">
            <TriangleAlert className="h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
        ) : (
          <motion.p
            initial={{ opacity: 0, filter: "blur(4px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            transition={{ duration: 0.16 }}
            className="mono min-h-[44px] select-all break-words pr-8 text-[13.5px] leading-[1.45] text-lemon-soft"
          >
            {secret || (loading ? "Generating…" : "…")}
          </motion.p>
        )}
        <div className="absolute right-1.5 top-1.5">
          <CopyButton
            text={secret}
            label={isPassphrase ? "Passphrase" : "Password"}
            onCopy={onCopy}
            size="sm"
          />
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <Segmented<GenerateOptions["kind"]>
          value={options.kind}
          onChange={(kind) => setOptions((prev) => ({ ...prev, kind }))}
          options={[
            { value: "password", label: "Password" },
            { value: "passphrase", label: "Passphrase" },
          ]}
          className="flex-1 [&>button]:flex-1"
          size="sm"
        />
        <button
          type="button"
          onClick={() => void generate(options, true)}
          title="Generate another"
          aria-label="Generate another"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-slate-300 transition-colors hover:border-white/[0.14] hover:bg-white/[0.07] hover:text-white"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
        </button>
      </div>

      {isPassphrase ? (
        <div className="mt-4 space-y-3.5">
          <SliderRow
            label="Words"
            value={options.words}
            min={3}
            max={8}
            onChange={(words) => setOptions((prev) => ({ ...prev, words }))}
          />
          <div>
            <label className="label" htmlFor="gen-separator">
              Separator
            </label>
            <select
              id="gen-separator"
              value={options.separator}
              onChange={(e) => setOptions((prev) => ({ ...prev, separator: e.target.value }))}
              className="field h-8 appearance-none bg-panel2 pr-8 text-[12px]"
            >
              {SEPARATORS.map((s) => (
                <option key={s.label} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <ToggleRow
              label="Capitalize words"
              checked={options.capitalize}
              onChange={(capitalize) => setOptions((prev) => ({ ...prev, capitalize }))}
            />
            <ToggleRow
              label="Include a number"
              checked={options.includeNumber}
              onChange={(includeNumber) => setOptions((prev) => ({ ...prev, includeNumber }))}
            />
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-3.5">
          <SliderRow
            label="Length"
            value={options.length}
            min={8}
            max={64}
            onChange={(length) => setOptions((prev) => ({ ...prev, length }))}
          />
          <div>
            <span className="label">Character sets</span>
            <div className="grid grid-cols-4 gap-1.5">
              {CHARSET_KEYS.map((key) => {
                const active = options[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleCharset(key)}
                    aria-pressed={active}
                    className={cn(
                      "mono h-8 rounded-lg border text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lemon/40",
                      active
                        ? "border-lemon/40 bg-lemon/10 text-lemon"
                        : "border-white/[0.07] bg-white/[0.025] text-slate-500 hover:text-slate-300",
                    )}
                  >
                    {CHARSET_LABELS[key]}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {onUse ? (
        <Button
          variant="subtle"
          size="sm"
          className="mt-4 w-full"
          disabled={!secret || loading}
          onClick={() => {
            if (secret) onUse(secret);
          }}
        >
          Use this {isPassphrase ? "passphrase" : "password"}
          <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      ) : null}
    </div>
  );
}
