import { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound, RefreshCw, TriangleAlert } from "lucide-react";

import { api, errorMessage } from "../lib/ipc";
import { formatTotp } from "../lib/utils";
import { CopyButton } from "./CopyButton";
import { Spinner } from "./ui/controls";

const PERIOD = 30;
const RADIUS = 15;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface TotpRingProps {
  itemId: string;
  onCopy: (text: string, label: string) => Promise<boolean>;
}

/**
 * Live 30-second TOTP display. The code itself is computed by the Bitwarden
 * CLI (`GET /object/totp/:id`) and refreshed at every period boundary; the
 * progress ring ticks locally four times per second.
 */
export function TotpRing({ itemId, onCopy }: TotpRingProps) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const fetchedKey = useRef("");
  const requestSeq = useRef(0);

  const periodIndex = Math.floor(now / 1000 / PERIOD);

  const load = useCallback(
    async (pid: number, force = false) => {
      const key = `${itemId}:${pid}`;
      if (!force && fetchedKey.current === key) return;
      fetchedKey.current = key;
      const seq = ++requestSeq.current;
      setLoading(true);
      try {
        const next = await api.getTotp(itemId);
        if (seq !== requestSeq.current) return;
        setCode(next);
        setError(null);
      } catch (err) {
        if (seq !== requestSeq.current) return;
        setError(errorMessage(err));
        if (force) setCode(null);
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
        }
      }
    },
    [itemId],
  );

  // Reset when a different item is selected (invalidating any in-flight TOTP fetch).
  useEffect(() => {
    requestSeq.current += 1;
    fetchedKey.current = "";
    setCode(null);
    setError(null);
  }, [itemId]);

  // Fetch on mount and whenever the 30 second period rolls over.
  useEffect(() => {
    void load(periodIndex);
  }, [load, periodIndex]);

  // Local clock for the progress ring.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const secondsLeft = Math.max(0, PERIOD - ((now / 1000) % PERIOD));
  const fraction = Math.min(1, secondsLeft / PERIOD);
  const low = secondsLeft <= 5;
  const mid = secondsLeft <= 10;
  const ringColor = low ? "#FB7185" : mid ? "#FBBF24" : "#F5D547";

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5">
      <div className="flex items-center gap-3">
        <div className="relative h-11 w-11 shrink-0">
          <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90" aria-hidden="true">
            <circle
              cx="18"
              cy="18"
              r={RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="2.6"
            />
            <circle
              cx="18"
              cy="18"
              r={RADIUS}
              fill="none"
              stroke={ringColor}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
              style={{ transition: "stroke-dashoffset 0.25s linear, stroke 0.3s ease" }}
            />
          </svg>
          <span
            className={`absolute inset-0 flex items-center justify-center text-[11px] font-semibold tabular-nums ${
              low ? "text-rose-300" : "text-slate-300"
            }`}
          >
            {Math.ceil(secondsLeft)}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.1em] text-slate-500">
            <KeyRound className="h-3 w-3 text-lemon/80" />
            Authenticator code
          </div>
          {error && !code ? (
            <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-rose-300">
              <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate" title={error}>
                {error}
              </span>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (code) void onCopy(code, "Authenticator code");
              }}
              title="Copy code"
              className="mt-0.5 block cursor-pointer select-all font-mono text-[21px] font-semibold leading-tight tracking-[0.12em] text-slate-50 outline-none transition-opacity hover:opacity-80"
            >
              {code ? formatTotp(code) : loading ? "••• •••" : "— — —"}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <CopyButton text={code} label="Authenticator code" onCopy={onCopy} size="md" />
          <button
            type="button"
            aria-label="Refresh code"
            title="Refresh code"
            onClick={() => {
              fetchedKey.current = "";
              void load(periodIndex, true);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100"
          >
            {loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
