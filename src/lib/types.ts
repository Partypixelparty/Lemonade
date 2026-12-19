// Shared types mirroring the Rust models (serde camelCase).

export type VaultStatusValue = "unauthenticated" | "locked" | "unlocked";

export interface VaultStatus {
  serverUrl: string | null;
  lastSync: string | null;
  userEmail: string | null;
  userId?: string | null;
  status: VaultStatusValue;
}

export interface LoginResult {
  status: "unlocked" | "locked" | "two_factor_required";
  message: string | null;
  vault: VaultStatus | null;
}

export interface Settings {
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  captureProtection: boolean;
  lockOnMinimize: boolean;
  lockOnSuspend: boolean;
  helloQuickUnlock: boolean;
  compactSidebar: boolean;
  showFavorites: boolean;
  showTypes: boolean;
  showFolders: boolean;
  showFavicons: boolean;
}

export type SettingsPatch = Partial<Omit<Settings, "helloQuickUnlock">>;

export const DEFAULT_SETTINGS: Settings = {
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

export interface HelloStatus {
  available: boolean;
  enabled: boolean;
  hasCredential: boolean;
  reason: string | null;
}

export interface PinStatus {
  enabled: boolean;
  attemptsLeft: number;
}

export interface Versions {
  app: string;
  bw: string | null;
  tauri: string;
}

export interface Bootstrap {
  vault: VaultStatus;
  settings: Settings;
  hello: HelloStatus;
  versions: Versions;
  dataDir: string;
}

export type ItemType = 1 | 2 | 3 | 4;

export interface LoginUri {
  uri: string | null;
  match?: number | null;
}

export interface LoginData {
  uris?: LoginUri[] | null;
  username?: string | null;
  password?: string | null;
  totp?: string | null;
  passwordRevisionDate?: string | null;
}

export interface CardData {
  cardholderName?: string | null;
  brand?: string | null;
  number?: string | null;
  expMonth?: string | null;
  expYear?: string | null;
  code?: string | null;
}

export interface IdentityData {
  title?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  address1?: string | null;
  address2?: string | null;
  address3?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  company?: string | null;
  email?: string | null;
  phone?: string | null;
  ssn?: string | null;
  username?: string | null;
  passportNumber?: string | null;
  licenseNumber?: string | null;
}

export interface CustomField {
  name?: string | null;
  value?: string | null;
  type: number; // 0 text, 1 hidden, 2 boolean, 3 linked
  linkedId?: number | null;
}

export interface VaultItem {
  object?: string | null;
  id: string;
  organizationId?: string | null;
  folderId?: string | null;
  collectionIds?: string[] | null;
  type: ItemType;
  reprompt?: number | null;
  name: string;
  notes?: string | null;
  favorite: boolean;
  login?: LoginData | null;
  secureNote?: { type: number } | null;
  card?: CardData | null;
  identity?: IdentityData | null;
  fields?: CustomField[] | null;
  attachments?: unknown[] | null;
  revisionDate?: string | null;
  creationDate?: string | null;
  deletedDate?: string | null;
}

export interface Folder {
  object?: string | null;
  id: string;
  name: string;
  revisionDate?: string | null;
}

export interface LoginUriInput {
  uri: string;
  match?: number | null;
}

export interface LoginInput {
  uris: LoginUriInput[];
  username?: string | null;
  password?: string | null;
  totp?: string | null;
}

export interface CardInput {
  cardholderName?: string | null;
  brand?: string | null;
  number?: string | null;
  expMonth?: string | null;
  expYear?: string | null;
  code?: string | null;
}

export type IdentityInput = Omit<IdentityData, "linkedId">;

export interface FieldInput {
  name?: string | null;
  value?: string | null;
  type: number;
  linkedId?: number | null;
}

export interface ItemInput {
  type: ItemType;
  name: string;
  notes?: string | null;
  favorite: boolean;
  folderId?: string | null;
  organizationId?: string | null;
  collectionIds?: string[] | null;
  reprompt?: number | null;
  login?: LoginInput | null;
  card?: CardInput | null;
  identity?: IdentityInput | null;
  fields: FieldInput[];
}

export interface GenerateOptions {
  kind: "password" | "passphrase";
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  special: boolean;
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export const DEFAULT_GENERATE_OPTIONS: GenerateOptions = {
  kind: "password",
  length: 20,
  uppercase: true,
  lowercase: true,
  number: true,
  special: true,
  words: 5,
  separator: "-",
  capitalize: true,
  includeNumber: true,
};

export interface ClipboardArmed {
  label: string;
  expiresAt: number;
  ttlSeconds: number;
}

export type ClipboardState = ClipboardArmed;

export type ServerRegion = "us" | "eu" | "custom";

export type Category = "all" | "favorites" | "login" | "card" | "identity" | "note";

export type VaultView =
  | { type: "category"; category: Category }
  | { type: "folder"; folderId: string };

export interface TwoFactorMethodOption {
  value: number;
  label: string;
  hint: string;
}

export const TWO_FACTOR_METHODS: TwoFactorMethodOption[] = [
  { value: 0, label: "Authenticator app", hint: "6-digit TOTP code" },
  { value: 1, label: "Email code", hint: "Sent to your account email" },
  { value: 2, label: "Duo", hint: "Duo Security passcode" },
];
