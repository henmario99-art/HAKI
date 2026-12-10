// Explicit extension: the Node tests import this file.
// Talks to the live HAKI system through its own site (Netlify). The session
// lives only in an HttpOnly cookie there: no token ever reaches this code.
import type { Storage } from "./repository.ts";

/** Web: the site the panel is open on. Native: the panel's address. */
const ORIGIN =
  process.env.EXPO_OS === "web" ? "" : process.env.EXPO_PUBLIC_HAKI_PANEL_ORIGIN || "https://haki-sv.netlify.app";
/** Where earlier versions kept a token: erased when the app opens. */
const OLD_TOKEN_KEY = "@haki/admin/session/v1";

type Json = Record<string, unknown>;
export interface Snapshot {
  sales: Json[];
  expenses: Json[];
  inventory: Record<string, Record<string, number>>;
  catalog: { config: Json; products: Json[]; version: string };
  extras: { value: Json; updatedAt: string };
}
export type Inventory = Snapshot["inventory"];

/** The session ended or never started: the app shows the login. */
export class SessionError extends Error {
  constructor(message = "Tu sesión terminó. Vuelve a iniciar sesión.") {
    super(message);
    this.name = "SessionError";
  }
}

/** The server asks for a fresh verification code before this action. */
export class ReauthError extends Error {
  constructor(message = "Confirma tu código de verificación para continuar.") {
    super(message);
    this.name = "ReauthError";
  }
}

export type Role = "propietario" | "vendedor" | "operaciones" | "personalizado";
export interface Session {
  accountId: string;
  name: string;
  email: string;
  role: Role;
  permissions: string[];
}
export interface Account {
  id: string;
  email: string;
  name: string;
  role: Role;
  permissions: string[];
  status: string;
  lastLoginAt: string | null;
  sessions: number;
}
export interface AuditEntry {
  id: number;
  at: string;
  accountName: string;
  action: string;
  target: string;
}
export interface Enrollment {
  challenge: string;
  email: string;
  name: string;
  secret: string;
  otpauth: string;
}

/** Everything the app needs from the server (a fake one is used in tests). */
export interface RemoteApi {
  snapshot(): Promise<Snapshot>;
  createSale(sale: Json): Promise<{ sale: Json; inventory: Inventory }>;
  updateSale(sale: Json, expectedUpdatedAt?: string): Promise<{ sale: Json; inventory: Inventory }>;
  archiveSale(id: string, expectedUpdatedAt?: string): Promise<{ archivedAt: string; inventory: Inventory }>;
  restoreSale(id: string, archivedAt: string): Promise<{ sale: Json; inventory: Inventory }>;
  purgeSale(id: string, archivedAt: string): Promise<void>;
  saveExpense(expense: Json, isNew: boolean, expectedUpdatedAt?: string): Promise<{ expense: Json }>;
  deleteExpense(id: string, expectedUpdatedAt?: string): Promise<void>;
  saveCatalog(products: Json[], expectedVersion: string): Promise<{ products: Json[]; version: string; inventory: Inventory }>;
  setInventory(productCode: string, productId: number | undefined, stock: Json, expectedStock: Json): Promise<{ inventory: Inventory }>;
  /** The server decides where it goes and checks it is an image. */
  upload(base64: string, kind: "package" | "catalog"): Promise<{ ref: string }>;
  /** A short link, only for a photo of that order. */
  photoUrl(ref: string, orderId: string): Promise<string>;
  saveExtras(value: Json, expectedUpdatedAt: string): Promise<{ updatedAt: string }>;
  /** Store settings only; merged onto the saved ones on the server. */
  saveStoreConfig(config: Json, expectedVersion: string): Promise<{ config: Json; version: string }>;
}

