import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CreditCard,
  Dices,
  Folder,
  FolderOpen,
  IdCard,
  KeyRound,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Settings as SettingsIcon,
  SlidersHorizontal,
  Star,
  StickyNote,
} from "lucide-react";

import { spring } from "../lib/motion";
import type { Category, Folder as FolderType, Settings, SettingsPatch, VaultView } from "../lib/types";
import { cn } from "../lib/utils";
import { GeneratorPopover } from "./GeneratorPopover";
import { Switch } from "./ui/controls";

interface SidebarProps {
  view: VaultView;
  onViewChange: (view: VaultView) => void;
  folders: FolderType[];
  counts: Record<string, number>;
  settings: Settings;
  onUpdateSettings: (patch: SettingsPatch) => void;
  onOpenSettings: () => void;
  onCopy: (text: string, label: string) => Promise<boolean>;
}

const CATEGORY_NAV: Array<{
  category: Category;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { category: "all", label: "All items", icon: LayoutGrid },
  { category: "favorites", label: "Favorites", icon: Star },
  { category: "login", label: "Logins", icon: KeyRound },
  { category: "card", label: "Cards", icon: CreditCard },
  { category: "identity", label: "Identities", icon: IdCard },
  { category: "note", label: "Notes", icon: StickyNote },
];

function isActive(view: VaultView, category: Category): boolean {
  return view.type === "category" && view.category === category;
}

function NavItem({
  active,
  compact,
  icon: Icon,
  label,
  count,
  onClick,
  accent,
}: {
  active: boolean;
  compact: boolean;
  icon: typeof LayoutGrid;
  label: string;
  count?: number;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-[32px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-lemon/40",
        compact ? "justify-center" : "justify-start",
        active ? "text-white" : "text-slate-400 hover:bg-white/[0.035] hover:text-slate-200",
      )}
    >
      {active ? (
        <motion.span
          layoutId="sidebar-pill"
          transition={spring}
          className="absolute inset-0 rounded-lg border border-white/[0.06] bg-white/[0.075] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        />
      ) : null}
      <Icon
        className={cn(
          "relative z-10 h-[15px] w-[15px] shrink-0",
          active ? (accent ? "text-lemon" : "text-lemon") : "text-slate-500",
        )}
        strokeWidth={active ? 2.2 : 1.9}
      />
      <span className={cn("relative z-10 truncate", compact && "hidden", active && "font-medium")}>{label}</span>
      {typeof count === "number" && !compact ? (
        <span
          className={cn(
            "relative z-10 ml-auto rounded-md px-1.5 py-px text-[10.5px] font-medium tabular-nums",
            active ? "bg-white/[0.08] text-slate-200" : "text-slate-500",
          )}
        >
          {count}
        </span>
      ) : null}
    </button>
  );
}

