import { useEffect, useState } from "react";
import { CreditCard, FileText, Globe, UserRound } from "lucide-react";

import type { VaultItem } from "../lib/types";
import { faviconUrlForUri, monogram, monogramHue, primaryUri } from "../lib/utils";

interface FaviconProps {
  item: VaultItem;
  serverUrl: string | null;
  enabled?: boolean;
  size?: number;
  className?: string;
}

function Tile({
  hue,
  children,
  size,
  radius,
  className,
}: {
  hue?: number;
  children: React.ReactNode;
  size: number;
  radius: number;
  className?: string;
}) {
  const h = hue ?? 220;
  return (
    <span
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        background: `linear-gradient(145deg, hsl(${h} 55% 30%), hsl(${h} 60% 17%))`,
        boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.09), inset 0 1px 0 rgba(255,255,255,0.08)",
      }}
    >
      {children}
    </span>
  );
}

/**
 * Lazy Bitwarden-format favicon (`<iconBase>/<hostname>/icon.png`) with a
 * deterministic monogram tile fallback (or a type glyph for cards, notes and
 * identities).
 */
export function Favicon({ item, serverUrl, enabled = false, size = 34, className }: FaviconProps) {
  const uri = item.type === 1 ? primaryUri(item) : "";
  const url = enabled && item.type === 1 ? faviconUrlForUri(uri, serverUrl) : null;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const radius = Math.round(size * 0.3);

  if (item.type === 3) {
    return (
      <Tile hue={212} size={size} radius={radius} className={className}>
        <CreditCard style={{ width: size * 0.5, height: size * 0.5 }} className="text-sky-200" />
      </Tile>
    );
  }
  if (item.type === 2) {
    return (
      <Tile hue={42} size={size} radius={radius} className={className}>
        <FileText style={{ width: size * 0.48, height: size * 0.48 }} className="text-lemon-soft" />
      </Tile>
    );
  }
  if (item.type === 4) {
    return (
      <Tile hue={268} size={size} radius={radius} className={className}>
        <UserRound style={{ width: size * 0.5, height: size * 0.5 }} className="text-violet-200" />
      </Tile>
    );
  }

  if (url && !failed) {
    return (
      <span
        className={className}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          overflow: "hidden",
          background: "rgba(255,255,255,0.06)",
          boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.09)",
        }}
      >
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          style={{ width: Math.round(size * 0.62), height: Math.round(size * 0.62), objectFit: "contain" }}
        />
      </span>
    );
  }

  if (uri && !failed && url) {
    // Should not happen – reserved for future non-favicon hosts.
    return <Globe style={{ width: size, height: size }} />;
  }

  return (
    <Tile hue={monogramHue(item.name || "vault")} size={size} radius={radius} className={className}>
      <span
        style={{ fontSize: Math.round(size * 0.4), lineHeight: 1 }}
        className="font-semibold tracking-tight text-white/90"
      >
        {monogram(item.name || "?")}
      </span>
    </Tile>
  );
}
