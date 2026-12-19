import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";

import { api, errorMessage } from "../lib/ipc";
import { scoreItem, tokenize } from "../lib/fuzzy";
import { spring } from "../lib/motion";
import { toast } from "../lib/toast";
import type {
  Category,
  ClipboardState,
  ItemType,
  Settings,
  SettingsPatch,
  VaultItem,
  VaultStatus,
  VaultView,
} from "../lib/types";
import { DetailPane } from "./DetailPane";
import { ItemDrawer } from "./ItemDrawer";
import { ItemList } from "./ItemList";
import { Sidebar } from "./Sidebar";

interface VaultShellProps {
  vault: VaultStatus;
  search: string;
  onClearSearch: () => void;
  onOpenSettings: () => void;
  onClipboardArmed: (clip: ClipboardState | null) => void;
  settings: Settings;
  onUpdateSettings: (patch: SettingsPatch) => void;
}

type DrawerState =
  | { mode: "create"; item: null; initialType: ItemType }
  | { mode: "edit"; item: VaultItem; initialType: undefined };

const CATEGORY_TITLES: Record<Category, string> = {
  all: "All items",
  favorites: "Favorites",
  login: "Logins",
  card: "Cards",
  identity: "Identities",
  note: "Secure notes",
};

const CATEGORY_TYPE: Record<Category, ItemType | null> = {
  all: null,
  favorites: null,
  login: 1,
  card: 3,
  identity: 4,
  note: 2,
};

function byFavoriteThenName(a: VaultItem, b: VaultItem): number {
  const fav = Number(b.favorite) - Number(a.favorite);
  if (fav !== 0) return fav;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
}

function matchesView(item: VaultItem, view: VaultView): boolean {
  if (view.type === "folder") {
    return item.folderId === view.folderId;
  }
  switch (view.category) {
    case "all":
      return true;
    case "favorites":
      return item.favorite;
    case "login":
      return item.type === 1;
    case "card":
      return item.type === 3;
    case "identity":
      return item.type === 4;
    case "note":
      return item.type === 2;
    default:
      return true;
  }
}

