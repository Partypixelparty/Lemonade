import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  FileText,
  Folder as FolderIcon,
  Globe,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { errorMessage } from "../lib/ipc";
import { toast } from "../lib/toast";
import type { CustomField, Folder, IdentityData, VaultItem } from "../lib/types";
import {
  cn,
  formatCardNumber,
  formatDate,
  formatDateTime,
  hostOf,
  itemTypeLabel,
  maskCardNumber,
} from "../lib/utils";
import { CopyButton } from "./CopyButton";
import { Favicon } from "./Favicon";
import { TotpRing } from "./TotpRing";
import { Button, IconButton } from "./ui/controls";
import { Modal } from "./ui/Modal";

interface DetailPaneProps {
  item: VaultItem | null;
  itemsLoading: boolean;
  folders: Folder[];
  serverUrl: string | null;
  showFavicons: boolean;
  onEdit: (item: VaultItem) => void;
  onDelete: (item: VaultItem) => Promise<void>;
  onCopy: (text: string, label: string) => Promise<boolean>;
  onOpenUri: (uri: string) => Promise<void> | void;
  onToggleFavorite: (item: VaultItem) => void;
  onNew: () => void;
}

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.025] shadow-[inset_0_1px_0_rgba(255,255,255,0.025)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function ValueRow({
  label,
  children,
  copyText,
  copyLabel,
  onCopy,
  last,
}: {
  label: string;
  children: ReactNode;
  copyText?: string | null;
  copyLabel?: string;
  onCopy?: (text: string, label: string) => Promise<boolean>;
  last?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-[46px] items-center gap-2 px-2.5 py-2.5 xl:gap-3 xl:px-3.5",
        !last && "border-b border-white/[0.055]",
      )}
    >
      <span className="w-[74px] shrink-0 text-[11.5px] font-medium text-slate-500 xl:w-[108px]">{label}</span>
      <div className="min-w-0 flex-1 text-[13px] leading-5 text-slate-100">{children}</div>
      {copyText && onCopy ? (
        <CopyButton
          text={copyText}
          label={copyLabel ?? label}
          onCopy={onCopy}
          size="sm"
          className="-mr-1.5 shrink-0"
        />
      ) : null}
    </div>
  );
}

/**
 * Blur-reveal secret value: the real value is rendered but blurred until the
 * user flips the eye toggle, mirroring Bitwarden's inspector behaviour.
 */
function SecretValue({
  value,
  label,
  onCopy,
  copyable = true,
  className,
}: {
  value: string | null | undefined;
  label: string;
  onCopy: (text: string, label: string) => Promise<boolean>;
  copyable?: boolean;
  className?: string;
}) {
  const [revealed, setRevealed] = useState(false);
  const text = value ?? "";
  const hasValue = text.length > 0;

  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      <span
        title={revealed ? undefined : "Click the eye to reveal"}
        className={cn(
          "mono min-w-0 flex-1 select-text break-words text-[13px] leading-5 text-slate-100 transition-[filter,opacity] duration-200",
          !hasValue && "text-slate-600",
          hasValue && !revealed && "blur-[5px] select-none opacity-75",
        )}
      >
        {hasValue ? text : "—"}
      </span>
      {hasValue ? (
        <IconButton
          label={revealed ? `Hide ${label.toLowerCase()}` : `Reveal ${label.toLowerCase()}`}
          size="sm"
          onClick={() => setRevealed((v) => !v)}
          className="ml-1 shrink-0"
        >
          {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </IconButton>
      ) : null}
      {copyable ? (
        <CopyButton
          text={hasValue ? text : null}
          label={label}
          onCopy={onCopy}
          size="sm"
          className="shrink-0"
        />
      ) : null}
    </div>
  );
}

