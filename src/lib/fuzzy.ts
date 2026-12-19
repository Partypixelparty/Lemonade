import type { VaultItem } from "./types";

/**
 * Lightweight fuzzy matcher tuned for instant client-side vault filtering.
 * Returns a score (higher is better) or `null` when `query` is not a
 * subsequence of `text`.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 0;
  if (!t) return null;

  if (t === q) return 1200;
  const idx = t.indexOf(q);
  if (idx === 0) return 800 - Math.min(t.length, 80) * 0.5;
  if (idx > 0) {
    const boundary = /[\s._\-/@:]/.test(t[idx - 1] ?? "") ? 120 : 0;
    return 560 - Math.min(idx, 60) * 1.5 + boundary;
  }

  // Subsequence scoring with bonuses for consecutive characters and word starts.
  let qi = 0;
  let score = 0;
  let streak = 0;
  let firstIndex = -1;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (firstIndex < 0) firstIndex = ti;
      const prev = ti > 0 ? t[ti - 1] : "";
      const boundary = ti === 0 || /[\s._\-/@:]/.test(prev);
      streak += 1;
      score += 12 + streak * 5 + (boundary ? 16 : 0);
      qi += 1;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) return null;
  return Math.max(1, score - firstIndex * 0.6 - Math.min(t.length - q.length, 80) * 0.05);
}

/**
 * Scores an item against a whitespace separated query. Only searches
 * name, username and URIs (plus optional folder name). Passwords, TOTP
 * secrets and notes are intentionally never indexed.
 */
export function scoreItem(item: VaultItem, terms: string[], folderName?: string): number | null {
  if (terms.length === 0) return 0;
  let total = 0;
  for (const term of terms) {
    const candidates: Array<[string, number]> = [[item.name, 1]];
    const username = item.login?.username;
    if (username) candidates.push([username, 0.85]);
    for (const uri of item.login?.uris ?? []) {
      if (uri.uri) candidates.push([uri.uri, 0.75]);
    }
    if (folderName) candidates.push([folderName, 0.45]);

    let best: number | null = null;
    for (const [text, weight] of candidates) {
      const s = fuzzyScore(term, text);
      if (s == null) continue;
      const weighted = s * weight;
      if (best == null || weighted > best) best = weighted;
    }
    if (best == null) return null;
    total += best;
  }
  return total;
}

export function tokenize(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}
