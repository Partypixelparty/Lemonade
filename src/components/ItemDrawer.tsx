import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CreditCard,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Plus,
  StickyNote,
  Star,
  Trash2,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";

import { api, errorMessage } from "../lib/ipc";
import { springSoft } from "../lib/motion";
import { toast } from "../lib/toast";
import { DEFAULT_GENERATE_OPTIONS } from "../lib/types";
import type { Folder, ItemInput, ItemType, VaultItem } from "../lib/types";
import { cn } from "../lib/utils";
import { Button, Field, IconButton, Switch, TextArea, TextInput } from "./ui/controls";

interface ItemDrawerProps {
  open: boolean;
  mode: "create" | "edit";
  initialType?: ItemType;
  item?: VaultItem | null;
  folders: Folder[];
  onClose: () => void;
  onSaved: (item: VaultItem, mode: "create" | "edit") => void;
  onDeleted: (id: string) => void;
  onCopy: (text: string, label: string) => Promise<boolean>;
}

const IDENTITY_KEYS = [
  "title",
  "firstName",
  "middleName",
  "lastName",
  "username",
  "company",
  "email",
  "phone",
  "address1",
  "address2",
  "address3",
  "city",
  "state",
  "postalCode",
  "country",
  "ssn",
  "passportNumber",
  "licenseNumber",
] as const;
type IdentityKey = (typeof IDENTITY_KEYS)[number];
type IdentityForm = Record<IdentityKey, string>;

const EMPTY_IDENTITY: IdentityForm = {
  title: "",
  firstName: "",
  middleName: "",
  lastName: "",
  username: "",
  company: "",
  email: "",
  phone: "",
  address1: "",
  address2: "",
  address3: "",
  city: "",
  state: "",
  postalCode: "",
  country: "",
  ssn: "",
  passportNumber: "",
  licenseNumber: "",
};

interface CardForm {
  cardholderName: string;
  brand: string;
  number: string;
  expMonth: string;
  expYear: string;
  code: string;
}

const EMPTY_CARD: CardForm = {
  cardholderName: "",
  brand: "",
  number: "",
  expMonth: "",
  expYear: "",
  code: "",
};

interface UriForm {
  uri: string;
  match: number | null;
}

interface FieldForm {
  name: string;
  value: string;
  type: number;
  linkedId: number | null;
}

interface FormState {
  type: ItemType;
  name: string;
  notes: string;
  favorite: boolean;
  folderId: string;
  uris: UriForm[];
  username: string;
  password: string;
  totp: string;
  card: CardForm;
  identity: IdentityForm;
  fields: FieldForm[];
}

const TYPE_OPTIONS: Array<{ type: ItemType; label: string; hint: string; icon: typeof KeyRound }> = [
  { type: 1, label: "Login", hint: "Password & TOTP", icon: KeyRound },
  { type: 3, label: "Card", hint: "Payment card", icon: CreditCard },
  { type: 4, label: "Identity", hint: "Personal info", icon: IdCard },
  { type: 2, label: "Note", hint: "Secure note", icon: StickyNote },
];

function emptyForm(type: ItemType): FormState {
  return {
    type,
    name: "",
    notes: "",
    favorite: false,
    folderId: "",
    uris: type === 1 ? [{ uri: "", match: null }] : [],
    username: "",
    password: "",
    totp: "",
    card: { ...EMPTY_CARD },
    identity: { ...EMPTY_IDENTITY },
    fields: [],
  };
}

