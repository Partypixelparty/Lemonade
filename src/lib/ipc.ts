import { invoke } from "@tauri-apps/api/core";

import type {
  Bootstrap,
  ClipboardArmed,
  Folder,
  GenerateOptions,
  HelloStatus,
  ItemInput,
  LoginResult,
  PinStatus,
  ServerRegion,
  Settings,
  SettingsPatch,
  VaultItem,
  VaultStatus,
} from "./types";

/** Structured error thrown by every Rust command (`{ code, message }`). */
export class IpcError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "IpcError";
    this.code = code;
  }
}

function toIpcError(err: unknown): IpcError {
  if (err && typeof err === "object" && "code" in err && "message" in err) {
    const e = err as { code: unknown; message: unknown };
    return new IpcError(String(e.code), String(e.message));
  }
  if (err instanceof Error) return new IpcError("unknown", err.message);
  return new IpcError("unknown", String(err));
}

export function errorCode(err: unknown): string {
  return err instanceof IpcError ? err.code : "unknown";
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (err) {
    throw toIpcError(err);
  }
}

/**
 * Every privileged operation goes through a typed Rust command. The WebView
 * never talks HTTP to `bw serve` and has no shell/clipboard permissions.
 */
export const api = {
  bootstrap: () => call<Bootstrap>("bootstrap"),
  checkVaultStatus: () => call<VaultStatus>("check_vault_status"),

  configureServer: (region: ServerRegion, customUrl?: string | null) =>
    call<VaultStatus>("configure_server", { region, customUrl: customUrl ?? null }),

  // `method` / `code` are omitted for the first attempt. The password travels in
  // the request body of the IPC call and from there through the child's env.
  login: (email: string, password: string, method?: number | null, code?: string | null) =>
    call<LoginResult>("login", { email, password, method: method ?? null, code: code ?? null }),

  loginApiKey: (clientId: string, clientSecret: string) =>
    call<LoginResult>("login_api_key", { clientId, clientSecret }),

  logout: () => call<VaultStatus>("logout"),

  unlock: (password: string) => call<VaultStatus>("vault_unlock", { password }),
  lock: (reason?: string) => call<VaultStatus>("vault_lock", { reason: reason ?? "manual" }),
  sync: () => call<VaultStatus>("vault_sync"),

  listItems: () => call<VaultItem[]>("list_items"),
  listFolders: () => call<Folder[]>("list_folders"),
  createItem: (item: ItemInput) => call<VaultItem>("create_item", { item }),
  updateItem: (id: string, item: ItemInput) => call<VaultItem>("update_item", { id, item }),
  toggleFavorite: (id: string, favorite: boolean) => call<VaultItem>("toggle_favorite", { id, favorite }),
  deleteItem: (id: string) => call<void>("delete_item", { id }),
  getTotp: (id: string) => call<string>("get_totp", { id }),
  generateSecret: (options: GenerateOptions) => call<string>("generate_secret", { options }),

  copySecret: (text: string, label: string, ttlSecs?: number | null) =>
    call<ClipboardArmed | null>("copy_secret", { text, label, ttlSecs: ttlSecs ?? null }),
  clearClipboard: () => call<void>("clear_clipboard"),

  getSettings: () => call<Settings>("get_settings"),
  updateSettings: (patch: SettingsPatch) => call<Settings>("update_settings", { patch }),
  setCaptureProtection: (enabled: boolean) => call<Settings>("set_capture_protection", { enabled }),

  helloStatus: () => call<HelloStatus>("hello_status"),
  helloSetEnabled: (enabled: boolean) => call<HelloStatus>("hello_set_enabled", { enabled }),
  helloQuickUnlock: () => call<VaultStatus>("hello_quick_unlock"),
  helloForget: () => call<HelloStatus>("hello_forget"),

  pinStatus: () => call<PinStatus>("pin_status"),
  pinSet: (password: string, pin: string) => call<PinStatus>("pin_set", { password, pin }),
  pinDisable: () => call<PinStatus>("pin_disable"),
  pinUnlock: (pin: string) => call<VaultStatus>("pin_unlock", { pin }),

  openUri: (url: string) => call<void>("open_uri", { url }),
};