function EmptyState({ onNew }: { onNew: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-10 text-center">
      <div className="relative">
        <div className="absolute inset-0 -m-3 rounded-[26px] bg-lemon/10 blur-2xl" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-[20px] border border-lemon/20 bg-gradient-to-b from-[#1B1F29] to-[#10131A] shadow-panel">
          <ShieldCheck className="h-7 w-7 text-lemon" />
        </div>
      </div>
      <h2 className="mt-6 text-[17px] font-semibold tracking-[-0.02em] text-slate-100">
        Select an item to inspect
      </h2>
      <p className="mt-1.5 max-w-[320px] text-[12.5px] leading-relaxed text-slate-500">
        Passwords stay blurred until you reveal them. Use{" "}
        <kbd className="rounded border border-white/10 bg-white/[0.04] px-1 py-px text-[10px] text-slate-400">
          Ctrl K
        </kbd>{" "}
        to jump to any login, card, identity or note.
      </p>
      <div className="mt-6 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onNew}>
          <Plus className="h-3.5 w-3.5" />
          New item
        </Button>
        <span className="text-[11px] text-slate-600">or pick something from the list</span>
      </div>
    </div>
  );
}

function identityName(identity: IdentityData | null | undefined): string {
  if (!identity) return "";
  return [identity.title, identity.firstName, identity.middleName, identity.lastName]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(" ");
}

function identityAddress(identity: IdentityData | null | undefined): string {
  if (!identity) return "";
  const lines = [
    identity.address1,
    identity.address2,
    identity.address3,
    [identity.city, identity.state, identity.postalCode].map((v) => v?.trim()).filter(Boolean).join(", "),
    identity.country,
  ]
    .map((v) => v?.trim())
    .filter(Boolean);
  return lines.join("\n");
}

export function DetailPane({
  item,
  itemsLoading,
  folders,
  serverUrl,
  showFavicons,
  onEdit,
  onDelete,
  onCopy,
  onOpenUri,
  onToggleFavorite,
  onNew,
}: DetailPaneProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmOpen(false);
    setDeleteError(null);
    setDeleting(false);
  }, [item?.id]);

  const folder = useMemo(
    () => (item?.folderId ? folders.find((f) => f.id === item.folderId) : undefined),
    [folders, item?.folderId],
  );

  if (!item) {
    if (itemsLoading) {
      return (
        <section className="relative flex min-w-0 flex-1 flex-col bg-[#0B0D10]">
          <div className="mx-auto w-full max-w-[620px] animate-pulse px-7 pt-8">
            <div className="flex items-center gap-4">
              <div className="h-[52px] w-[52px] rounded-2xl bg-white/[0.06]" />
              <div className="space-y-2.5">
                <div className="h-4 w-48 rounded bg-white/[0.07]" />
                <div className="h-3 w-32 rounded bg-white/[0.045]" />
              </div>
            </div>
            <div className="mt-8 h-36 rounded-xl bg-white/[0.035]" />
            <div className="mt-4 h-24 rounded-xl bg-white/[0.025]" />
          </div>
        </section>
      );
    }
    return (
      <section className="relative flex min-w-0 flex-1 flex-col bg-[#0B0D10]">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-radial-top" />
        <div className="relative flex min-h-0 flex-1">
          <EmptyState onNew={onNew} />
        </div>
      </section>
    );
  }

  const type = item.type;
  const login = type === 1 ? item.login : null;
  const card = type === 3 ? item.card : null;
  const identity = type === 4 ? item.identity : null;
  const uris = (login?.uris ?? []).map((u) => u.uri?.trim() ?? "").filter(Boolean);
  const customFields = (item.fields ?? []).filter(
    (f) => f.type !== 3 && ((f.name ?? "").trim() || (f.value ?? "").trim()),
  );
  const notes = item.notes ?? "";
  const hasTotp = type === 1 && !!login?.totp;

  const handleConfirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(item);
      setConfirmOpen(false);
    } catch (err) {
      const message = errorMessage(err);
      setDeleteError(message);
      toast("error", "Couldn’t delete item", message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="relative flex min-w-0 flex-1 flex-col bg-[#0B0D10]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-radial-top" />

      {/* Header toolbar */}
      <div className="relative z-10 flex h-[54px] shrink-0 items-center justify-between gap-2 border-b border-hairline px-3 xl:px-6">
        <div className="hidden min-w-0 items-center gap-2 text-[11.5px] xl:flex">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-1 font-medium text-slate-300">
            {type === 1 ? (
              <KeyRound className="h-3 w-3 text-lemon" />
            ) : type === 2 ? (
              <FileText className="h-3 w-3 text-lemon" />
            ) : type === 3 ? (
              <span className="text-lemon">••••</span>
            ) : (
              <span className="text-lemon">ID</span>
            )}
            {itemTypeLabel(type)}
          </span>
          {folder ? (
            <span className="inline-flex max-w-[180px] items-center gap-1.5 truncate rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1 text-slate-400">
              <FolderIcon className="h-3 w-3 shrink-0 text-slate-500" />
              <span className="truncate">{folder.name || "Untitled folder"}</span>
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <IconButton
            label={item.favorite ? "Remove from favorites" : "Add to favorites"}
            tone={item.favorite ? "accent" : "default"}
            onClick={() => onToggleFavorite(item)}
          >
            <Star className={cn("h-4 w-4", item.favorite && "fill-lemon")} />
          </IconButton>
          <span className="mx-1 h-4 w-px bg-hairline" />
          <Button variant="secondary" size="sm" onClick={() => onEdit(item)} title="Edit item">
            <Pencil className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Edit</span>
          </Button>
          <IconButton
            label="Delete item"
            tone="danger"
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </IconButton>
        </div>
      </div>

      {/* Inspector */}
      <div className="scroll-area relative z-10 min-h-0 flex-1">
        <div key={item.id} className="mx-auto w-full max-w-[640px] px-4 pb-12 pt-6 xl:px-7">
          {/* Identity header */}
          <div className="flex items-start gap-4">
            <Favicon item={item} serverUrl={serverUrl} enabled={showFavicons} size={52} className="shadow-[0_12px_30px_-12px_rgba(0,0,0,0.8)]" />
            <div className="min-w-0 flex-1 pt-0.5">
              <h1
                title={item.name || "Untitled"}
                className="truncate text-[19px] font-semibold leading-[1.25] tracking-[-0.025em] text-slate-50 xl:text-[22px]"
              >
                {item.name || "Untitled"}
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-slate-400">
                {type === 1 ? (
                  <>
                    {login?.username?.trim() ? (
                      <span className="block max-w-full truncate">{login.username.trim()}</span>
                    ) : null}
                    {uris.length > 0 ? (
                      <span className="block max-w-full truncate text-slate-500">
                        {uris.length === 1 ? hostOf(uris[0]) || uris[0] : `${uris.length} websites`}
                      </span>
                    ) : null}
                    {!login?.username?.trim() && uris.length === 0 ? (
                      <span className="text-slate-600">No username or website yet</span>
                    ) : null}
                  </>
                ) : type === 2 ? (
                  <span className="text-slate-500">Encrypted secure note</span>
                ) : type === 3 ? (
                  <span className="mono text-slate-400">
                    {maskCardNumber(card?.number) || "Card"}
                    {card?.brand?.trim() ? ` · ${card.brand.trim()}` : ""}
                  </span>
                ) : (
                  <span className="text-slate-500">
                    {identityName(identity) || identity?.email || "Identity"}
                  </span>
                )}
              </p>
            </div>
          </div>

          {/* ------------------------------------------------------------ */}
          {/* LOGIN                                                         */}
          {/* ------------------------------------------------------------ */}
          {type === 1 ? (
            <>
              <Section title="Credentials">
                <Card>
                  <ValueRow
                    label="Username"
                    copyText={login?.username?.trim() || null}
                    copyLabel="Username"
                    onCopy={onCopy}
                  >
                    {login?.username?.trim() ? (
                      <span className="select-text break-words">{login.username.trim()}</span>
                    ) : (
                      <span className="text-slate-600">—</span>
                    )}
                  </ValueRow>
                  <ValueRow label="Password" last={!hasTotp && uris.length === 0}>
                    <SecretValue value={login?.password} label="Password" onCopy={onCopy} />
                  </ValueRow>
                </Card>
              </Section>

              {hasTotp ? (
                <Section title="Authenticator">
                  <TotpRing itemId={item.id} onCopy={onCopy} />
                </Section>
              ) : null}

              {uris.length > 0 ? (
                <Section title={uris.length === 1 ? "Website" : `Websites · ${uris.length}`}>
                  <Card>
                    {uris.map((uri, index) => {
                      const host = hostOf(uri);
                      const last = index === uris.length - 1;
                      return (
                        <div
                          key={`${uri}-${index}`}
                          className={cn(
                            "group flex items-center gap-2 px-2 py-1.5",
                            !last && "border-b border-white/[0.055]",
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => void onOpenUri(uri)}
                            title={`Open ${uri} in your browser`}
                            className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1.5 py-2 text-left outline-none transition-colors hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-lemon/40"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.035] text-slate-300 transition-colors group-hover:border-lemon/25 group-hover:text-lemon">
                              <Globe className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[13px] font-medium text-slate-100">
                                  {host || uri}
                                </span>
                                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-colors group-hover:text-lemon" />
                              </span>
                              {host ? (
                                <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                                  {uri}
                                </span>
                              ) : null}
                            </span>
                          </button>
                          <CopyButton text={uri} label="Website URL" onCopy={onCopy} size="sm" />
                        </div>
                      );
                    })}
                  </Card>
                </Section>
              ) : null}
            </>
          ) : null}

          {/* ------------------------------------------------------------ */}
          {/* CARD                                                          */}
          {/* ------------------------------------------------------------ */}
          {type === 3 ? (
            <Section title="Card details">
              <Card>
                {card?.cardholderName?.trim() ? (
                  <ValueRow label="Cardholder" copyText={card.cardholderName.trim()} copyLabel="Cardholder name" onCopy={onCopy}>
                    <span className="select-text">{card.cardholderName.trim()}</span>
                  </ValueRow>
                ) : null}
                {card?.number?.trim() ? (
                  <ValueRow label="Number" copyText={card.number.replace(/\s+/g, "")} copyLabel="Card number" onCopy={onCopy}>
                    <span className="mono select-text break-words text-[13px] tracking-[0.02em]">
                      {formatCardNumber(card.number)}
                    </span>
                  </ValueRow>
                ) : null}
                {card?.expMonth?.trim() || card?.expYear?.trim() ? (
                  <ValueRow
                    label="Expires"
                    copyText={
                      card?.expMonth || card?.expYear
                        ? `${card?.expMonth ?? ""}/${card?.expYear ?? ""}`
                        : null
                    }
                    copyLabel="Expiry date"
                    onCopy={onCopy}
                  >
                    <span className="mono select-text">
                      {card?.expMonth ?? "--"}/{card?.expYear ?? "--"}
                    </span>
                  </ValueRow>
                ) : null}
                {card?.brand?.trim() ? (
                  <ValueRow label="Brand" onCopy={onCopy}>
                    <span className="select-text">{card.brand.trim()}</span>
                  </ValueRow>
                ) : null}
                {card?.code?.trim() ? (
                  <ValueRow label="Security code" copyText={card.code.trim()} copyLabel="Security code" onCopy={onCopy} last>
                    <SecretValue value={card.code} label="Security code" onCopy={onCopy} copyable={false} />
                  </ValueRow>
                ) : null}
                {!card?.cardholderName?.trim() &&
                !card?.number?.trim() &&
                !card?.expMonth?.trim() &&
                !card?.expYear?.trim() &&
                !card?.brand?.trim() &&
                !card?.code?.trim() ? (
                  <div className="px-3.5 py-4 text-[12.5px] text-slate-500">
                    No card details saved yet. Use Edit to add them.
                  </div>
                ) : null}
              </Card>
            </Section>
          ) : null}

          {/* ------------------------------------------------------------ */}
          {/* IDENTITY                                                      */}
          {/* ------------------------------------------------------------ */}
          {type === 4 ? (
            <Section title="Identity">
              <Card>
                {(() => {
                  const rows: Array<{ label: string; value: string; copyText?: string; labels?: string }> = [];
                  const fullName = identityName(identity);
                  if (fullName) rows.push({ label: "Full name", value: fullName, labels: "name" });
                  if (identity?.username?.trim())
                    rows.push({ label: "Username", value: identity.username.trim(), labels: "username" });
                  if (identity?.company?.trim())
                    rows.push({ label: "Company", value: identity.company.trim(), labels: "company" });
                  if (identity?.email?.trim())
                    rows.push({ label: "Email", value: identity.email.trim(), labels: "email" });
                  if (identity?.phone?.trim())
                    rows.push({ label: "Phone", value: identity.phone.trim(), labels: "phone" });
                  const address = identityAddress(identity);
                  if (address) rows.push({ label: "Address", value: address, labels: "address" });
                  if (identity?.ssn?.trim())
                    rows.push({ label: "SSN", value: identity.ssn.trim(), labels: "SSN" });
                  if (identity?.passportNumber?.trim())
                    rows.push({
                      label: "Passport",
                      value: identity.passportNumber.trim(),
                      labels: "passport number",
                    });
                  if (identity?.licenseNumber?.trim())
                    rows.push({
                      label: "License",
                      value: identity.licenseNumber.trim(),
                      labels: "license number",
                    });

                  if (rows.length === 0) {
                    return (
                      <div className="px-3.5 py-4 text-[12.5px] text-slate-500">
                        No identity details saved yet. Use Edit to add them.
                      </div>
                    );
                  }
                  return rows.map((row, index) => (
                    <ValueRow
                      key={row.label}
                      label={row.label}
                      copyText={row.copyText ?? row.value}
                      copyLabel={row.labels}
                      onCopy={onCopy}
                      last={index === rows.length - 1}
                    >
                      <span className="select-text whitespace-pre-wrap break-words">{row.value}</span>
                    </ValueRow>
                  ));
                })()}
              </Card>
            </Section>
          ) : null}

          {/* ------------------------------------------------------------ */}
          {/* CUSTOM FIELDS                                                 */}
          {/* ------------------------------------------------------------ */}
          {customFields.length > 0 ? (
            <Section title={`Custom fields · ${customFields.length}`}>
              <Card>
                {customFields.map((field: CustomField, index) => {
                  const name = (field.name ?? "").trim() || "Field";
                  const value = field.value ?? "";
                  const last = index === customFields.length - 1;
                  if (field.type === 1) {
                    return (
                      <ValueRow key={index} label={name} copyText={value || null} copyLabel={name} onCopy={onCopy} last={last}>
                        <SecretValue value={value} label={name} onCopy={onCopy} copyable={false} />
                      </ValueRow>
                    );
                  }
                  if (field.type === 2) {
                    return (
                      <ValueRow key={index} label={name} onCopy={onCopy} last={last}>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11.5px] font-medium",
                            value === "true"
                              ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
                              : "border-white/[0.08] bg-white/[0.04] text-slate-400",
                          )}
                        >
                          {value === "true" ? "True" : "False"}
                        </span>
                      </ValueRow>
                    );
                  }
                  return (
                    <ValueRow key={index} label={name} copyText={value || null} copyLabel={name} onCopy={onCopy} last={last}>
                      {value ? (
                        <span className="select-text whitespace-pre-wrap break-words">{value}</span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </ValueRow>
                  );
                })}
              </Card>
            </Section>
          ) : null}

          {/* ------------------------------------------------------------ */}
          {/* NOTES                                                         */}
          {/* ------------------------------------------------------------ */}
          {notes.trim() || type === 2 ? (
            <Section title="Notes">
              <Card>
                {notes.trim() ? (
                  <p className="select-text whitespace-pre-wrap break-words px-3.5 py-3 text-[12.5px] leading-relaxed text-slate-300">
                    {notes}
                  </p>
                ) : (
                  <p className="px-3.5 py-4 text-[12.5px] text-slate-500">This secure note is empty.</p>
                )}
              </Card>
            </Section>
          ) : null}

          {type === 4 && notes.trim() ? null : null}

          {/* Footer metadata */}
          <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-hairline pt-4 text-[11px] text-slate-600">
            {item.creationDate ? <span>Created {formatDate(item.creationDate)}</span> : null}
            {item.creationDate && item.revisionDate ? <span className="text-slate-700">·</span> : null}
            {item.revisionDate ? <span>Updated {formatDateTime(item.revisionDate)}</span> : null}
            {item.organizationId ? (
              <>
                <span className="text-slate-700">·</span>
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <ShieldCheck className="h-3 w-3" />
                  Organization item
                </span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Delete confirmation */}
      <Modal
        open={confirmOpen}
        onClose={() => {
          if (!deleting) setConfirmOpen(false);
        }}
        title="Delete this item?"
        description="The item is removed from your vault and from this device on the next sync."
        className="max-w-[440px]"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleConfirmDelete} loading={deleting}>
              {deleting ? null : <Trash2 className="h-3.5 w-3.5" />}
              Delete item
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-300">
            <Trash2 className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-slate-100">{item.name || "Untitled item"}</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
              {itemTypeLabel(item.type)}
              {item.login?.username?.trim() ? ` · ${item.login.username.trim()}` : ""}
              {item.favorite ? " · Favorite" : ""}
            </p>
            <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11.5px] leading-relaxed text-amber-100/90">
              This action cannot be undone from Lemonade. If your Bitwarden account keeps a trash, the
              item may still be restorable from the web vault.
            </p>
            {deleteError ? (
              <p className="mt-3 flex items-start gap-2 text-[11.5px] leading-relaxed text-rose-300">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {deleteError}
              </p>
            ) : null}
          </div>
        </div>
      </Modal>
    </section>
  );
}