export function Sidebar({
  view,
  onViewChange,
  folders,
  counts,
  settings,
  onUpdateSettings,
  onOpenSettings,
  onCopy,
}: SidebarProps) {
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const compact = settings.compactSidebar;
  const showFavorites = settings.showFavorites;
  const showTypes = settings.showTypes;
  const showFolders = settings.showFolders;

  useEffect(() => {
    if (!generatorOpen && !customizeOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGeneratorOpen(false);
        setCustomizeOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [generatorOpen, customizeOpen]);

  const general = CATEGORY_NAV.filter(
    (n) => n.category === "all" || (showFavorites && n.category === "favorites"),
  );
  const types = CATEGORY_NAV.filter((n) => n.category !== "all" && n.category !== "favorites");

  return (
    <aside
      className={cn(
        "relative z-40 flex h-full shrink-0 flex-col border-r border-hairline bg-[#0C0F14] transition-[width] duration-200 ease-out",
        compact ? "w-[68px]" : "w-[228px]",
      )}
    >
      <nav className="scroll-area min-h-0 flex-1 px-2.5 pb-3 pt-3.5">
        <div className="space-y-0.5">
          {general.map((entry) => (
            <NavItem
              key={entry.category}
              compact={compact}
              active={isActive(view, entry.category)}
              icon={entry.icon}
              label={entry.label}
              count={counts[entry.category] ?? 0}
              onClick={() => onViewChange({ type: "category", category: entry.category })}
            />
          ))}
        </div>

        {showTypes ? (
          <>
            <div className="mx-2 my-4 h-px bg-hairline" />
            {!compact ? (
              <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600">
                Types
              </p>
            ) : null}
            <div className="space-y-0.5">
              {types.map((entry) => (
                <NavItem
                  key={entry.category}
                  compact={compact}
                  active={isActive(view, entry.category)}
                  icon={entry.icon}
                  label={entry.label}
                  count={counts[entry.category] ?? 0}
                  onClick={() => onViewChange({ type: "category", category: entry.category })}
                />
              ))}
            </div>
          </>
        ) : null}

        {showFolders ? (
          <>
            <div className="mx-2 my-4 h-px bg-hairline" />
            {!compact ? (
              <p className="mb-2 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600">
                Folders
              </p>
            ) : null}
            {folders.length === 0 ? (
              !compact ? (
                <p className="px-2.5 py-1 text-[11.5px] leading-relaxed text-slate-600">
                  No folders in your vault yet.
                </p>
              ) : null
            ) : (
              <div className="space-y-0.5">
                {folders.map((folder) => {
                  const folderId = folder.id ?? "";
                  const active = view.type === "folder" && view.folderId === folderId;
                  return (
                    <NavItem
                      key={folderId}
                      compact={compact}
                      active={active}
                      icon={active ? FolderOpen : Folder}
                      label={folder.name || "Untitled folder"}
                      count={counts[`folder:${folderId}`] ?? 0}
                      onClick={() => onViewChange({ type: "folder", folderId })}
                    />
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </nav>

      <div className="relative shrink-0 border-t border-hairline p-2.5">
        <button
          type="button"
          onClick={() => {
            setCustomizeOpen(false);
            setGeneratorOpen((v) => !v);
          }}
          title="Password generator (bw)"
          aria-expanded={generatorOpen}
          className={cn(
            "relative flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-lemon/40",
            compact ? "justify-center" : "justify-start",
            generatorOpen
              ? "bg-lemon/10 text-lemon"
              : "text-slate-300 hover:bg-white/[0.05] hover:text-white",
          )}
        >
          <Dices className={cn("h-[15px] w-[15px] shrink-0", generatorOpen ? "text-lemon" : "text-slate-500")} />
          {!compact ? <span className="font-medium">Generator</span> : null}
          {!compact ? (
            <span className="ml-auto rounded-md border border-white/[0.07] bg-white/[0.03] px-1.5 py-px text-[9.5px] font-medium text-slate-500">
              bw
            </span>
          ) : null}
        </button>

        <button
          title="Settings"
          type="button"
          onClick={onOpenSettings}
          className={cn(
            "mt-0.5 flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] text-slate-300 outline-none transition-colors duration-150 hover:bg-white/[0.05] hover:text-white focus-visible:ring-2 focus-visible:ring-lemon/40",
            compact ? "justify-center" : "justify-start",
          )}
        >
          <SettingsIcon className="h-[15px] w-[15px] shrink-0 text-slate-500" />
          {!compact ? <span className="font-medium">Settings</span> : null}
        </button>

        <div className={cn("mt-1 flex items-center gap-1 border-t border-hairline pt-1.5", compact && "flex-col")}>
          <button
            type="button"
            onClick={() => {
              setGeneratorOpen(false);
              setCustomizeOpen((v) => !v);
            }}
            title="Customize sidebar"
            aria-expanded={customizeOpen}
            className={cn(
              "flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-lemon/40",
              compact && "w-full",
              customizeOpen
                ? "bg-white/[0.08] text-slate-100"
                : "text-slate-500 hover:bg-white/[0.05] hover:text-slate-300",
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
            {!compact ? <span>Customize</span> : null}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ compactSidebar: !compact })}
            title={compact ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            className={cn(
              "flex h-7 items-center justify-center rounded-lg px-2 text-slate-500 outline-none transition-colors hover:bg-white/[0.05] hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-lemon/40",
              compact && "w-full",
            )}
          >
            {compact ? <PanelLeftOpen className="h-3.5 w-3.5" /> : <PanelLeftClose className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* Customize sidebar popover */}
        <AnimatePresence>
          {customizeOpen ? (
            <>
              <motion.div
                key="customize-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="fixed inset-0 z-40 bg-black/40"
                onClick={() => setCustomizeOpen(false)}
              />
              <motion.div
                key="customize-popover"
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={spring}
                className="absolute bottom-[56px] left-[12px] z-50 w-[248px] origin-bottom-left rounded-2xl border border-white/[0.10] bg-[#12151B]/[0.97] p-3.5 shadow-popover backdrop-blur-2xl"
              >
                <p className="text-[12.5px] font-semibold text-slate-100">Customize sidebar</p>
                <p className="mt-0.5 text-[11px] text-slate-500">Choose which sections are shown.</p>
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-slate-300">Compact icon rail</span>
                    <Switch
                      checked={compact}
                      onChange={(v) => onUpdateSettings({ compactSidebar: v })}
                      label="Compact icon rail"
                    />
                  </div>
                  <div className="h-px bg-hairline" />
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-slate-300">Favorites</span>
                    <Switch
                      checked={showFavorites}
                      onChange={(v) => onUpdateSettings({ showFavorites: v })}
                      label="Show Favorites"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-slate-300">Types</span>
                    <Switch
                      checked={showTypes}
                      onChange={(v) => onUpdateSettings({ showTypes: v })}
                      label="Show Types"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-slate-300">Folders</span>
                    <Switch
                      checked={showFolders}
                      onChange={(v) => onUpdateSettings({ showFolders: v })}
                      label="Show Folders"
                    />
                  </div>
                </div>
              </motion.div>
            </>
          ) : null}
        </AnimatePresence>

        {/* Inline generator popover */}
        <AnimatePresence>
          {generatorOpen ? (
            <>
              <motion.div
                key="generator-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="fixed inset-0 z-40 bg-black/50"
                onClick={() => setGeneratorOpen(false)}
              />
              <motion.div
                key="generator-popover"
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={spring}
                className="absolute bottom-[56px] left-[12px] z-50 w-[332px] origin-bottom-left rounded-2xl border border-white/[0.10] bg-[#12151B]/[0.97] p-4 shadow-popover backdrop-blur-2xl"
              >
                <GeneratorPopover onCopy={onCopy} onClose={() => setGeneratorOpen(false)} />
              </motion.div>
            </>
          ) : null}
        </AnimatePresence>
      </div>
    </aside>
  );
}