export class HttpApi implements RemoteApi {
  session: Session | null = null;
  private askCode: (() => Promise<void>) | null = null;
  private onSessionEnd: (() => void) | null = null;
  private storage: Storage & { removeItem?(key: string): Promise<void> };
  constructor(storage: Storage & { removeItem?(key: string): Promise<void> }) {
    this.storage = storage;
  }
  /** The app: how to ask for a code, and what to do when the session ends. */
  listen(askCode: () => Promise<void>, onSessionEnd: () => void) {
    this.askCode = askCode;
    this.onSessionEnd = onSessionEnd;
  }
  private async request<T>(path: string, method: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${ORIGIN}/.netlify/functions/${path}`, {
        method,
        credentials: ORIGIN ? "include" : "same-origin",
        cache: "no-store",
        headers: { "x-haki-panel": "1", ...(body === undefined ? {} : { "content-type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new Error("No hay conexión. Revisa el internet e inténtalo de nuevo.");
    }
    const data = (await response.json().catch(() => ({}))) as Json;
    if (response.ok) return data as T;
    const message = typeof data.error === "string" ? data.error : `El servidor respondió ${response.status}.`;
    if (data.code === "reauth") throw new ReauthError(message);
    // While signing in, 401 is a wrong password or code, not an ended session.
    if (response.status === 401 && this.session) throw new SessionError();
    throw new Error(message);
  }
  /** One call with the session; asks for the code once if the server wants it. */
  private async call<T>(path: string, method: string, body?: unknown): Promise<T> {
    if (!this.session) throw new SessionError();
    try {
      return await this.request<T>(path, method, body);
    } catch (error) {
      if (error instanceof SessionError) {
        this.session = null;
        this.onSessionEnd?.();
      }
      if (!(error instanceof ReauthError) || !this.askCode) throw error;
      await this.askCode();
      return this.request<T>(path, method, body);
    }
  }
  private data<T>(mode: string, method: string, body?: unknown) {
    return this.call<T>(`panel?mode=${mode}`, method, body);
  }
  private account<T>(mode: string, body: object = {}) {
    return this.call<T>(`auth?mode=${mode}`, "POST", body);
  }

  // ---- access
  async hasSession() {
    await this.storage.removeItem?.(OLD_TOKEN_KEY).catch(() => {});
    const info = await this.request<{ authenticated?: boolean; session?: Session }>("auth", "GET");
    this.session = (info.authenticated && info.session) || null;
    return Boolean(this.session);
  }
  /** On opening: asks for the session and the data at the same time, so the
   * logo waits for one trip to the server instead of two. The server still
   * gives data only with a session; without one the early answer is dropped.
   * Null: no session. */
  async open(): Promise<Snapshot | null> {
    const early = this.request<Snapshot>("panel?mode=snapshot", "GET");
    early.catch(() => {});
    if (!(await this.hasSession())) return null;
    // Anything unusual (a code asked for, an error): the normal way.
    return early.catch(() => this.snapshot());
  }
  /** Email and password open the session (null). A server that still asks for the
   * code gives a challenge for that second step instead. */
  async login(email: string, password: string): Promise<string | null> {
    const done = await this.request<{ session?: Session; challenge?: string }>("auth?mode=login", "POST", { email, password });
    if (done.session) {
      this.session = done.session;
      return null;
    }
    if (!done.challenge) throw new Error("No se pudo iniciar sesión. Inténtalo de nuevo.");
    return done.challenge;
  }
  async verify(challenge: string, code: string) {
    this.session = (await this.request<{ session: Session }>("auth?mode=mfa", "POST", { challenge, code })).session;
  }
  startEnrollment(invite: string) {
    return this.request<Enrollment>("auth?mode=alta", "POST", { invite });
  }
  async finishEnrollment(invite: string, challenge: string, password: string, code: string) {
    const done = await this.request<{ session: Session; recoveryCodes: string[] }>("auth?mode=alta-confirmar", "POST", { invite, challenge, password, code });
    this.session = done.session;
    return done.recoveryCodes;
  }
  /** Ends the session on the server; if it cannot, it says so. */
  async logout() {
    await this.request("auth?mode=logout", "POST", {});
    this.session = null;
  }
  async confirmCode(code: string) {
    await this.request("auth?mode=reauth", "POST", { code });
  }
  async changePassword(password: string) {
    await this.account("password", { password });
  }
  async accounts() {
    return (await this.account<{ accounts: Account[] }>("accounts")).accounts;
  }
  async createAccount(account: { email: string; name: string; role: Role; permissions: string[] }) {
    return (await this.account<{ id: string; invite: string }>("account-create", account)).invite;
  }
  async updateAccount(account: { id: string; name: string; role: Role; permissions: string[]; active: boolean }) {
    await this.account("account-update", account);
  }
  async inviteAgain(id: string) {
    return (await this.account<{ invite: string }>("account-invite", { id })).invite;
  }
  async closeSessions(id: string) {
    await this.account("sessions-close", { id });
  }
  async audit(before?: number) {
    return (await this.account<{ entries: AuditEntry[] }>("audit", before ? { before } : {})).entries;
  }
  /** Permission, a recent code and the log, before a file leaves the panel. */
  async authorizeExport(kind: string) {
    await this.account("export", { kind });
  }

  // ---- data
  snapshot() {
    return this.data<Snapshot>("snapshot", "GET");
  }
  createSale(sale: Json) {
    return this.data<{ sale: Json; inventory: Inventory }>("sale", "POST", { sale });
  }
  updateSale(sale: Json, expectedUpdatedAt?: string) {
    return this.data<{ sale: Json; inventory: Inventory }>("sale", "PUT", { sale, expectedUpdatedAt });
  }
  archiveSale(id: string, expectedUpdatedAt?: string) {
    return this.data<{ archivedAt: string; inventory: Inventory }>("archive", "POST", { id, expectedUpdatedAt });
  }
  restoreSale(id: string, archivedAt: string) {
    return this.data<{ sale: Json; inventory: Inventory }>("restore", "POST", { id, archivedAt });
  }
  async purgeSale(id: string, archivedAt: string) {
    await this.data("purge", "POST", { id, archivedAt });
  }
  saveExpense(expense: Json, isNew: boolean, expectedUpdatedAt?: string) {
    return this.data<{ expense: Json }>("expense", isNew ? "POST" : "PUT", { expense, expectedUpdatedAt });
  }
  async deleteExpense(id: string, expectedUpdatedAt?: string) {
    await this.data("expense", "DELETE", { id, expectedUpdatedAt });
  }
  saveCatalog(products: Json[], expectedVersion: string) {
    return this.data<{ products: Json[]; version: string; inventory: Inventory }>("catalog", "PUT", { products, expectedVersion });
  }
  setInventory(productCode: string, productId: number | undefined, stock: Json, expectedStock: Json) {
    return this.data<{ inventory: Inventory }>("inventory", "PUT", { productCode, productId, stock, expectedStock });
  }
  upload(base64: string, kind: "package" | "catalog") {
    return this.data<{ ref: string }>(`upload-${kind}`, "POST", { base64 });
  }
  async photoUrl(ref: string, orderId: string) {
    if (/^https:\/\//.test(ref)) return ref;
    return (await this.data<{ url: string }>("photo", "POST", { ref, orderId })).url;
  }
  saveExtras(value: Json, expectedUpdatedAt: string) {
    return this.data<{ updatedAt: string }>("extras", "PUT", { value, expectedUpdatedAt });
  }
  saveStoreConfig(config: Json, expectedVersion: string) {
    return this.data<{ config: Json; version: string }>("store-config", "PUT", { config, expectedVersion });
  }
}
