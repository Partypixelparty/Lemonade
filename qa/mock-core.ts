import { emit } from "./mock-event";

type AnyRecord = Record<string, any>;

const folders: AnyRecord[] = [
  { id: "f1", name: "Work", object: "folder" },
  { id: "f2", name: "Personal", object: "folder" },
  { id: "f3", name: "Financial", object: "folder" },
  { id: "f4", name: "A very long folder name that should truncate correctly in the sidebar", object: "folder" },
];

const items: AnyRecord[] = [
  {
    id: "1", type: 1, name: "GitHub", favorite: true, folderId: "f1",
    login: { username: "alex.lemon@example.com", password: "Sup3rS3cret!Pass", uris: [{ uri: "https://github.com/login", match: 0 }], totp: "JBSWY3DPEHPK3PXP" },
    fields: [{ name: "Recovery code", value: "8842-1109", type: 0 }, { name: "Backup PIN", value: "123456", type: 1 }, { name: "SSO enabled", value: "true", type: 2 }],
    notes: "Personal account — rotate password every 6 months.\nSecond line of notes for testing wrapping.",
    revisionDate: "2026-11-02T14:22:00Z", creationDate: "2024-02-11T10:00:00Z",
  },
  {
    id: "2", type: 1, name: "Google Workspace — very long account name for layout testing", favorite: false, folderId: "f1",
    login: { username: "alex@workspace.example.org", password: "another-long-password-123!", uris: [{ uri: "https://accounts.google.com" }, { uri: "https://mail.google.com" }] },
    notes: "",
  },
  {
    id: "3", type: 3, name: "Visa Platinum", favorite: true, folderId: "f3",
    card: { cardholderName: "ALEX LEMON", brand: "Visa", number: "4111111111111111", expMonth: "11", expYear: "2029", code: "123" },
    revisionDate: "2026-08-01T00:00:00Z",
  },
  {
    id: "4", type: 4, name: "Personal identity", favorite: false, folderId: "f2",
    identity: { firstName: "Alex", lastName: "Lemon", company: "Acme Corp", email: "alex@example.com", phone: "+1 555 010 4242", address1: "123 Citrus Ave", city: "Zurich", postalCode: "8001", country: "Switzerland", ssn: "000-00-0000" },
  },
  {
    id: "5", type: 2, name: "Wi-Fi recovery codes", favorite: false, folderId: "f2",
    notes: "SSID: Home-5G\nPassword: correct-horse-battery-staple\n\nExtra note with a very long line to verify wrapping behaviour in the notes panel.",
  },
  {
    id: "6", type: 1, name: "Netflix", favorite: false, folderId: "f2",
    login: { username: "family@example.com", password: "movie-pass", uris: [{ uri: "https://netflix.com/login" }] },
  },
  {
    id: "7", type: 1, name: "AWS Console (root)", favorite: true, folderId: "f1",
    login: { username: "aws-root@example.com", password: "with spaces & symbols: <b>\"' é 😀", uris: [{ uri: "https://console.aws.amazon.com" }], totp: "ABCD1234EFGH5678" },
  },
  {
    id: "8", type: 3, name: "Mastercard — backup card", favorite: false, folderId: "f3",
    card: { cardholderName: "A LEMON", brand: "Mastercard", number: "5555555555554444", expMonth: "03", expYear: "2028", code: "999" },
  },
  {
    id: "9", type: 1, name: "Bitwarden", favorite: true, folderId: "f1",
    login: { username: "alex@example.com", password: "bitwarden-master-password", uris: [{ uri: "https://vault.bitwarden.com" }] },
  },
  {
    id: "10", type: 1, name: "Local dev server", favorite: false, folderId: "",
    login: { username: "admin", password: "dev", uris: [{ uri: "http://127.0.0.1:8080" }] },
  },
  {
    id: "11", type: 2, name: "Emergency sheet", favorite: false, folderId: "",
    notes: "Keep this updated.\n- Recovery key: ABCDEF\n- Support phone: +1 555 010 0000",
  },
  {
    id: "12", type: 1, name: "University portal", favorite: false, folderId: "f4",
    login: { username: "a.lemon@students.example.edu", password: "school-pass", uris: [{ uri: "https://portal.university.example.edu/login?return=/home" }] },
  },
];

const DEFAULT_SETTINGS = {
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  captureProtection: true,
  lockOnMinimize: true,
  lockOnSuspend: true,
  helloQuickUnlock: false,
  compactSidebar: false,
  showFavorites: true,
  showTypes: true,
  showFolders: true,
  showFavicons: false,
};

let settings: AnyRecord = { ...DEFAULT_SETTINGS };
let hello: AnyRecord = { available: true, enabled: false, hasCredential: false, reason: null };
const versions = { app: "1.0.0", bw: "2026.11.2", tauri: "2.13.1" };

const phase = () => (localStorage.getItem("qa-phase") || "unlocked") as "unlocked" | "locked" | "unauthenticated";

function status(forced?: string): AnyRecord {
  const state = forced ?? phase();
  return {
    serverUrl: "https://vault.bitwarden.com",
    lastSync: "2026-12-17T20:15:00Z",
    userEmail: "alex.lemon@example.com",
    userId: "user-123",
    status: state,
  };
}