function pick(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function formFromItem(item: VaultItem): FormState {
  const identity = { ...EMPTY_IDENTITY };
  if (item.identity) {
    for (const key of IDENTITY_KEYS) {
      identity[key] = pick((item.identity as unknown as Record<string, unknown>)[key]);
    }
  }
  const uris = (item.login?.uris ?? [])
    .filter((u) => (u.uri ?? "").length > 0)
    .map((u) => ({ uri: u.uri ?? "", match: u.match ?? null }));
  return {
    type: (item.type >= 1 && item.type <= 4 ? item.type : 1) as ItemType,
    name: item.name ?? "",
    notes: item.notes ?? "",
    favorite: !!item.favorite,
    folderId: item.folderId ?? "",
    uris: uris.length > 0 ? uris : [{ uri: "", match: null }],
    username: item.login?.username ?? "",
    password: item.login?.password ?? "",
    totp: item.login?.totp ?? "",
    card: {
      cardholderName: item.card?.cardholderName ?? "",
      brand: item.card?.brand ?? "",
      number: item.card?.number ?? "",
      expMonth: item.card?.expMonth ?? "",
      expYear: item.card?.expYear ?? "",
      code: item.card?.code ?? "",
    },
    identity,
    fields: (item.fields ?? [])
      .filter((f) => f.type === 3 || (f.name ?? "").trim() || (f.value ?? "").trim())
      .map((f) => ({
        name: f.name ?? "",
        value: f.value ?? "",
        type: f.type ?? 0,
        linkedId: f.linkedId ?? null,
      })),
  };
}

export function ItemDrawer({
  open,
  mode,
  initialType,
  item,
  folders,
  onClose,
  onSaved,
  onDeleted,
  onCopy,
}: ItemDrawerProps) {
  void onCopy;
  const [form, setForm] = useState<FormState>(() => emptyForm(initialType ?? 1));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "delete" | "generate" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const itemId = item?.id;

  useEffect(() => {
    if (!open) return;
    if (mode === "edit" && item) {
      setForm(formFromItem(item));
    } else {
      setForm(emptyForm(initialType ?? 1));
    }
    setError(null);
    setBusy(null);
    setConfirmDelete(false);
    setShowPassword(false);
    const timer = window.setTimeout(() => nameRef.current?.focus(), 140);
    return () => window.clearTimeout(timer);
    // Only re-initialise when the drawer opens or switches target – not when
    // the vault list refetches the same item in the background.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemId, initialType, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  const patch = (partial: Partial<FormState>) => setForm((prev) => ({ ...prev, ...partial }));

  const patchCard = (partial: Partial<CardForm>) =>
    setForm((prev) => ({ ...prev, card: { ...prev.card, ...partial } }));

  const patchIdentity = (key: IdentityKey, value: string) =>
    setForm((prev) => ({ ...prev, identity: { ...prev.identity, [key]: value } }));

  const updateUri = (index: number, value: string) =>
    setForm((prev) => ({
      ...prev,
      uris: prev.uris.map((u, i) => (i === index ? { ...u, uri: value } : u)),
    }));

  const addUri = () =>
    setForm((prev) => ({ ...prev, uris: [...prev.uris, { uri: "", match: null }] }));

  const removeUri = (index: number) =>
    setForm((prev) => {
      const next = prev.uris.filter((_, i) => i !== index);
      return { ...prev, uris: next.length > 0 ? next : [{ uri: "", match: null }] };
    });

  const updateField = (index: number, partial: Partial<FieldForm>) =>
    setForm((prev) => ({
      ...prev,
      fields: prev.fields.map((f, i) => (i === index ? { ...f, ...partial } : f)),
    }));

  const addField = () =>
    setForm((prev) => ({
      ...prev,
      fields: [...prev.fields, { name: "", value: "", type: 0, linkedId: null }],
    }));

  const removeField = (index: number) =>
    setForm((prev) => ({ ...prev, fields: prev.fields.filter((_, i) => i !== index) }));

  const handleGenerate = async () => {
    if (busy) return;
    setBusy("generate");
    try {
      const secret = await api.generateSecret({
        ...DEFAULT_GENERATE_OPTIONS,
        kind: "password",
        length: 20,
      });
      patch({ password: secret });
      setShowPassword(true);
    } catch (err) {
      toast("error", "Couldn’t generate a password", errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const buildInput = (): ItemInput => ({
    type: form.type,
    name: form.name.trim(),
    notes: form.notes.trim().length > 0 ? form.notes : null,
    favorite: form.favorite,
    folderId: form.folderId || null,
    organizationId: item?.organizationId ?? null,
    collectionIds: item?.collectionIds ?? null,
    reprompt: item?.reprompt ?? 0,
    login:
      form.type === 1
        ? {
            uris: form.uris
              .map((u) => ({ uri: u.uri.trim(), match: u.match ?? null }))
              .filter((u) => u.uri.length > 0),
            username: form.username.trim(),
            password: form.password,
            totp: form.totp.trim() || null,
          }
        : null,
    card:
      form.type === 3
        ? {
            cardholderName: form.card.cardholderName.trim(),
            brand: form.card.brand.trim(),
            number: form.card.number.replace(/\s+/g, ""),
            expMonth: form.card.expMonth.trim(),
            expYear: form.card.expYear.trim(),
            code: form.card.code.trim(),
          }
        : null,
    identity:
      form.type === 4
        ? (Object.fromEntries(
            IDENTITY_KEYS.map((key) => [key, form.identity[key].trim()]),
          ) as unknown as NonNullable<ItemInput["identity"]>)
        : null,
    fields: form.fields
      .filter((f) => f.type === 3 || f.name.trim() || f.value.trim())
      .map((f) => ({
        name: f.name.trim(),
        value: f.value,
        type: f.type,
        linkedId: f.linkedId ?? null,
      })),
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    if (!form.name.trim()) {
      setError("Give this item a name so you can find it later.");
      nameRef.current?.focus();
      return;
    }
    if (form.type === 3 && form.card.number) {
      const digits = form.card.number.replace(/\s+/g, "");
      if (!/^\d{4,19}$/.test(digits)) {
        setError("Card numbers should contain 4 to 19 digits (spaces are ignored).");
        return;
      }
    }
    setBusy("save");
    try {
      const input = buildInput();
      const saved =
        mode === "edit" && item
          ? await api.updateItem(item.id, input)
          : await api.createItem(input);
      onSaved(saved, mode);
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast(mode === "edit" ? "error" : "error", "Couldn’t save the item", message);
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async () => {
    if (busy || !item) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    setBusy("delete");
    setError(null);
    try {
      await api.deleteItem(item.id);
      onDeleted(item.id);
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toast("error", "Couldn’t delete the item", message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-x-0 bottom-0 top-10 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              if (!busy) onClose();
            }}
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={mode === "edit" ? "Edit item" : "New item"}
            initial={{ x: 48, opacity: 0.4 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0.2 }}
            transition={springSoft}
            className="relative z-10 flex h-full w-[512px] max-w-[94vw] flex-col border-l border-white/[0.09] bg-[#0F1218] shadow-drawer"
          >
            {/* Drawer header */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-4">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-slate-50">
                  {mode === "edit" ? "Edit item" : "New vault item"}
                </h2>
                <p className="mt-0.5 truncate text-[11.5px] text-slate-500">
                  {mode === "edit" && item
                    ? item.name || "Untitled item"
                    : "Encrypted by the Bitwarden CLI as soon as you save."}
                </p>
              </div>
              <IconButton label="Close drawer" onClick={() => !busy && onClose()}>
                <X className="h-4 w-4" />
              </IconButton>
            </div>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
              <div className="scroll-area min-h-0 flex-1 space-y-5 px-5 py-5">
                {/* Type selector */}
                {mode === "create" ? (
                  <div>
                    <label className="label">Item type</label>
                    <div className="grid grid-cols-4 gap-2">
                      {TYPE_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const active = form.type === option.type;
                        return (
                          <button
                            key={option.type}
                            type="button"
                            onClick={() => patch({ type: option.type })}
                            aria-pressed={active}
                            className={cn(
                              "flex flex-col items-start gap-1.5 rounded-xl border px-2.5 py-2.5 text-left outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-lemon/40",
                              active
                                ? "border-lemon/45 bg-lemon/[0.08] shadow-[0_8px_24px_-14px_rgba(245,213,71,0.5)]"
                                : "border-white/[0.07] bg-white/[0.025] hover:border-white/[0.14] hover:bg-white/[0.045]",
                            )}
                          >
                            <Icon
                              className={cn("h-4 w-4", active ? "text-lemon" : "text-slate-400")}
                            />
                            <span>
                              <span
                                className={cn(
                                  "block text-[12px] font-medium",
                                  active ? "text-white" : "text-slate-200",
                                )}
                              >
                                {option.label}
                              </span>
                              <span className="mt-0.5 block truncate text-[9.5px] text-slate-500">
                                {option.hint}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-lemon/20 bg-lemon/[0.07] px-2 py-1 text-[11px] font-medium text-lemon">
                      {form.type === 1
                        ? "Login"
                        : form.type === 2
                          ? "Secure note"
                          : form.type === 3
                            ? "Payment card"
                            : "Identity"}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      The item type can’t be changed after creation.
                    </span>
                  </div>
                )}

                {/* Shared basics */}
                <Field label="Name">
                  <TextInput
                    ref={nameRef}
                    value={form.name}
                    onChange={(e) => {
                      patch({ name: e.target.value });
                      if (error) setError(null);
                    }}
                    placeholder={
                      form.type === 1
                        ? "e.g. GitHub, Company VPN"
                        : form.type === 3
                          ? "e.g. Visa Platinum"
                          : form.type === 4
                            ? "e.g. Personal identity"
                            : "e.g. Wi-Fi recovery codes"
                    }
                    autoComplete="off"
                    spellCheck={false}
                    className="h-10"
                  />
                </Field>

                <div className="grid grid-cols-[1fr_auto] items-end gap-4">
                  <Field label="Folder">
                    <select
                      value={form.folderId}
                      onChange={(e) => patch({ folderId: e.target.value })}
                      className="field h-9 bg-[#12151B]"
                    >
                      <option value="">No folder</option>
                      {folders.map((folder) => (
                        <option key={folder.id} value={folder.id ?? ""}>
                          {folder.name || "Untitled folder"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="flex h-9 items-center gap-2.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3">
                    <Star
                      className={cn(
                        "h-3.5 w-3.5",
                        form.favorite ? "fill-lemon text-lemon" : "text-slate-500",
                      )}
                    />
                    <span className="text-[12px] text-slate-300">Favorite</span>
                    <Switch
                      checked={form.favorite}
                      onChange={(favorite) => patch({ favorite })}
                      label="Favorite"
                    />
                  </div>
                </div>

                {/* ------------------------------------------------------ */}
                {/* Login fields                                           */}
                {/* ------------------------------------------------------ */}
                {form.type === 1 ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                        Credentials
                      </span>
                      <span className="h-px flex-1 bg-hairline" />
                    </div>

                    <Field label="Username">
                      <TextInput
                        value={form.username}
                        onChange={(e) => patch({ username: e.target.value })}
                        placeholder="you@example.com"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </Field>

                    <Field label="Password">
                      <TextInput
                        type={showPassword ? "text" : "password"}
                        value={form.password}
                        onChange={(e) => patch({ password: e.target.value })}
                        placeholder="Master password for this login"
                        autoComplete="new-password"
                        spellCheck={false}
                        className="mono"
                        trailing={
                          <span className="flex items-center gap-0.5 pr-1">
                            <button
                              type="button"
                              tabIndex={-1}
                              title="Generate a strong password"
                              aria-label="Generate a strong password"
                              disabled={busy !== null}
                              onClick={handleGenerate}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-lemon/10 hover:text-lemon disabled:opacity-50"
                            >
                              <Wand2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              tabIndex={-1}
                              title={showPassword ? "Hide password" : "Show password"}
                              aria-label={showPassword ? "Hide password" : "Show password"}
                              onClick={() => setShowPassword((v) => !v)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/[0.07] hover:text-slate-200"
                            >
                              {showPassword ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </span>
                        }
                      />
                    </Field>

                    <Field
                      label="Authenticator key (TOTP)"
                      hint="Optional. Paste a base32 secret or otpauth:// URI; codes are generated locally."
                    >
                      <TextInput
                        value={form.totp}
                        onChange={(e) => patch({ totp: e.target.value })}
                        placeholder="otpauth://totp/… or JBSWY3DPEHPK3PXP"
                        autoComplete="off"
                        spellCheck={false}
                        className="mono text-[12px]"
                        leading={<KeyRound className="h-3.5 w-3.5" />}
                      />
                    </Field>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="label mb-0">Websites</span>
                        <button
                          type="button"
                          onClick={addUri}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-lemon transition-colors hover:bg-lemon/10"
                        >
                          <Plus className="h-3 w-3" />
                          Add website
                        </button>
                      </div>
                      <div className="space-y-2">
                        {form.uris.map((entry, index) => (
                          <div key={index} className="flex items-center gap-1.5">
                            <TextInput
                              value={entry.uri}
                              onChange={(e) => updateUri(index, e.target.value)}
                              placeholder="https://example.com"
                              autoComplete="off"
                              spellCheck={false}
                              wrapperClassName="flex-1"
                            />
                            <IconButton
                              label="Remove website"
                              size="sm"
                              onClick={() => removeUri(index)}
                              className="h-8 w-8"
                            >
                              <X className="h-3.5 w-3.5" />
                            </IconButton>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* ------------------------------------------------------ */}
                {/* Card fields                                            */}
                {/* ------------------------------------------------------ */}
                {form.type === 3 ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                        Card details
                      </span>
                      <span className="h-px flex-1 bg-hairline" />
                    </div>
                    <Field label="Cardholder name">
                      <TextInput
                        value={form.card.cardholderName}
                        onChange={(e) => patchCard({ cardholderName: e.target.value })}
                        placeholder="Name on card"
                        autoComplete="off"
                      />
                    </Field>
                    <Field label="Card number">
                      <TextInput
                        value={form.card.number}
                        onChange={(e) => patchCard({ number: e.target.value })}
                        placeholder="4111 1111 1111 1111"
                        inputMode="numeric"
                        autoComplete="off"
                        className="mono tracking-[0.04em]"
                        leading={<CreditCard className="h-3.5 w-3.5" />}
                      />
                    </Field>
                    <div className="grid grid-cols-3 gap-3">
                      <Field label="Exp. month">
                        <TextInput
                          value={form.card.expMonth}
                          onChange={(e) => patchCard({ expMonth: e.target.value })}
                          placeholder="MM"
                          maxLength={2}
                          inputMode="numeric"
                          className="mono"
                        />
                      </Field>
                      <Field label="Exp. year">
                        <TextInput
                          value={form.card.expYear}
                          onChange={(e) => patchCard({ expYear: e.target.value })}
                          placeholder="YYYY"
                          maxLength={4}
                          inputMode="numeric"
                          className="mono"
                        />
                      </Field>
                      <Field label="Security code">
                        <TextInput
                          value={form.card.code}
                          onChange={(e) => patchCard({ code: e.target.value })}
                          placeholder="123"
                          maxLength={8}
                          inputMode="numeric"
                          className="mono"
                        />
                      </Field>
                    </div>
                    <Field label="Brand">
                      <TextInput
                        value={form.card.brand}
                        onChange={(e) => patchCard({ brand: e.target.value })}
                        placeholder="Visa, Mastercard, American Express…"
                        autoComplete="off"
                      />
                    </Field>
                  </div>
                ) : null}

                {/* ------------------------------------------------------ */}
                {/* Identity fields                                        */}
                {/* ------------------------------------------------------ */}
                {form.type === 4 ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                        Identity details
                      </span>
                      <span className="h-px flex-1 bg-hairline" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="First name">
                        <TextInput
                          value={form.identity.firstName}
                          onChange={(e) => patchIdentity("firstName", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Last name">
                        <TextInput
                          value={form.identity.lastName}
                          onChange={(e) => patchIdentity("lastName", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Middle name">
                        <TextInput
                          value={form.identity.middleName}
                          onChange={(e) => patchIdentity("middleName", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Title / salutation">
                        <TextInput
                          value={form.identity.title}
                          onChange={(e) => patchIdentity("title", e.target.value)}
                          placeholder="Mr., Ms., Dr.…"
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Username">
                        <TextInput
                          value={form.identity.username}
                          onChange={(e) => patchIdentity("username", e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </Field>
                      <Field label="Company">
                        <TextInput
                          value={form.identity.company}
                          onChange={(e) => patchIdentity("company", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Email">
                        <TextInput
                          type="email"
                          value={form.identity.email}
                          onChange={(e) => patchIdentity("email", e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </Field>
                      <Field label="Phone">
                        <TextInput
                          value={form.identity.phone}
                          onChange={(e) => patchIdentity("phone", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                    </div>
                    <div className="space-y-3">
                      <Field label="Address line 1">
                        <TextInput
                          value={form.identity.address1}
                          onChange={(e) => patchIdentity("address1", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Address line 2">
                          <TextInput
                            value={form.identity.address2}
                            onChange={(e) => patchIdentity("address2", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                        <Field label="Address line 3">
                          <TextInput
                            value={form.identity.address3}
                            onChange={(e) => patchIdentity("address3", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                        <Field label="City / town">
                          <TextInput
                            value={form.identity.city}
                            onChange={(e) => patchIdentity("city", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                        <Field label="State / province">
                          <TextInput
                            value={form.identity.state}
                            onChange={(e) => patchIdentity("state", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                        <Field label="Postal code">
                          <TextInput
                            value={form.identity.postalCode}
                            onChange={(e) => patchIdentity("postalCode", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                        <Field label="Country">
                          <TextInput
                            value={form.identity.country}
                            onChange={(e) => patchIdentity("country", e.target.value)}
                            autoComplete="off"
                          />
                        </Field>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="SSN">
                        <TextInput
                          value={form.identity.ssn}
                          onChange={(e) => patchIdentity("ssn", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Passport number">
                        <TextInput
                          value={form.identity.passportNumber}
                          onChange={(e) => patchIdentity("passportNumber", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                      <Field label="Driver’s license number" className="col-span-2">
                        <TextInput
                          value={form.identity.licenseNumber}
                          onChange={(e) => patchIdentity("licenseNumber", e.target.value)}
                          autoComplete="off"
                        />
                      </Field>
                    </div>
                  </div>
                ) : null}

                {/* ------------------------------------------------------ */}
                {/* Custom fields                                          */}
                {/* ------------------------------------------------------ */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                      Custom fields
                    </span>
                    <button
                      type="button"
                      onClick={addField}
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium text-lemon transition-colors hover:bg-lemon/10"
                    >
                      <Plus className="h-3 w-3" />
                      Add field
                    </button>
                  </div>
                  {form.fields.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-2.5 text-[11.5px] text-slate-500">
                      Store extra text, hidden values or yes/no flags with this item.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {form.fields.map((field, index) => (
                        <div
                          key={index}
                          className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <TextInput
                              value={field.name}
                              onChange={(e) => updateField(index, { name: e.target.value })}
                              placeholder="Field name"
                              wrapperClassName="flex-1"
                            />
                            <select
                              value={field.type}
                              disabled={field.type === 3}
                              onChange={(e) =>
                                updateField(index, {
                                  type: Number(e.target.value),
                                  value:
                                    Number(e.target.value) === 2 && field.value !== "true"
                                      ? "false"
                                      : field.value,
                                  linkedId: null,
                                })
                              }
                              className="field h-9 w-[104px] bg-[#12151B] px-2 text-[12px] disabled:opacity-60"
                              aria-label="Field type"
                            >
                              <option value={0}>Text</option>
                              <option value={1}>Hidden</option>
                              <option value={2}>Boolean</option>
                              {field.type === 3 ? <option value={3}>Linked</option> : null}
                            </select>
                            <IconButton
                              label="Remove field"
                              tone="danger"
                              size="sm"
                              onClick={() => removeField(index)}
                              className="h-8 w-8"
                            >
                              <X className="h-3.5 w-3.5" />
                            </IconButton>
                          </div>
                          <div className="mt-2">
                            {field.type === 3 ? (
                              <p className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-1.5 text-[11.5px] text-slate-400">
                                Linked field (ID {field.linkedId ?? "—"}) — preserved automatically.
                              </p>
                            ) : field.type === 2 ? (
                              <select
                                value={field.value === "true" ? "true" : "false"}
                                onChange={(e) => updateField(index, { value: e.target.value })}
                                className="field h-9 bg-[#12151B]"
                                aria-label="Field value"
                              >
                                <option value="false">False</option>
                                <option value="true">True</option>
                              </select>
                            ) : (
                              <TextInput
                                value={field.value}
                                onChange={(e) => updateField(index, { value: e.target.value })}
                                placeholder={field.type === 1 ? "Hidden value" : "Field value"}
                                autoComplete="off"
                                spellCheck={false}
                                className={field.type === 1 ? "mono" : undefined}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Notes */}
                <Field label={form.type === 2 ? "Secure note" : "Notes"}>
                  <TextArea
                    value={form.notes}
                    onChange={(e) => patch({ notes: e.target.value })}
                    placeholder={
                      form.type === 2
                        ? "Write your note… it is encrypted before it leaves this PC."
                        : "Add any private notes for this item…"
                    }
                    className={form.type === 2 ? "min-h-[170px]" : undefined}
                  />
                </Field>
              </div>

              {/* Error + footer */}
              <div className="shrink-0 border-t border-hairline bg-[#0C0F14]/70 px-5 pb-4 pt-3">
                <AnimatePresence initial={false}>
                  {error ? (
                    <motion.div
                      initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                      animate={{ opacity: 1, height: "auto", marginBottom: 10 }}
                      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.08] px-3 py-2 text-[11.5px] leading-4 text-rose-200">
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                        <span>{error}</span>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    {mode === "edit" && item ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleDelete}
                        loading={busy === "delete"}
                        disabled={busy !== null && busy !== "delete"}
                        className={cn(
                          confirmDelete
                            ? "bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200"
                            : "text-rose-400/80 hover:bg-rose-500/10 hover:text-rose-300",
                        )}
                      >
                        {busy === "delete" ? null : <Trash2 className="h-3.5 w-3.5" />}
                        {confirmDelete ? "Click again to delete" : "Delete"}
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="md" onClick={onClose} disabled={busy !== null}>
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      loading={busy === "save"}
                      disabled={busy !== null}
                    >
                      {mode === "edit" ? "Save changes" : "Create item"}
                    </Button>
                  </div>
                </div>
              </div>
            </form>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
