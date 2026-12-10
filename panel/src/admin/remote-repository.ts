// Explicit extension: the Node tests import this file.
// The app's data when it is connected to the live HAKI system. Same public
// shape as AdminRepository (load, transact, subscribe…), so screens do not
// change. Each action is checked with the same reducer, then saved on the
// server; the screen shows the server's answer, never a guess.
import {
  decodeStateReport,
  encodeBackup,
  reduceAdmin,
  SIZES,
  validPercent,
  type Action,
  type AdminState,
  type BlacklistEntry,
  type Design,
  type DiscountCode,
  type Order,
  type Product,
  type Theme,
} from "./model.ts";
import { SessionError, type Inventory, type RemoteApi, type Snapshot } from "./remote-api.ts";
import {
  catalogFromProduct,
  expenseFromServer,
  expenseToServer,
  numberOrders,
  orderFromSale,
  productFromCatalog,
  saleFromOrder,
} from "./remote-mapping.ts";

type Json = Record<string, unknown>;
const PHOTO_REF = /^(private:paquetes\/[\w.-]+|https:\/\/[^\s]+)$/;

/** Shared settings kept on the server (blacklist, profile, look). */
interface Extras {
  blacklist?: BlacklistEntry[];
  profile?: { name: string; email: string; photo?: string };
  theme?: Theme;
  design?: Design;
  /** Creator codes: private, only the server checks them for the store. */
  discountCodes?: DiscountCode[];
}

export class RemoteRepository {
  private current: AdminState | null = null;
  private loading: Promise<AdminState> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private catalogVersion = "";
  private catalogRaw: Json[] = [];
  /** The public store's settings (cover, notices, collections…). */
  storeConfig: Json = {};
  private extrasUpdatedAt = "";
  /** The appearance chosen but not saved yet, and the one before it. */
  private look: Pick<AdminState, "theme" | "design"> | null = null;
  private lookBefore: Pick<AdminState, "theme" | "design"> | null = null;
  private listeners = new Set<(state: AdminState) => void>();
  repairs: string[] = [];
  private api: RemoteApi;
  constructor(api: RemoteApi) {
    this.api = api;
  }

