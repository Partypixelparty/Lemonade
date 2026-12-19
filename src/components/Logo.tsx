import { useId } from "react";

export function Logo({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`lemon-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FDE88C" />
          <stop offset="100%" stopColor="#DEA418" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#12151B" stroke="rgba(255,255,255,0.12)" />
      <ellipse cx="15.6" cy="17.8" rx="9.6" ry="7.6" transform="rotate(-18 15.6 17.8)" fill={`url(#lemon-${id})`} />
      <ellipse cx="11.6" cy="14.2" rx="3.4" ry="1.3" transform="rotate(-18 11.6 14.2)" fill="rgba(255,255,255,0.45)" />
      <path d="M22.6 8.4c2.6-.4 4.4 1.1 4.6 3.6-2.6.4-4.4-1-4.6-3.6z" fill="#4CC06E" />
      <circle cx="15.6" cy="16.9" r="2.25" fill="#0B0D10" />
      <path d="M14.35 17.8h2.5l.85 4.3h-4.2z" fill="#0B0D10" />
    </svg>
  );
}