export function VaultShell({
  vault,
  search,
  onClearSearch,
  onOpenSettings,
  onClipboardArmed,
  settings,
  onUpdateSettings,
}: VaultShellProps) {
  const queryClient = useQueryClient();
  const userKey = vault.userId ?? vault.userEmail ?? "vault";
  const itemsKey = useMemo(() => ["items", userKey] as const, [userKey]);
  const foldersKey = useMemo(() => ["folders", userKey] as const, [userKey]);

  const itemsQuery = useQuery({
    queryKey: itemsKey,
    queryFn: async () => {
      const list = await api.listItems();
      return list.filter((item) => typeof item.id === "string" && item.id.length > 0);
    },
    staleTime: 15_000,
  });

  const foldersQuery = useQuery({
    queryKey: foldersKey,
    queryFn: async () => {
      const list = await api.listFolders();
      return list.filter((folder) => typeof folder.id === "string" && folder.id.length > 0);
    },
    staleTime: 60_000,
  });

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);
  const folders = useMemo(() => foldersQuery.data ?? [], [foldersQuery.data]);

  const [view, setView] = useState<VaultView>({ type: "category", category: "all" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerState | null>(null);

  const folderNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const folder of folders) {
      if (folder.name) map.set(folder.id, folder.name);
    }
    return map;
  }, [folders]);

  // If the active folder disappears after a sync, fall back to "All items".
  useEffect(() => {
    if (view.type === "folder" && foldersQuery.isSuccess) {
      const exists = folders.some((folder) => folder.id === (view as { folderId: string }).folderId);
      if (!exists) setView({ type: "category", category: "all" });
    }
  }, [folders, foldersQuery.isSuccess, view]);

  const counts = useMemo(() => {
    const result: Record<string, number> = {
      all: 0,
      favorites: 0,
      login: 0,
      card: 0,
      identity: 0,
      note: 0,
    };
    for (const item of items) {
      result.all += 1;
      if (item.favorite) result.favorites += 1;
      if (item.folderId) {
        const key = `folder:${item.folderId}`;
        result[key] = (result[key] ?? 0) + 1;
      }
      const typeKey =
        item.type === 1
          ? "login"
          : item.type === 2
            ? "note"
            : item.type === 3
              ? "card"
              : item.type === 4
                ? "identity"
                : null;
      if (typeKey) result[typeKey] += 1;
    }
    return result;
  }, [items]);

  const filtered = useMemo(() => {
    const terms = tokenize(search);
    const inView = items.filter((item) => matchesView(item, view));
    if (terms.length === 0) {
      return inView.slice().sort(byFavoriteThenName);
    }
    const scored: Array<{ item: VaultItem; score: number }> = [];
    for (const item of inView) {
      const folderName = item.folderId ? folderNames.get(item.folderId) : undefined;
      const score = scoreItem(item, terms, folderName);
      if (score == null) continue;
      scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || byFavoriteThenName(a.item, b.item));
    return scored.map((entry) => entry.item);
  }, [items, view, search, folderNames]);

  // Keep a valid selection: stay on the current item if it is still visible,
  // otherwise pick the first visible item (or nothing).
  useEffect(() => {
    setSelectedId((current) => {
      if (current && filtered.some((item) => item.id === current)) return current;
      return filtered[0]?.id ?? null;
    });
  }, [filtered]);

  const selectedItem = useMemo(() => {
    if (!selectedId) return null;
    return items.find((item) => item.id === selectedId) ?? null;
  }, [items, selectedId]);

  const copy = useCallback(
    async (text: string, label: string): Promise<boolean> => {
      try {
        const armed = await api.copySecret(text, label);
        // When auto-clear is disabled Rust returns null; clear any previous pill.
        onClipboardArmed(armed);
        if (!armed) {
          toast("info", `${label} copied`, "Clipboard auto-clear is turned off in Settings.");
        }
        return true;
      } catch (err) {
        toast("error", "Couldn’t copy to clipboard", errorMessage(err));
        return false;
      }
    },
    [onClipboardArmed],
  );

  const toggleFavorite = useCallback(
    async (item: VaultItem) => {
      if (!item.id) return;
      const optimistic: VaultItem = { ...item, favorite: !item.favorite };
      const queryKey = ["items", userKey] as const;
      const previous = queryClient.getQueryData<VaultItem[]>(queryKey);
      queryClient.setQueryData<VaultItem[]>(queryKey, (old) =>
        old?.map((entry) => (entry.id === item.id ? optimistic : entry)),
      );
      try {
        const saved = await api.toggleFavorite(item.id, !item.favorite);
        if (saved && typeof saved.id === "string" && saved.id) {
          queryClient.setQueryData<VaultItem[]>(queryKey, (old) =>
            old?.map((entry) => (entry.id === item.id ? saved : entry)),
          );
        } else {
          void queryClient.invalidateQueries({ queryKey });
        }
      } catch (err) {
        queryClient.setQueryData(queryKey, previous);
        toast("error", "Couldn’t update favorite", errorMessage(err));
      }
    },
    [queryClient, userKey],
  );

  const handleOpenUri = useCallback(async (uri: string) => {
    try {
      await api.openUri(uri);
    } catch (err) {
      toast("error", "Couldn’t open the website", errorMessage(err));
    }
  }, []);

  const handleDeleteFromDetail = useCallback(
    async (item: VaultItem) => {
      await api.deleteItem(item.id);
      queryClient.setQueryData<VaultItem[]>(itemsKey, (old) => old?.filter((entry) => entry.id !== item.id));
      setSelectedId(null);
      toast("success", "Item deleted", item.name || "Untitled item");
      void queryClient.invalidateQueries({ queryKey: itemsKey });
    },
    [itemsKey, queryClient],
  );

  const openCreate = useCallback(() => {
    const initialType: ItemType =
      view.type === "category" ? (CATEGORY_TYPE[view.category] ?? 1) : 1;
    setDrawer({ mode: "create", item: null, initialType });
  }, [view]);

  const handleSaved = useCallback(
    (saved: VaultItem, mode: "create" | "edit") => {
      const hasId = typeof saved.id === "string" && saved.id.length > 0;
      if (hasId) {
        queryClient.setQueryData<VaultItem[]>(itemsKey, (old) => {
          if (!old) return [saved];
          if (mode === "create") {
            return [saved, ...old.filter((entry) => entry.id !== saved.id)];
          }
          return old.map((entry) => (entry.id === saved.id ? saved : entry));
        });
        setSelectedId(saved.id);
      }
      setDrawer(null);
      toast(
        "success",
        mode === "create" ? "Item created" : "Item saved",
        saved.name || "Untitled item",
      );
      void queryClient.invalidateQueries({ queryKey: itemsKey });
    },
    [itemsKey, queryClient],
  );

  const handleDeletedFromDrawer = useCallback(
    (id: string) => {
      const removed = items.find((entry) => entry.id === id);
      queryClient.setQueryData<VaultItem[]>(itemsKey, (old) => old?.filter((entry) => entry.id !== id));
      setDrawer(null);
      setSelectedId(null);
      toast("success", "Item deleted", removed?.name || "Untitled item");
      void queryClient.invalidateQueries({ queryKey: itemsKey });
    },
    [items, itemsKey, queryClient],
  );

  const viewTitle =
    view.type === "category"
      ? CATEGORY_TITLES[view.category]
      : folderNames.get(view.folderId) || "Folder";

  const itemsError = itemsQuery.error ? errorMessage(itemsQuery.error) : null;

  return (
    <motion.div
      key="vault"
      initial={{ opacity: 0, scale: 0.98, filter: "blur(12px)" }}
      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.98, filter: "blur(12px)" }}
      transition={spring}
      className="relative flex min-h-0 flex-1 overflow-hidden"
    >
      <Sidebar
        view={view}
        onViewChange={setView}
        folders={folders}
        counts={counts}
        onOpenSettings={onOpenSettings}
        onCopy={copy}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <ItemList
        items={filtered}
        loading={itemsQuery.isLoading}
        error={itemsError}
        selectedId={selectedId}
        onSelect={setSelectedId}
        serverUrl={vault.serverUrl}
        showFavicons={settings.showFavicons}
        onCopy={copy}
        onToggleFavorite={(item) => void toggleFavorite(item)}
        onNew={openCreate}
        onRetry={() => void itemsQuery.refetch()}
        viewTitle={viewTitle}
        search={search}
        onClearSearch={onClearSearch}
      />

      <DetailPane
        item={selectedItem}
        itemsLoading={itemsQuery.isLoading}
        folders={folders}
        serverUrl={vault.serverUrl}
        showFavicons={settings.showFavicons}
        onEdit={(item) => setDrawer({ mode: "edit", item, initialType: undefined })}
        onDelete={handleDeleteFromDetail}
        onCopy={copy}
        onOpenUri={handleOpenUri}
        onToggleFavorite={(item) => void toggleFavorite(item)}
        onNew={openCreate}
      />

      {/* Portal keeps the fixed drawer anchored to the viewport even while the
          surrounding vault shell animates scale/filter transforms. */}
      {createPortal(
        <ItemDrawer
          open={drawer !== null}
          mode={drawer?.mode ?? "create"}
          initialType={drawer?.initialType}
          item={drawer?.item ?? null}
          folders={folders}
          onClose={() => setDrawer(null)}
          onSaved={handleSaved}
          onDeleted={handleDeletedFromDrawer}
          onCopy={copy}
        />,
        document.body,
      )}
    </motion.div>
  );
}