let clipboardTimer: number | undefined;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export async function invoke<T>(cmd: string, args: AnyRecord = {}): Promise<T> {
  switch (cmd) {
    case "bootstrap":
      return clone({ vault: status(), settings, hello, versions, dataDir: "C:\\Users\\Alex\\AppData\\Roaming\\Lemonade" }) as T;
    case "check_vault_status":
      return status() as T;
    case "configure_server":
      return status("unauthenticated") as T;
    case "login":
      if (args.code || args.method === undefined) {
        if (args.password === "wrong") throw { code: "login_failed", message: "Username or password is incorrect. Try again." };
        return { status: "unlocked", message: null, vault: status("unlocked") } as T;
      }
      return { status: "two_factor_required", message: "Enter the code from your authenticator app.", vault: null } as T;
    case "login_api_key":
      return { status: "locked", message: "API key accepted. Unlock the vault with your master password.", vault: status("locked") } as T;
    case "logout":
      localStorage.setItem("qa-phase", "unauthenticated");
      return status("unauthenticated") as T;
    case "vault_unlock":
      if (args.password === "wrong") throw { code: "unlock_failed", message: "Incorrect master password. Check Caps Lock and try again." };
      localStorage.setItem("qa-phase", "unlocked");
      return status("unlocked") as T;
    case "vault_lock":
      localStorage.setItem("qa-phase", "locked");
      emit("vault:locked", { reason: args.reason || "manual" });
      return status("locked") as T;
    case "vault_sync":
      return status() as T;
    case "list_items":
      return clone(items) as T;
    case "list_folders":
      return clone(folders) as T;
    case "create_item": {
      const created = { ...args.item, id: `new-${Date.now()}`, revisionDate: new Date().toISOString() };
      items.unshift(created);
      return clone(created) as T;
    }
    case "update_item": {
      const index = items.findIndex((item) => item.id === args.id);
      if (index < 0) throw { code: "not_found", message: "Item not found." };
      items[index] = { ...items[index], ...args.item, id: args.id };
      return clone(items[index]) as T;
    }
    case "toggle_favorite": {
      const index = items.findIndex((item) => item.id === args.id);
      if (index < 0) throw { code: "not_found", message: "Item not found." };
      items[index] = { ...items[index], favorite: !!args.favorite };
      return clone(items[index]) as T;
    }
    case "delete_item": {
      const index = items.findIndex((item) => item.id === args.id);
      if (index >= 0) items.splice(index, 1);
      return undefined as T;
    }
    case "get_totp":
      return "482 913" as T;
    case "generate_secret":
      return "g7#Kp2!Zq9@Lm4&rT1vX" as T;
    case "copy_secret": {
      if (clipboardTimer) clearTimeout(clipboardTimer);
      const ttl = args.ttlSecs ?? settings.clipboardClearSeconds;
      const expiresAt = Date.now() + ttl * 1000;
      if (ttl > 0) {
        const armed = { label: args.label, expiresAt, ttlSeconds: ttl };
        emit("clipboard:armed", armed);
        clipboardTimer = window.setTimeout(() => {
          emit("clipboard:cleared", { label: args.label, cleared: true, reason: "timeout" });
        }, ttl * 1000);
        return armed as T;
      }
      emit("clipboard:cleared", { label: args.label, cleared: true, reason: "manual" });
      return null as T;
    }
    case "clear_clipboard":
      emit("clipboard:cleared", { label: "", cleared: true, reason: "manual" });
      return undefined as T;
    case "get_settings":
      return clone(settings) as T;
    case "update_settings": {
      const { helloQuickUnlock: _ignored, ...rest } = args.patch ?? {};
      settings = { ...settings, ...rest };
      return clone(settings) as T;
    }
    case "set_capture_protection":
      settings = { ...settings, captureProtection: args.enabled };
      return clone(settings) as T;
    case "hello_status":
      return clone(hello) as T;
    case "hello_set_enabled":
      hello = { ...hello, enabled: args.enabled };
      settings = { ...settings, helloQuickUnlock: args.enabled };
      return clone(hello) as T;
    case "hello_forget":
      hello = { ...hello, hasCredential: false };
      return clone(hello) as T;
    case "hello_quick_unlock":
      localStorage.setItem("qa-phase", "unlocked");
      return status("unlocked") as T;
    case "pin_status":
      return { enabled: localStorage.getItem("qa-pin") !== null, attemptsLeft: 5 } as T;
    case "pin_set":
      localStorage.setItem("qa-pin", String(args.pin));
      return { enabled: true, attemptsLeft: 5 } as T;
    case "pin_disable":
      localStorage.removeItem("qa-pin");
      return { enabled: false, attemptsLeft: 5 } as T;
    case "pin_unlock":
      if (localStorage.getItem("qa-pin") !== args.pin) {
        throw { code: "pin_incorrect", message: "Wrong PIN. 4 attempts left." };
      }
      localStorage.setItem("qa-phase", "unlocked");
      return status("unlocked") as T;
    case "open_uri":
      console.log("[qa] open_uri", args.url);
      return undefined as T;
    default:
      console.warn("[qa] unhandled command", cmd, args);
      return undefined as T;
  }
}
