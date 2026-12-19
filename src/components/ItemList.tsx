import { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Plus, Search, SearchX, ShieldAlert } from "lucide-react";

import type { VaultItem } from "../lib/types";
import { cn } from "../lib/utils";
import { ItemRow } from "./ItemRow";
import { Button } from "./ui/controls";

interface ItemListProps {
  items: VaultItem[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  serverUrl: string | null;
  showFavicons: boolean;
  onCopy: (text: string, label: string) => Promise<boolean>;
  onToggleFavorite: (item: VaultItem) => void;
  onNew: () => void;
  onRetry: () => void;
  viewTitle: string;
  search: string;
  onClearSearch: () => void;
}

function SkeletonRows() {
  return (
    <div className="space-y-0.5 px-1.5 py-2" aria-hidden="true">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex h-[62px] animate-pulse items-center gap-2.5 rounded-xl px-2.5">
          <div className="h-[34px] w-[34px] shrink-0 rounded-[10px] bg-white/[0.06]" />
          <div className="flex-1 space-y-2">
            <div
              className="h-2.5 rounded bg-white/[0.07]"
              style={{ width: `${38 + ((i * 17) % 34)}%` }}
            />
            <div
              className="h-2 rounded bg-white/[0.04]"
              style={{ width: `${24 + ((i * 11) % 28)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ItemList({
  items,
  loading,
  error,
  selectedId,
  onSelect,
  serverUrl,
  showFavicons,
  onCopy,
  onToggleFavorite,
  onNew,
  onRetry,
  viewTitle,
  search,
  onClearSearch,
}: ItemListProps) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 62,
    overscan: 8,
    getItemKey: (index) => items[index]?.id ?? index,
  });

  const hasSearch = search.trim().length > 0;
  const showSkeleton = loading && items.length === 0;
  const showError = !!error && items.length === 0;
  const showEmpty = !loading && !error && items.length === 0;

  return (
    <section className="flex h-full w-[272px] shrink-0 flex-col border-r border-hairline bg-[#0D1015] lg:w-[310px] xl:w-[348px]">
      {/* List header */}
      <div className="flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-hairline px-3 xl:px-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-slate-100">
              {viewTitle}
            </h2>
            <span className="shrink-0 rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-px text-[10.5px] font-medium tabular-nums text-slate-500">
              {items.length}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[10.5px] text-slate-500">
            {hasSearch ? `Filtered by “${search.trim()}”` : "Favorites first · A–Z"}
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={onNew} className="shrink-0 px-2.5 xl:px-3" title="New item">
          <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
          <span className="hidden xl:inline">New item</span>
        </Button>
      </div>

      {/* Virtualized list */}
      <div ref={parentRef} className="scroll-area relative min-h-0 flex-1">
        {showSkeleton ? (
          <SkeletonRows />
        ) : showError ? (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <p className="mt-4 text-[13px] font-medium text-slate-200">Couldn’t load your vault</p>
            <p className="mt-1 max-w-[240px] break-words text-[11.5px] leading-relaxed text-slate-500">
              {error}
            </p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : showEmpty ? (
          <div className="flex h-full flex-col items-center justify-center px-8 text-center">
            <span
              className={cn(
                "flex h-12 w-12 items-center justify-center rounded-2xl border",
                hasSearch
                  ? "border-white/[0.08] bg-white/[0.04] text-slate-400"
                  : "border-lemon/20 bg-lemon/[0.08] text-lemon",
              )}
            >
              {hasSearch ? <SearchX className="h-5 w-5" /> : <Search className="h-5 w-5" />}
            </span>
            <p className="mt-4 text-[13px] font-medium text-slate-200">
              {hasSearch ? "No matching items" : "Nothing here yet"}
            </p>
            <p className="mt-1 max-w-[236px] text-[11.5px] leading-relaxed text-slate-500">
              {hasSearch
                ? "Search looks only at names, usernames and website URLs — never passwords."
                : "Add your first item to this view. Everything is encrypted and synced by the Bitwarden CLI."}
            </p>
            {hasSearch ? (
              <button
                type="button"
                onClick={onClearSearch}
                className="mt-4 rounded-lg px-3 py-1.5 text-[12px] font-medium text-lemon transition-colors hover:bg-lemon/10"
              >
                Clear search
              </button>
            ) : (
              <Button variant="secondary" size="sm" className="mt-4" onClick={onNew}>
                <Plus className="h-3.5 w-3.5" />
                New item
              </Button>
            )}
          </div>
        ) : items.length === 0 ? null : (
          <div
            style={{
              height: `${virtualizer.getTotalSize() + 12}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {virtualizer.getVirtualItems().map((row) => {
              const item = items[row.index];
              if (!item) return null;
              return (
                <div
                  key={row.key}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${row.start + 6}px)` }}
                >
                  <ItemRow
                    item={item}
                    selected={item.id === selectedId}
                    serverUrl={serverUrl}
                    showFavicons={showFavicons}
                    onSelect={onSelect}
                    onCopy={onCopy}
                    onToggleFavorite={onToggleFavorite}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