  subscribe(listener: (state: AdminState) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private publish(state: AdminState) {
    // A look still being saved is already the one being shown.
    if (this.look) state = { ...state, ...this.look };
    this.current = state;
    this.listeners.forEach((notify) => notify(state));
    return state;
  }

  /** Builds the app's state from one snapshot of the server. */
  private fromSnapshot(snapshot: Snapshot): AdminState {
    const { numbers, next } = numberOrders(snapshot.sales);
    const orders = snapshot.sales
      .map((sale) => orderFromSale(sale, { number: numbers.get(String(sale.id)) ?? "HK-0000", archived: Boolean(sale.archivedAt) }))
      .reverse(); // newest first, like the rest of the app
    // Catalog entries without a price (the store's empty "NUEVO PRODUCTO"
    // placeholders) are not for sale yet: they stay in the catalog on the
    // server but are not listed, and are not "damaged records".
    const products = snapshot.catalog.products
      .map((raw) => productFromCatalog(raw, snapshot.inventory[String(raw.codigo ?? "").toUpperCase()]))
      .filter((product) => product.price >= 1);
    const extras = (snapshot.extras.value ?? {}) as Extras;
    this.catalogVersion = snapshot.catalog.version;
    this.catalogRaw = snapshot.catalog.products;
    this.storeConfig = snapshot.catalog.config ?? {};
    this.extrasUpdatedAt = snapshot.extras.updatedAt;
    const state: AdminState = {
      version: 1,
      scope: "haki-forma-fictional-only",
      products,
      orders,
      expenses: snapshot.expenses.map(expenseFromServer),
      profile: extras.profile ?? { name: "", email: "" },
      theme: extras.theme ?? "Claro",
      ...(extras.design ? { design: extras.design } : {}),
      members: [], // the team are real accounts now (accounts.tsx)
      blacklist: extras.blacklist ?? [],
      discountCodes: extras.discountCodes ?? [],
      // Public store setting: the store shows it on every garment.
      storeDiscount: validPercent(this.storeConfig.descuentoGeneral) ? this.storeConfig.descuentoGeneral : 0,
      nextOrderNumber: next,
    };
    // The same check as saved data: a broken record is shown apart, never crashes.
    const report = decodeStateReport(JSON.stringify(state));
    this.repairs = report.repairs;
    // decodeState rebuilds plain objects; keep the remote details on them.
    return report.state;
  }

  /** Data already fetched with the session (HttpApi.open). */
  prime(snapshot: Snapshot) {
    if (!this.current) this.current = this.fromSnapshot(snapshot);
  }
  load(): Promise<AdminState> {
    if (this.current) return Promise.resolve(this.current);
    this.loading ??= this.api
      .snapshot()
      .then((snapshot) => {
        this.current = this.fromSnapshot(snapshot);
        return this.current;
      })
      .catch((error) => {
        this.loading = null;
        throw error;
      });
    return this.loading;
  }
  /** Nothing of this session stays in memory. */
  forget() {
    this.current = null;
    this.loading = null;
    this.look = this.lookBefore = null;
  }
  /** Reloads everything from the server (another device may have saved). */
  refresh(): Promise<AdminState> {
    const operation = this.queue.then(async () => this.publish(this.fromSnapshot(await this.api.snapshot())));
    this.queue = operation.catch(() => undefined);
    return operation;
  }

  /** The appearance changes at once and is saved afterwards: choosing light or
   * dark must never wait for the server. Undone if it cannot be saved. */
  private transactLook(before: AdminState, action: Action): Promise<AdminState> {
    const next = reduceAdmin(before, action);
    if (next === before) return Promise.resolve(before);
    this.lookBefore ??= { theme: before.theme, design: before.design };
    const look = (this.look = { theme: next.theme, design: next.design });
    this.publish(next);
    const operation = this.queue.then(async () => {
      // Another choice came after this one: only the last is saved.
      if (this.look !== look) return this.current!;
      try {
        await this.saveExtras(this.current!).catch(async (error) => {
          if (error instanceof SessionError || !/cambi[oó]/i.test((error as Error).message)) throw error;
          // Another device saved something else first: on top of its data.
          this.publish(this.fromSnapshot(await this.api.snapshot()));
          await this.saveExtras(this.current!);
        });
        if (this.look === look) this.look = this.lookBefore = null;
        return this.current!;
      } catch (error) {
        if (this.look === look) {
          const back = this.lookBefore;
          this.look = this.lookBefore = null;
          if (back) this.publish({ ...this.current!, ...back });
        }
        throw error;
      }
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
  private async saveExtras(state: AdminState) {
    const extras: Extras = {
      blacklist: state.blacklist ?? [],
      discountCodes: state.discountCodes ?? [],
      profile: state.profile,
      theme: state.theme,
      ...(state.design ? { design: state.design } : {}),
    };
    const { updatedAt } = await this.api.saveExtras(extras as Json, this.extrasUpdatedAt);
    this.extrasUpdatedAt = updatedAt;
  }

  transact(action: Action): Promise<AdminState> {
    if (this.current && (action.type === "theme" || action.type === "design"))
      return this.transactLook(this.current, action);
    const operation = this.queue.then(async () => {
      const previous = await this.load();
      try {
        return this.publish(await this.save(previous, action));
      } catch (error) {
        // A conflict means another device saved first: show its data.
        if (!(error instanceof SessionError) && /cambi[oó]/i.test((error as Error).message))
          await this.api.snapshot().then((s) => this.publish(this.fromSnapshot(s))).catch(() => {});
        throw error;
      }
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }

  private productIds(state: AdminState) {
    return new Map(state.products.filter((p) => p.remoteId).map((p) => [p.code, p.remoteId!]));
  }
  private withStock(state: AdminState, inventory: Inventory): AdminState {
    return {
      ...state,
      products: state.products.map((p) => {
        const stock = inventory[p.code];
        if (!stock) return p;
        const next = Object.fromEntries(SIZES.map((s) => [s, Number(stock[s]) || 0])) as Product["stock"];
        return SIZES.every((s) => next[s] === p.stock[s]) ? p : { ...p, stock: next, revision: p.revision + 1 };
      }),
    };
  }
  private replaceOrder(state: AdminState, sale: Json, inventory?: Inventory): AdminState {
    const existing = state.orders.find((o) => o.id === sale.id);
    const order = orderFromSale(sale, { number: existing?.number ?? String(sale.numero ?? "HK-0000") });
    const orders = existing ? state.orders.map((o) => (o.id === order.id ? order : o)) : [order, ...state.orders];
    const next = { ...state, orders };
    return inventory ? this.withStock(next, inventory) : next;
  }
  private changedOrder(previous: AdminState, next: AdminState, id: string) {
    const order = next.orders.find((o) => o.id === id);
    if (!order) throw new Error("No se encontró el pedido.");
    return { order, before: previous.orders.find((o) => o.id === id) };
  }

  private async save(previous: AdminState, action: Action): Promise<AdminState> {
    switch (action.type) {
      case "save-order": {
        if (previous.orders.some((o) => o.id === action.draft.id)) return previous;
        // A photo is already on the server: its reference rides along.
        const ref = action.draft.packagePhotoId;
        if (ref !== undefined && !PHOTO_REF.test(ref)) throw new Error("La foto del paquete no es válida. Toma otra.");
        const draft = { ...action.draft, packagePhotoId: undefined };
        const next = reduceAdmin(previous, { ...action, draft });
        const order: Order = { ...next.orders.find((o) => o.id === draft.id)!, ...(ref ? { photoRef: ref } : {}) };
        delete (order as Partial<Order>).remote;
        // Exchange: the server also returns the garments sent back to the
        // stock, in the same step as the sale.
        const { sale, inventory } = await this.api.createSale(saleFromOrder(order, this.productIds(previous)));
        const saved = this.replaceOrder({ ...previous, nextOrderNumber: next.nextOrderNumber }, sale, inventory);
        // Keep the number shown in the app.
        return { ...saved, orders: saved.orders.map((o) => (o.id === order.id ? { ...o, number: order.number } : o)) };
      }
      case "package-photo": {
        if (action.photoId !== null && !PHOTO_REF.test(action.photoId)) throw new Error("La foto del paquete no es válida. Toma otra.");
        const before = previous.orders.find((o) => o.id === action.id);
        if (!before) throw new Error("No se encontró el pedido.");
        if (before.archived) throw new Error("Restaura el pedido antes de cambiar su foto.");
        const order = { ...before };
        if (action.photoId) order.photoRef = action.photoId;
        else delete order.photoRef;
        const { sale, inventory } = await this.api.updateSale(saleFromOrder(order, this.productIds(previous)), before.remote?.updatedAt);
        return this.replaceOrder(previous, sale, inventory);
      }
      case "edit-order": {
        // Same checks as on the phone; the server moves only the stock difference.
        const next = reduceAdmin(previous, action);
        const { order, before } = this.changedOrder(previous, next, action.id);
        const edited: Order = { ...order };
        delete edited.commission; // the server decides it again for the new total
        const { sale, inventory } = await this.api.updateSale(saleFromOrder(edited, this.productIds(previous)), before?.remote?.updatedAt);
        return this.replaceOrder(previous, sale, inventory);
      }
      case "status":
      case "advance-status":
      case "payment":
      case "toggle-payment": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        const { order, before } = this.changedOrder(previous, next, action.id);
        // Shown at once; the server's answer replaces it, or it is undone.
        this.publish(next);
        try {
          const { sale, inventory } = await this.api.updateSale(saleFromOrder(order, this.productIds(previous)), before?.remote?.updatedAt);
          return this.replaceOrder(previous, sale, inventory);
        } catch (error) {
          this.publish(previous);
          throw error;
        }
      }
      case "archive-order": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        const { archivedAt, inventory } = await this.api.archiveSale(action.id, previous.orders.find((o) => o.id === action.id)?.remote?.updatedAt);
        return this.withStock(
          {
            ...previous,
            orders: previous.orders.map((o) =>
              o.id === action.id ? { ...o, archived: true, remote: { ...o.remote!, payload: { ...o.remote?.payload, archivedAt } } } : o,
            ),
          },
          inventory,
        );
      }
      case "restore-order": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        const { sale, inventory } = await this.api.restoreSale(action.id, String(previous.orders.find((o) => o.id === action.id)?.remote?.payload.archivedAt ?? ""));
        return this.replaceOrder(previous, sale, inventory);
      }
      case "delete-archived-order": {
        const order = previous.orders.find((o) => o.id === action.id);
        if (!order) return previous;
        if (!order.archived) throw new Error("Solo se pueden eliminar pedidos archivados.");
        const archivedAt = String(order.remote?.payload.archivedAt ?? "");
        await this.api.purgeSale(action.id, archivedAt);
        return { ...previous, orders: previous.orders.filter((o) => o.id !== action.id) };
      }
      case "stock": {
        reduceAdmin(previous, action); // same checks (revision, whole numbers)
        const product = previous.products.find((p) => p.id === action.id)!;
        const { inventory } = await this.api.setInventory(product.code, product.remoteId, action.stock, product.stock);
        return this.withStock(previous, inventory);
      }
      case "product": {
        const next = reduceAdmin(previous, action);
        const edited = next.products.find((p) => p.id === action.product.id)!;
        const isNew = !edited.remoteId;
        const highest = this.catalogRaw.reduce((n, raw) => Math.max(n, Number(raw.id) || 0), 0);
        const record = catalogFromProduct(isNew ? { ...edited, remoteId: highest + 1 } : edited);
        // Start from the catalog exactly as the server has it, so no product
        // (not even one this app could not show) is ever dropped.
        const records = isNew
          ? [record, ...this.catalogRaw]
          : this.catalogRaw.map((raw) => (Number(raw.id) === edited.remoteId ? record : raw));
        const saved = await this.api.saveCatalog(records, this.catalogVersion);
        this.catalogVersion = saved.version;
        this.catalogRaw = saved.products;
        let inventory = saved.inventory;
        // New garments start at zero on the server.
        if (isNew && SIZES.some((size) => edited.stock[size] > 0))
          inventory = (await this.api.setInventory(edited.code, Number(record.id), edited.stock, { S: 0, M: 0, L: 0, XL: 0 })).inventory;
        return {
          ...previous,
          products: saved.products.map((raw) => productFromCatalog(raw, inventory[String(raw.codigo ?? "").toUpperCase()])),
        };
      }
      case "save-expense": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        const expense = next.expenses.find((e) => e.id === action.expense.id)!;
        const before = previous.expenses.find((e) => e.id === action.expense.id);
        const saved = await this.api.saveExpense(expenseToServer({ ...expense, remote: before?.remote }), !before, before?.remote?.updatedAt);
        const fresh = expenseFromServer(saved.expense);
        return {
          ...previous,
          expenses: before ? previous.expenses.map((e) => (e.id === fresh.id ? fresh : e)) : [fresh, ...previous.expenses],
        };
      }
      case "delete-expense": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        await this.api.deleteExpense(action.id, previous.expenses.find((e) => e.id === action.id)?.remote?.updatedAt);
        return next;
      }
      case "save-blacklist":
      case "delete-blacklist":
      case "profile":
      case "profile-photo":
      case "theme":
      case "design":
      case "save-discount-code":
      case "delete-discount-code": {
        const next = reduceAdmin(previous, action);
        if (next === previous) return previous;
        await this.saveExtras(next);
        return next;
      }
      case "store-discount": {
        // Public: kept in the store settings (merged, nothing else changes).
        const next = reduceAdmin(previous, action);
        const saved = await this.api.saveStoreConfig({ descuentoGeneral: next.storeDiscount ?? 0 }, this.catalogVersion);
        this.catalogVersion = saved.version;
        this.storeConfig = saved.config;
        return next;
      }
      case "member":
        throw new Error("El equipo se gestiona con cuentas reales.");
      case "restore-backup":
        throw new Error("Restaurar un respaldo no está disponible mientras la app usa los datos reales.");
    }
  }

  /** Package photos go straight to the private folder on the server. */
  async savePhoto(dataUri: string): Promise<string> {
    const base64 = dataUri.replace(/^data:image\/jpeg;base64,/, "");
    const { ref } = await this.api.upload(base64, "package");
    return ref;
  }
  /** Saves only the changed store settings; the rest stay as they are. Goes
   * through the same queue as every other change. */
  saveStoreConfig(changes: Json): Promise<Json> {
    const operation = this.queue.then(async () => {
      await this.load();
      try {
        const saved = await this.api.saveStoreConfig(changes, this.catalogVersion);
        this.catalogVersion = saved.version;
        this.storeConfig = saved.config;
        return saved.config;
      } catch (error) {
        if (/cambi[oó]/i.test((error as Error).message))
          await this.api.snapshot().then((s) => this.publish(this.fromSnapshot(s))).catch(() => {});
        throw error;
      }
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
  /** Store (catalog) photos are public: the storefront shows them. */
  async saveCatalogPhoto(dataUri: string): Promise<string> {
    const base64 = dataUri.replace(/^data:image\/jpeg;base64,/, "");
    return (await this.api.upload(base64, "catalog")).ref;
  }
  photoUrl(ref: string, orderId: string) {
    return this.api.photoUrl(ref, orderId);
  }
  /** A copy of what the app shows (photos stay on the server). */
  async exportBackup(exportedAt: string): Promise<string> {
    return encodeBackup(await this.load(), exportedAt);
  }
  async restoreBackup(_state?: AdminState): Promise<AdminState> {
    throw new Error("Restaurar un respaldo no está disponible mientras la app usa los datos reales.");
  }
  async storedText() {
    return null;
  }
  async recoveryCopy() {
    return null;
  }
}
