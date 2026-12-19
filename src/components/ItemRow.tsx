import type { CSSProperties } from "react";
import { motion } from "motion/react";
import { Star } from "lucide-react";

import { spring } from "../lib/motion";
import type { VaultItem } from "../lib/types";
import { cn, itemSubtitle } from "../lib/utils";
import { CopyButton } from "./CopyButton";
import { Favicon } from "./Favicon";

interface ItemRowProps {
  item: VaultItem;
  selected: boolean;
  serverUrl: string | null;
  showFavicons: boolean;
  onSelect: (id: string) => void;
  onCopy: (text: string, label: string) => Promise<boolean>;
  onToggleFavorite: (item: VaultItem) => void;
}

export function ItemRow({
  item,
  selected,
  serverUrl,
  showFavicons,
  onSelect,
  onCopy,
  onToggleFavorite,
}: ItemRowProps) {
  const login = item.type === 1 ? item.login : null;
  const username = login?.username?.trim();
  const password = login?.password;
  const subtitle = itemSubtitle(item);

  return (
    <div
      style={
        {
          // Custom property consumed by the virtualized row wrapper.
          "--row-height": "62px",
        } as CSSProperties
      }
      className="h-[62px] w-full px-1.5 py-[3px]"
    >
      <div
        role="button"
        tabIndex={-1}
        aria-current={selected ? "true" : undefined}
        title={item.name || "Untitled"}
        onClick={() => item.id && onSelect(item.id)}
        onDoubleClick={() => {
          if (password) void onCopy(password, "Password");
        }}
        className={cn(
          "group relative flex h-full w-full cursor-default items-center gap-2.5 rounded-xl px-2.5 outline-none transition-colors duration-100",
          selected ? "" : "hover:bg-white/[0.045] active:bg-white/[0.06]",
        )}
      >
        {selected ? (
          <motion.span
            layoutId="item-selection"
            transition={spring}
            className="pointer-events-none absolute inset-0 rounded-xl border border-lemon/[0.26] bg-lemon/[0.085] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
          />
        ) : null}

        <span className="relative z-10 flex shrink-0">
          <Favicon item={item} serverUrl={serverUrl} enabled={showFavicons} size={34} />
        </span>

        <span className="relative z-10 min-w-0 flex-1">
          <span className="block min-w-0">
            <span
              className={cn(
                "block truncate text-[13px] font-medium leading-5 tracking-[-0.005em]",
                selected ? "text-white" : "text-slate-200",
              )}
            >
              {item.name || "Untitled"}
            </span>
          </span>
          <span
            className={cn(
              "mt-0.5 block truncate text-[11.5px] leading-4",
              selected ? "text-slate-300" : "text-slate-500",
            )}
          >
            {subtitle}
          </span>
        </span>

        <span className="relative z-10 ml-auto flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"}
            title={item.favorite ? "Remove from favorites" : "Add to favorites"}
            onClick={(event) => {
              event.stopPropagation();
              onToggleFavorite(item);
            }}
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 hover:bg-white/[0.08]",
              item.favorite
                ? "text-lemon opacity-100"
                : "text-slate-500 opacity-0 hover:text-lemon group-hover:opacity-100 focus-visible:opacity-100",
            )}
          >
            <Star className={cn("h-3.5 w-3.5", item.favorite && "fill-lemon")} />
          </button>
          {username || password ? (
            <span className="flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
              {username ? (
                <CopyButton
                  text={username}
                  label="Username"
                  title="Copy username"
                  onCopy={onCopy}
                  size="sm"
                  stopPropagation
                />
              ) : null}
              {password ? (
                <CopyButton
                  text={password}
                  label="Password"
                  title="Copy password"
                  onCopy={onCopy}
                  size="sm"
                  stopPropagation
                />
              ) : null}
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
