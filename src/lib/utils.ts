import type { ItemInput, ServerRegion, VaultItem } from "./types";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/** Extracts a clean hostname from a URI-ish string ("github.com/login" -> "github.com"). */
export function hostOf(raw: string | null | undefined): string {
  if (!raw) return "";
  let value = raw.trim();
  if (!value) return "";
  try {
    const withScheme = value.includes("://") ? value : `https://${value}`;
    const url = new URL(withScheme);
    return url.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

/** Returns a URL that can be opened in the default browser. */
export function normalizeUri(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  return value.includes("://") ? value : `https://${value}`;
}

/** Base URL of the Bitwarden-compatible icon service for the configured server. */
export function iconServiceBase(serverUrl: string | null | undefined): string {
  const url = (serverUrl ?? "").toLowerCase();
  if (url.includes("bitwarden.eu")) return "https://icons.bitwarden.eu";
  if (url.includes("bitwarden.com")) return "https://icons.bitwarden.net";
  if (serverUrl && /^https?:\/\//i.test(serverUrl)) return `${serverUrl.replace(/\/+$/, "")}/icons`;
  return "https://icons.bitwarden.net";
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Bitwarden-style favicon URL: `<iconBase>/<domain>/icon.png` (null for IPs/local hosts). */
export function faviconUrlForUri(rawUri: string | null | undefined, serverUrl: string | null | undefined): string | null {
  const host = hostOf(rawUri);
  if (!host || IPV4.test(host)) return null;
  if (!host.includes(".")) return null;
  return `${iconServiceBase(serverUrl)}/${encodeURIComponent(host)}/icon.png`;
}

export function primaryUri(item: VaultItem): string {
  const uris = item.login?.uris ?? [];
  for (const u of uris) {
    if (u.uri && u.uri.trim()) return u.uri.trim();
  }
  return "";
}

export function itemSubtitle(item: VaultItem): string {
  switch (item.type) {
    case 1: {
      const username = item.login?.username?.trim();
      if (username) return username;
      const host = hostOf(primaryUri(item));
      return host || "Login";
    }
    case 2:
      return "Secure note";
    case 3: {
      const brand = item.card?.brand?.trim();
      const last4 = item.card?.number?.replace(/\s+/g, "").slice(-4);
      if (brand && last4) return `${brand} · •••• ${last4}`;
      return item.card?.cardholderName?.trim() || "Card";
    }
    case 4: {
      const full = [item.identity?.firstName, item.identity?.lastName].filter(Boolean).join(" ").trim();
      return full || item.identity?.email?.trim() || "Identity";
    }
    default:
      return "";
  }
}

export function itemTypeLabel(type: number): string {
  switch (type) {
    case 1:
      return "Login";
    case 2:
      return "Secure note";
    case 3:
      return "Card";
    case 4:
      return "Identity";
    default:
      return "Item";
  }
}

export function monogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const a = words[0][0] ?? "";
    const b = words[1][0] ?? "";
    // Prefer letters, skip emoji/symbols.
    if (/[\p{L}\p{N}]/u.test(a) && /[\p{L}\p{N}]/u.test(b)) return (a + b).toUpperCase();
  }
  const first = Array.from(clean).find((ch) => /[\p{L}\p{N}]/u.test(ch)) ?? clean[0];
  return first.toUpperCase();
}

/** Deterministic hue for the monogram tile. */
export function monogramHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "—";
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function relativeTime(iso: string | null | undefined): string {
  const d = parseDate(iso);
  if (!d) return "never";
  const diff = Date.now() - d.getTime();
  const future = diff < 0;
  const abs = Math.abs(diff);
  const min = Math.round(abs / 60000);
  if (min < 1) return future ? "in a moment" : "just now";
  if (min < 60) return future ? `in ${min}m` : `${min}m ago`;
  const hours = Math.round(min / 60);
  if (hours < 24) return future ? `in ${hours}h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return future ? `in ${days}d` : `${days}d ago`;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function regionOf(serverUrl: string | null | undefined): ServerRegion {
  const url = (serverUrl ?? "").toLowerCase();
  if (!url) return "us";
  if (url.includes("vault.bitwarden.eu") || url === "https://bitwarden.eu" || url.includes("bitwarden.eu")) return "eu";
  if (url.includes("bitwarden.com")) return "us";
  return "custom";
}

export function serverLabel(serverUrl: string | null | undefined): string {
  const region = regionOf(serverUrl);
  if (region === "us") return "bitwarden.com";
  if (region === "eu") return "bitwarden.eu";
  return hostOf(serverUrl) || serverUrl || "custom server";
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

/** Formats a TOTP code for display: `123 456` or `1234 5678`. */
export function formatTotp(code: string): string {
  const digits = code.replace(/\s+/g, "");
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  if (digits.length === 8) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  return digits;
}

/** Formats a card number in groups of 4. */
export function formatCardNumber(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\s+/g, "");
  if (!digits) return "";
  return digits.replace(/(.{4})/g, "$1 ").trim();
}

export function maskCardNumber(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\s+/g, "");
  if (!digits) return "";
  if (digits.length <= 4) return digits;
  return `•••• •••• •••• ${digits.slice(-4)}`;
}

export function itemToInput(item: VaultItem): ItemInput {
  return {
    type: item.type,
    name: item.name,
    notes: item.notes ?? "",
    favorite: item.favorite,
    folderId: item.folderId ?? null,
    organizationId: item.organizationId ?? null,
    collectionIds: item.collectionIds ?? null,
    reprompt: item.reprompt ?? 0,
    login: item.login
      ? {
          uris: (item.login.uris ?? [])
            .filter((u) => (u.uri ?? "").trim().length > 0)
            .map((u) => ({ uri: u.uri ?? "", match: u.match ?? null })),
          username: item.login.username ?? "",
          password: item.login.password ?? "",
          totp: item.login.totp ?? "",
        }
      : null,
    card: item.card
      ? {
          cardholderName: item.card.cardholderName ?? "",
          brand: item.card.brand ?? "",
          number: item.card.number ?? "",
          expMonth: item.card.expMonth ?? "",
          expYear: item.card.expYear ?? "",
          code: item.card.code ?? "",
        }
      : null,
    identity: item.identity ? { ...item.identity } : null,
    fields: (item.fields ?? []).map((f) => ({
      name: f.name ?? "",
      value: f.value ?? "",
      type: f.type,
      linkedId: f.linkedId ?? null,
    })),
  };
}
