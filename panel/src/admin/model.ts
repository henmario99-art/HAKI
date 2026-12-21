import type { Framing } from "./framing.ts";

export const SIZES = ["S", "M", "L", "XL"] as const;
export type Size = (typeof SIZES)[number];
export type Stock = Record<Size, number>;
export const ORDER_STATUSES = [
  "Tomado",
  "Empacado",
  "En camino",
  "Entregado",
  "No retirado",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Payment = "Pendiente" | "En caja";
export type Channel = "WhatsApp" | "Instagram" | "Messenger";
export const CARRIERS = ["Pedidos Express", "C807", "Delivery", "Otro"] as const;
export type Carrier = (typeof CARRIERS)[number];
/** What a record looked like on the server, kept so saving never drops the
 * fields this app does not use (see remote-mapping.ts). */
export interface RemoteInfo {
  payload: Record<string, unknown>;
  updatedAt?: string;
}
export type Theme = "Claro" | "Oscuro";
/** App look: "Clásico" with the black header, or "Aire" with a soft one.
 * Only colours change; every function and animation is shared. */
export const DESIGNS = ["Clásico", "Aire"] as const;
export type Design = (typeof DESIGNS)[number];
export const EXPENSE_CATEGORIES = [
  "Guías",
  "Stickers",
  "Papel",
  "Empaques",
  "Publicidad",
  "Transporte",
  "Servicios",
  "Otros",
] as const;
export const EXPENSE_METHODS = [
  "Sin especificar",
  "Efectivo",
  "Transferencia",
  "Tarjeta",
  "Otro",
] as const;
export interface Expense {
  id: string;
  date: string;
  category: (typeof EXPENSE_CATEGORIES)[number];
  description: string;
  amount: number;
  method: (typeof EXPENSE_METHODS)[number];
  notes: string;
  revision: number;
  remote?: RemoteInfo;
}
export interface Product {
  id: string;
  name: string;
  code: string;
  price: number;
  stock: Stock;
  revision: number;
  category: string;
  description: string;
  photos: number[];
  visible: boolean;
  variant: string;
  categories: string[];
  colors: string[];
  sizeGuide: string;
  availableLabel: string;
  soldOutLabel: string;
  featured: boolean;
  badge: string;
  /** The garment's own discount in percent; missing = the store-wide one
   * (0 = never discounted). */
  discount?: number;
  /** Server data: numeric catalog id, photo URLs and the original record. */
  remoteId?: number;
  images?: string[];
  /** How the cover photo (images[0]) is framed on the store. */
  framing?: Framing;
  remote?: RemoteInfo;
}
export interface Item {
  productId: string;
  size: Size;
  quantity: number;
}
export interface OrderItem extends Item {
  name: string;
  code: string;
  unitPrice: number;
}
export interface Draft {
  id: string;
  items: Item[];
  customer: string;
  destination: string;
  pickupDate: string;
  /** Empty until chosen: a new order has no origin by default. */
  channel: Channel | "";
  /** Empty until chosen, as the origin. */
  carrier: Carrier | "";
  shipping: string;
  payment: Payment;
  /** Free notes about the sale (optional). */
  notes?: string;
  /** Package photo taken while creating the order (optional, one): the id of
   * a photo already kept in the photo store, never the image itself. */
  packagePhotoId?: string;
  /** Garment exchange: the id of the order being exchanged. The new garments
   * are free; only the shipping is charged. */
  exchangeOf?: string;
  /** Exchange: the garments the customer sends back (some or all of the
   * original order). They return to the stock when the exchange is saved. */
  returnedItems?: Item[];
  /** Creator code typed for the order (optional). */
  discountCode?: string;
  /** A discount in percent, 1 to 90, written for this order (optional). It
   * lowers the price of each garment; the server lets only accounts allowed
   * to adjust prices save it. */
  discountPercent?: string;
  /** Mario (18/12): a price typed for a garment in this order, by
   * "productId:size", in dollars. Empty or missing: its usual price. The
   * server lets only accounts allowed to adjust prices save a lower one. */
  prices?: Record<string, string>;
}
/** The price typed for a line of the order, in cents, if there is one. */
export function typedPrice(draft: Pick<Draft, "prices">, item: Pick<Item, "productId" | "size">): number | undefined {
  const text = (draft.prices?.[`${item.productId}:${item.size}`] ?? "").trim();
  if (!text) return undefined;
  try {
    return parseMoney(text);
  } catch {
    return undefined;
  }
}
/** The percent of the order's own discount: 0 when none or not valid. */
export function draftPercent(draft: Pick<Draft, "discountPercent" | "exchangeOf">) {
  if (draft.exchangeOf) return 0;
  const text = (draft.discountPercent ?? "").trim();
  if (!/^\d{1,2}$/.test(text)) return 0;
  const n = Number(text);
  return n >= 1 && n <= 90 ? n : 0;
}
export interface Order {
  id: string;
  number: string;
  createdDate: string;
  customer: string;
  destination: string;
  pickupDate: string;
  channel: Channel;
  carrier: Carrier;
  items: OrderItem[];
  shipping: number;
  subtotal: number;
  total: number;
  payment: Payment;
  status: OrderStatus;
  receivedAt?: string;
  /** Set while a paid order is "No retirado": when the money had come in.
   * Leaving "No retirado" brings the payment back as it was. */
  heldReceivedAt?: string;
  /** Free notes about the sale. */
  notes?: string;
  /** Package photo: id of a small JPEG kept in the photo store (files on the
   * phone, IndexedDB on the web), so the images never weigh on the state. */
  packagePhotoId?: string;
  /** Legacy and backup files only: the JPEG itself as a data URI. Saved data
   * is moved to the photo store when it loads (see extractInlinePhotos). */
  packagePhoto?: string;
  /** Garment exchange: id of the order this one replaces (free garments,
   * shipping only). */
  exchangeOf?: string;
  /** Exchange: the garments the customer sent back, already added to the stock. */
  returned?: OrderItem[];
  /** Creator code used (free encomienda shipping). */
  discountCode?: string;
  /** Archived: hidden from lists and totals, its garments back in stock. */
  archived?: boolean;
  /** Server data: the photo's address (public URL or "private:<path>"). */
  photoRef?: string;
  /** Server data: the C807 commission as it was charged (cents). */
  commission?: number;
  /** Server data: the original record and its version. */
  remote?: RemoteInfo;
}

/** Orders that still hold their garments and their money: not archived and
 * not "No retirado" (which works as a cancellation: stock and balance return). */
export const holdsSale = (order: Pick<Order, "status" | "archived">) =>
  !order.archived && order.status !== "No retirado";
/** Cobros only lists orders already picked up ("Entregado") and never one
 * that was cancelled ("No retirado") or archived. */
export const collectible = (order: Pick<Order, "status" | "archived">) =>
  !order.archived && order.status === "Entregado";
/** The status one tap moves an order to. It stops at "Entregado": "No
 * retirado" cancels the sale, so it is only chosen on purpose (and confirmed). */
export function nextStatus(status: OrderStatus): OrderStatus | undefined {
  const next = ORDER_STATUSES[ORDER_STATUSES.indexOf(status) + 1];
  return next === "No retirado" ? undefined : next;
}
export const NOTES_MAX = 500;
/** Longest names and places accepted for NEW data (older data is kept). */
export const TEXT_MAX = { name: 120, place: 200 } as const;
/** A 640 px JPEG at low quality is ~35–70 KB; this leaves headroom. */
export const PACKAGE_PHOTO_MAX_CHARS = 120_000;
export interface Member {
  id: string;
  name: string;
  role: "Vendedor" | "Operaciones" | "Personalizado";
  sales: boolean;
  inventory: boolean;
  collections: boolean;
}
export interface AdminState {
  version: 1;
  scope: "haki-forma-fictional-only";
  products: Product[];
  orders: Order[];
  expenses: Expense[];
  /** `photo`: one optimized JPEG avatar as a data URI (optional). */
  profile: { name: string; email: string; photo?: string };
  theme: Theme;
  /** Optional: missing means "Clásico". */
  design?: Design;
  members: Member[];
  /** Customers who did not pick up or ordered as a joke (optional). */
  blacklist?: BlacklistEntry[];
  /** Next HK number to give (optional; see nextOrderNumber). Never goes
   * back, so a deleted order's number is never given again. */
  nextOrderNumber?: number;
  /** Store-wide discount in percent (0 = none). Kept in the public store's
   * settings as `descuentoGeneral`; a garment's own `discount` replaces it. */
  storeDiscount?: number;
  /** Creator codes the customer may type ("Código de descuento"): they make
   * the encomienda shipping free (Pedidos Express here, the $1-per-garment
   * estimate on the store). Private: only the server checks them. */
  discountCodes?: DiscountCode[];
}

/** DISCOUNTS. Every price is in cents and rounded per unit, the same way the
 * store does it, so a quote and the order saved here always match. */
export const DISCOUNT_MAX = 90;
export interface DiscountCode {
  id: string;
  code: string;
  active: boolean;
}
/** The delivery a creator code makes free (the store's "encomienda"). */
export const FREE_SHIPPING_CARRIER: Carrier = "Pedidos Express";
export const validPercent = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= DISCOUNT_MAX;
/** Codes are compared without spaces and in capitals ("haki 10" = "HAKI10"). */
export const normalizeCode = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
export const discounted = (cents: number, percent: number) => Math.round((cents * (100 - percent)) / 100);
/** The garment's own discount, or the store-wide one when it has none. */
export function productDiscount(state: Pick<AdminState, "storeDiscount">, product: Pick<Product, "discount">) {
  return product.discount ?? state.storeDiscount ?? 0;
}
/** Units left of a garment, all its sizes together. */
export const unitsLeft = (product: Pick<Product, "stock">) =>
  SIZES.reduce((n, size) => n + product.stock[size], 0);
/** The garments with the most units left first; with the same, as they were. */
export const mostStockFirst = (products: Product[]) =>
  [...products].sort((a, b) => unitsLeft(b) - unitsLeft(a));
/** What the garment costs today, with the store's discount applied. */
export function salePrice(state: Pick<AdminState, "storeDiscount">, product: Pick<Product, "price" | "discount">) {
  return discounted(product.price, productDiscount(state, product));
}
/** The active code typed for a draft; an unknown code is an error, an empty
 * one simply means no code. */
export function draftCode(state: AdminState, code: string | undefined) {
  const wanted = normalizeCode(code ?? "");
  if (!wanted) return undefined;
  const found = (state.discountCodes ?? []).find((c) => c.active && normalizeCode(c.code) === wanted);
  if (!found) throw new Error("El código de descuento no es válido.");
  return found;
}
/** Why the typed code cannot be used ("" when it is fine or empty). Kept
 * out of components: the React Compiler loses track of values set in a
 * try/catch inside a component. */
export function draftCodeError(state: AdminState, code: string | undefined) {
  try {
    draftCode(state, code);
    return "";
  } catch (error) {
    return (error as Error).message;
  }
}
/** A garment's unit price in a draft: free in an exchange, else today's
 * price with the store discount. */
export function draftUnitPrice(state: AdminState, draft: Pick<Draft, "exchangeOf">, product: Pick<Product, "price" | "discount">) {
  return draft.exchangeOf ? 0 : salePrice(state, product);
}
/** True when a valid code makes this draft's shipping free (shown while the
 * order is made; an unknown code counts as none here, saving refuses it). */
export function draftFreeShipping(state: AdminState, draft: Pick<Draft, "exchangeOf" | "discountCode" | "carrier">) {
  return !draft.exchangeOf && draft.carrier === FREE_SHIPPING_CARRIER && !draftCodeError(state, draft.discountCode) && !!normalizeCode(draft.discountCode ?? "");
}
function validateDiscountCode(state: AdminState, entry: DiscountCode) {
  const code = normalizeCode(typeof entry?.code === "string" ? entry.code : "");
  if (!entry?.id || !/^[A-Z0-9_-]{2,30}$/.test(code))
    throw new Error("El código debe tener de 2 a 30 letras o números, sin espacios.");
  if (typeof entry.active !== "boolean") throw new Error("Revisa si el código está activo.");
  if ((state.discountCodes ?? []).some((c) => c.id !== entry.id && normalizeCode(c.code) === code))
    throw new Error("Ya existe ese código.");
  return { id: entry.id, code, active: entry.active };
}
const soundDiscountCode = (c: unknown): c is DiscountCode =>
  isRecord(c) && isText(c.id) && isText(c.code) && typeof c.active === "boolean";

const orderSerial = (number: string) => {
  const match = /^HK-(\d{1,9})$/.exec(number);
  return match ? Number(match[1]) : 0;
};
/** Mario (18/12): orders are numbered from 1 January 2027, HK-00001,
 * HK-00002 and so on. Older orders show no number (theirs was never used). */
export const NUMBERING_FROM = "2027-01-01";
/** The number to show for an order: none before the numbering began. */
export const shownNumber = (order: Pick<Order, "number" | "createdDate">) =>
  order.createdDate >= NUMBERING_FROM ? order.number : "";
/** The number for a new order made on `date`. From 1 January 2027: one more
 * than the highest number given since then. Before: as it was (not shown). */
export function nextOrderNumber(state: AdminState, date = "") {
  if (date >= NUMBERING_FROM) {
    const highest = state.orders
      .filter((o) => o.createdDate >= NUMBERING_FROM)
      .reduce((n, o) => Math.max(n, orderSerial(o.number)), 0);
    return highest + 1;
  }
  const highest = state.orders.reduce((n, o) => Math.max(n, orderSerial(o.number)), 0);
  return Math.max(state.nextOrderNumber ?? 1, highest + 1);
}
/** How an order number is written: five digits from 2027, four before. */
export const orderNumberText = (serial: number, date: string) =>
  `HK-${String(serial).padStart(date >= NUMBERING_FROM ? 5 : 4, "0")}`;

export const BLACKLIST_REASONS = ["No retiró", "Pedido de broma", "Otro"] as const;
export interface BlacklistEntry {
  id: string;
  name: string;
  phone: string;
  destination: string;
  reason: (typeof BLACKLIST_REASONS)[number];
  notes: string;
  addedDate: string;
  revision: number;
}

/** Lowercase, no accents, no punctuation, single spaces. */
export function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function namesMatch(a: string, b: string) {
  const x = normalizeText(a);
  const y = normalizeText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // "Juan Carlos" and "Juan Carlos Pérez": every word of the shorter name
  // (two words at least) appears in the longer one.
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const words = short.split(" ");
  const longWords = new Set(long.split(" "));
  return words.length >= 2 && words.every((w) => longWords.has(w));
}
function placesMatch(a: string, b: string) {
  const x = normalizeText(a);
  const y = normalizeText(b);
  if (!x || !y) return false;
  if (x === y) return true;
  // "Santa Ana" and "Santa Ana, centro".
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && ` ${long} `.includes(` ${short} `);
}
/** Blacklisted customers matching a new order: only when BOTH the name and
 * the destination match. It never blocks saving; it only warns. */
export function blacklistMatches(state: AdminState, name: string, destination: string) {
  return (state.blacklist ?? []).filter(
    (entry) => namesMatch(entry.name, name) && placesMatch(entry.destination, destination),
  );
}
function validateBlacklistEntry(entry: BlacklistEntry) {
  if (!entry?.id || typeof entry.name !== "string" || !entry.name.trim())
    throw new Error("Completa el nombre de la persona.");
  if (typeof entry.destination !== "string" || !entry.destination.trim())
    throw new Error("Completa el destino de la persona.");
  if (!BLACKLIST_REASONS.includes(entry.reason)) throw new Error("Elige un motivo.");
  if (typeof entry.phone !== "string" || entry.phone.length > 30)
    throw new Error("Revisa el teléfono.");
  if (typeof entry.notes !== "string" || entry.notes.length > NOTES_MAX)
    throw new Error(`Las notas admiten hasta ${NOTES_MAX} caracteres.`);
  if (!validDate(entry.addedDate)) throw new Error("La fecha no es válida.");
}
export const STORAGE_KEY = "@haki/admin/forma-demo/v1";
export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
/** A garment's name as it is shown: lower case, only its first letter a
 * capital (Mario, 11/12). The catalog keeps the name as it was written. */
export const garmentName = (name: string | undefined) => {
  const low = (name ?? "").trim().toLocaleLowerCase("es");
  return low.charAt(0).toLocaleUpperCase("es") + low.slice(1);
};
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
/** The local day of a stored date: "YYYY-MM-DD" as it is, or the day an
 * older full timestamp ("…T03:00:00.000Z") fell on here. Never parse a bare
 * "YYYY-MM-DD" with `new Date()`: it reads as UTC midnight, the day before in
 * El Salvador. */
export function dayOf(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localDate(new Date(value));
}
export function shiftDate(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + amount);
  return localDate(value);
}
export function weekDates(date: string): string[] {
  const day = new Date(`${date}T12:00:00`).getDay();
  const monday = shiftDate(date, -(day === 0 ? 6 : day - 1));
  return Array.from({ length: 7 }, (_, i) => shiftDate(monday, i));
}
export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    localDate(new Date(`${value}T12:00:00`)) === value
  );
}
export function parseMoney(value: string): number {
  const normalized = value
    .trim()
    .replace(",", ".")
    .replace(/^\$\s*/, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(normalized))
    throw new Error(
      "Escribe un importe válido, con un máximo de dos decimales.",
    );
  return Math.round(Number(normalized) * 100);
}
/** A random UUID (v4), the id format the live system requires. */
export function uuid(): string {
  const native = (globalThis.crypto as { randomUUID?: () => string } | undefined)?.randomUUID;
  if (native) return native.call(globalThis.crypto);
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
export function newDraft(pickupDate?: string): Draft {
  return {
    id: uuid(),
    items: [],
    customer: "",
    destination: "",
    pickupDate: pickupDate || localDate(),
    channel: "",
    carrier: "",
    shipping: "1.00",
    payment: "Pendiente",
    notes: "",
  };
}
const requireText = (value: string, label: string) => {
  if (!value.trim()) throw new Error(`Completa ${label}.`);
};
function validateStock(stock: Stock) {
  for (const size of SIZES)
    if (
      !Number.isSafeInteger(stock[size]) ||
      stock[size] < 0 ||
      stock[size] > 99999
    )
      throw new Error(
        "Las existencias deben ser números enteros entre 0 y 99999.",
      );
}
function normalizedItems(items: Item[]): Item[] {
  if (!items.length) throw new Error("Añade al menos una prenda al pedido.");
  const grouped = new Map<string, Item>();
  for (const item of items) {
    if (
      !SIZES.includes(item.size) ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1
    )
      throw new Error("Revisa la talla y la cantidad de las prendas.");
    const key = `${item.productId}:${item.size}`;
    grouped.set(key, {
      ...item,
      quantity: (grouped.get(key)?.quantity ?? 0) + item.quantity,
    });
  }
  return [...grouped.values()];
}
/** C807 home delivery. The customer pays garments + shipping (the shipping
 * starts at $4.50 and can be edited). When C807 collects the money (order
 * still Pendiente) it keeps a commission that is SUBTRACTED from what HAKI
 * receives, never added to what the customer pays: 4% of the whole total
 * (garments + shipping) when that total is over $25.00, otherwise $1.00.
 * An order already paid carries no commission, only its shipping.
 * Amounts in cents. Same rule as the server's `haki_prepare_sale`. */
export const C807_BASE = 450;
export const C807_THRESHOLD = 2500;
export const C807_RATE = 0.04;
export const C807_MINIMUM = 100;
export function c807Commission(total: number, payment: Payment = "Pendiente") {
  if (payment !== "Pendiente" || total <= 0) return 0;
  return total > C807_THRESHOLD ? Math.round(total * C807_RATE) : C807_MINIMUM;
}
/** The commission C807 keeps on an order; other carriers carry none. It is
 * the amount stored when the order was saved (so history never changes);
 * orders saved before it was stored carry none. */
export function orderCommission(order: { carrier: Carrier; commission?: number }) {
  return order.carrier === "C807" ? (order.commission ?? 0) : 0;
}
/** What HAKI receives of an order's total after C807's commission. */
export function orderReceived(order: { carrier: Carrier; total: number; commission?: number }) {
  return order.total - orderCommission(order);
}

/** The garments an exchange takes back, checked against the original order:
 * only its garments, never more than it had (counting what earlier exchanges
 * of the same order already took back). Priced as the original sold them. */
export function returnedOf(state: AdminState, draft: Pick<Draft, "exchangeOf" | "returnedItems">): OrderItem[] {
  if (!draft.exchangeOf || !draft.returnedItems?.length) return [];
  const original = state.orders.find((o) => o.id === draft.exchangeOf);
  if (!original) throw new Error("No se encontró el pedido que se cambia.");
  const wanted = new Map<string, Item>();
  for (const item of draft.returnedItems) {
    if (!SIZES.includes(item.size) || !Number.isSafeInteger(item.quantity) || item.quantity < 1)
      throw new Error("Revisa la talla y la cantidad de las prendas devueltas.");
    const key = `${item.productId}:${item.size}`;
    wanted.set(key, { ...item, quantity: (wanted.get(key)?.quantity ?? 0) + item.quantity });
  }
  return [...wanted.values()].map((item) => {
    const line = original.items.find((o) => o.productId === item.productId && o.size === item.size);
    const already = state.orders
      .filter((o) => o.exchangeOf === original.id)
      .flatMap((o) => o.returned ?? [])
      .filter((r) => r.productId === item.productId && r.size === item.size)
      .reduce((n, r) => n + r.quantity, 0);
    if (!line || item.quantity > line.quantity - already)
      throw new Error("Solo puedes devolver prendas del pedido original, sin pasar de lo que llevó.");
    return { ...line, quantity: item.quantity };
  });
}

export function priceDraft(state: AdminState, draft: Draft) {
  // Garments coming back can cover the replacement (same size, last unit).
  const coming = returnedOf(state, draft);
  // An exchange is free already: a code never applies to it.
  const code = draft.exchangeOf ? undefined : draftCode(state, draft.discountCode);
  const items = normalizedItems(draft.items).map((item) => {
    const product = state.products.find((p) => p.id === item.productId);
    if (!product) throw new Error("Una prenda ya no está disponible.");
    const back = coming
      .filter((r) => r.productId === item.productId && r.size === item.size)
      .reduce((n, r) => n + r.quantity, 0);
    if (product.stock[item.size] + back < item.quantity)
      throw new Error(
        `${product.name}, talla ${item.size}: solo quedan ${product.stock[item.size]} unidades.`,
      );
    return {
      ...item,
      name: product.name,
      code: product.code,
      // An exchange sends the replacement garments for free.
      unitPrice: draft.exchangeOf ? 0 : discounted(typedPrice(draft, item) ?? salePrice(state, product), draftPercent(draft)),
    };
  });
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  // The shipping is the one typed for the order (C807 starts at $4.50); a
  // creator code makes the encomienda (Pedidos Express) free.
  const shipping = code && draft.carrier === FREE_SHIPPING_CARRIER ? 0 : parseMoney(draft.shipping);
  const total = subtotal + shipping;
  const commission = draft.carrier === "C807" ? c807Commission(total, draft.payment) : 0;
  return {
    items, subtotal, shipping, commission, total,
    ...(code ? { discountCode: code.code } : {}),
  };
}
export function validateDraft(state: AdminState, draft: Draft) {
  validateDraftFields(draft);
  return priceDraft(state, draft);
}
export function requireChannel(channel: Draft["channel"]): Channel {
  if (!channel) throw new Error("Selecciona el origen.");
  return channel;
}
export function requireCarrier(carrier: Draft["carrier"]): Carrier {
  if (!carrier) throw new Error("Selecciona la encomienda.");
  return carrier;
}
function validateDraftFields(draft: Draft) {
  requireText(draft.customer, "el nombre del cliente");
  requireChannel(draft.channel);
  requireText(draft.destination, "el destino");
  requireCarrier(draft.carrier);
  if (draft.customer.trim().length > TEXT_MAX.name) throw new Error(`El nombre admite hasta ${TEXT_MAX.name} caracteres.`);
  if (draft.destination.trim().length > TEXT_MAX.place)
    throw new Error(`El destino admite hasta ${TEXT_MAX.place} caracteres.`);
  if (!validDate(draft.pickupDate))
    throw new Error("Selecciona una fecha de retiro válida.");
  if (
    !CHANNELS.includes(draft.channel as Channel) ||
    !CARRIERS.includes(draft.carrier as Carrier) ||
    !["Pendiente", "En caja"].includes(draft.payment)
  )
    throw new Error("Revisa el origen, la entrega y el cobro.");
  validateNotes(draft.notes);
  if (draft.packagePhotoId !== undefined) validatePhotoId(draft.packagePhotoId);
  for (const [key, text] of Object.entries(draft.prices ?? {})) {
    const [productId, size] = key.split(":");
    if (text.trim() && typedPrice(draft, { productId, size: size as Size }) === undefined)
      throw new Error("Revisa el precio de las prendas: usa un importe como 25.00.");
  }
  if ((draft.discountPercent ?? "").trim() && !draftPercent(draft))
    throw new Error("El descuento debe ser un número entero de 1 a 90 %.");
}
/** Draft for exchanging the garments of a delivered order: same customer and
 * destination, no garments yet, and the shipping charged twice (the customer
 * already paid it once to send the garment back, and pays it again to receive
 * the new one). The replacement garments cost nothing. */
export function exchangeDraft(order: Order, pickupDate?: string, orders: Order[] = []): Draft {
  return {
    ...newDraft(pickupDate),
    customer: order.customer,
    destination: order.destination,
    channel: order.channel,
    carrier: order.carrier,
    shipping: ((order.shipping * 2) / 100).toFixed(2),
    notes: `Cambio de prenda del pedido ${order.number}`,
    exchangeOf: order.id,
    // Everything that can still come back; the owner lowers it to what the
    // customer really returns.
    returnedItems: returnable(order, orders),
  };
}
/** What of an order can still be returned: its garments minus what earlier
 * exchanges already took back. */
export function returnable(order: Order, orders: Order[]): Item[] {
  return order.items
    .map(({ productId, size, quantity }) => {
      const already = orders
        .filter((o) => o.exchangeOf === order.id)
        .flatMap((o) => o.returned ?? [])
        .filter((r) => r.productId === productId && r.size === size)
        .reduce((n, r) => n + r.quantity, 0);
      return { productId, size, quantity: quantity - already };
    })
    .filter((i) => i.quantity > 0);
}
/** A saved order as an editable draft (amounts as typed text). */
export function draftFromOrder(order: Order): Draft {
  return {
    id: order.id,
    items: order.items.map(({ productId, size, quantity }) => ({ productId, size, quantity })),
    customer: order.customer,
    destination: order.destination,
    pickupDate: order.pickupDate,
    channel: order.channel,
    carrier: order.carrier,
    shipping: (order.shipping / 100).toFixed(2),
    payment: order.payment,
    notes: order.notes ?? "",
  };
}
/** Prices an edit of a saved order. Lines kept from the order keep the price
 * they were sold at (a later price change never rewrites history); new lines
 * take today's price. The order's own garments count as available, and the
 * stock comes back with only the difference applied. */
export function priceOrderEdit(state: AdminState, order: Order, draft: Draft) {
  const holds = holdsSale(order);
  const released = holds ? moveStock(state.products, order.items, 1) : state.products;
  const items: OrderItem[] = normalizedItems(draft.items).map((item) => {
    const kept = order.items.find((o) => o.productId === item.productId && o.size === item.size);
    const percent = draftPercent(draft);
    const typed = order.exchangeOf ? undefined : typedPrice(draft, item);
    if (kept) return { ...item, name: kept.name, code: kept.code, unitPrice: discounted(typed ?? kept.unitPrice, percent) };
    const product = released.find((p) => p.id === item.productId);
    if (!product) throw new Error("Una prenda ya no está disponible.");
    // New lines: today's price with the store discount.
    const unitPrice = order.exchangeOf ? 0 : discounted(typed ?? salePrice(state, product), percent);
    return { ...item, name: product.name, code: product.code, unitPrice };
  });
  let products = state.products;
  if (holds) {
    const taken = moveStock(released, items, -1);
    // Only products whose stock really changed get a new revision.
    products = state.products.map((p, index) => {
      const next = taken[index];
      return SIZES.every((s) => next.stock[s] === p.stock[s]) ? p : { ...next, revision: p.revision + 1 };
    });
  }
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  // The order's creator code keeps the encomienda free.
  const shipping = order.discountCode && draft.carrier === FREE_SHIPPING_CARRIER ? 0 : parseMoney(draft.shipping);
  const total = subtotal + shipping;
  // Still to collect: C807 keeps its commission of the new total. Already
  // paid: the commission it was charged stays as it was.
  const commission =
    draft.carrier !== "C807"
      ? 0
      : order.payment === "Pendiente"
        ? c807Commission(total, "Pendiente")
        : order.carrier === "C807"
          ? (order.commission ?? 0)
          : 0;
  return { items, subtotal, shipping, commission, total, products };
}
const PHOTO_ID = /^foto-[a-z0-9-]{4,60}$/;
export const validPhotoId = (id: unknown): id is string => typeof id === "string" && PHOTO_ID.test(id);
export const newPhotoId = () =>
  `foto-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
function validatePhotoId(id: unknown) {
  if (!validPhotoId(id)) throw new Error("La foto del paquete no es válida. Toma otra.");
}
/** Every photo id still used by an order. */
export function orderPhotoIds(state: AdminState) {
  return new Set(state.orders.flatMap((o) => (o.packagePhotoId ? [o.packagePhotoId] : [])));
}
/** Moves the photos written inside the orders (old saved data, backup files)
 * out of the state: each gets an id, and the images come back apart. */
export function extractInlinePhotos(state: AdminState, makeId = newPhotoId) {
  const photos: Record<string, string> = {};
  const orders = state.orders.map((o) => {
    if (o.packagePhoto === undefined) return o;
    const { packagePhoto, packagePhotoId: _old, ...rest } = o;
    try {
      validatePackagePhoto(packagePhoto);
    } catch {
      return rest; // A damaged image is dropped; the order stays.
    }
    const id = makeId();
    photos[id] = packagePhoto;
    return { ...rest, packagePhotoId: id };
  });
  return { state: { ...state, orders }, photos };
}
/** The opposite, for a backup file: each order carries its image, so the file
 * is complete on its own. Orders whose image was lost keep no reference. */
export function inlinePhotos(state: AdminState, photos: Record<string, string>): AdminState {
  return {
    ...state,
    orders: state.orders.map((o) => {
      if (!o.packagePhotoId) return o;
      const { packagePhotoId, ...rest } = o;
      return photos[packagePhotoId] ? { ...rest, packagePhoto: photos[packagePhotoId] } : rest;
    }),
  };
}
function validatePackagePhoto(photo: unknown) {
  if (
    typeof photo !== "string" ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo) ||
    photo.length > PACKAGE_PHOTO_MAX_CHARS
  )
    throw new Error("La foto del paquete no es válida. Toma otra.");
}
function validateNotes(notes: unknown) {
  if (notes !== undefined && (typeof notes !== "string" || notes.length > NOTES_MAX))
    throw new Error(`Las notas admiten hasta ${NOTES_MAX} caracteres.`);
}
/** Adds (+1) or takes (-1) an order's garments to/from stock, atomically. */
function moveStock(products: Product[], items: Item[], sign: 1 | -1) {
  return products.map((p) => {
    const used = items.filter((i) => i.productId === p.id);
    if (!used.length) return p;
    const stock = { ...p.stock };
    for (const i of used) {
      stock[i.size] += sign * i.quantity;
      if (stock[i.size] < 0)
        throw new Error(`${p.name}, talla ${i.size}: no quedan unidades suficientes.`);
    }
    validateStock(stock);
    return { ...p, stock, revision: p.revision + 1 };
  });
}
export type Action =
  | { type: "save-order"; draft: Draft; date: string }
  | { type: "stock"; id: string; stock: Stock; revision: number }
  | { type: "product"; product: Product; revision: number }
  | { type: "payment"; id: string; payment: Payment; at: string }
  | { type: "toggle-payment"; id: string; at: string }
  | { type: "status"; id: string; status: OrderStatus }
  | { type: "advance-status"; id: string }
  /** Corrects a saved order: customer, delivery, garments and shipping. Its
   * number, date, status, payment and photo stay as they are. */
  | { type: "edit-order"; id: string; draft: Draft }
  | { type: "package-photo"; id: string; photoId: string | null }
  | { type: "archive-order"; id: string }
  | { type: "restore-order"; id: string }
  | { type: "delete-archived-order"; id: string }
  | { type: "save-blacklist"; entry: BlacklistEntry }
  | { type: "delete-blacklist"; id: string }
  | { type: "store-discount"; percent: number }
  | { type: "save-discount-code"; code: DiscountCode }
  | { type: "delete-discount-code"; id: string }
  | { type: "save-expense"; expense: Expense }
  | { type: "delete-expense"; id: string; revision: number }
  | { type: "profile"; name: string; email: string }
  | { type: "profile-photo"; photo: string | null }
  | { type: "theme"; theme: Theme }
  | { type: "design"; design: Design }
  | { type: "member"; member: Member }
  /** Replaces every saved datum with a validated backup (see decodeBackup). */
  | { type: "restore-backup"; state: AdminState };

/** Largest stored avatar: a 320 px JPEG is ~25–40 KB; this leaves headroom. */
export const PROFILE_PHOTO_MAX_CHARS = 200_000;

function validateProfilePhoto(photo: unknown) {
  if (
    typeof photo !== "string" ||
    !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo) ||
    photo.length > PROFILE_PHOTO_MAX_CHARS
  )
    throw new Error("La foto no es válida. Elige otra imagen.");
}

function validateExpense(expense: Expense) {
  if (!expense?.id || !validDate(expense.date))
    throw new Error("Selecciona una fecha de gasto válida.");
  if (
    !EXPENSE_CATEGORIES.includes(expense.category) ||
    !EXPENSE_METHODS.includes(expense.method)
  )
    throw new Error("Revisa la categoría y el método del gasto.");
  if (!Number.isSafeInteger(expense.amount) || expense.amount < 1)
    throw new Error("El monto del gasto debe ser mayor que cero.");
  if (
    typeof expense.description !== "string" ||
    typeof expense.notes !== "string" ||
    !Number.isSafeInteger(expense.revision) ||
    expense.revision < 0
  )
    throw new Error("Los datos del gasto no son válidos.");
}

export function reduceAdmin(state: AdminState, action: Action): AdminState {
  switch (action.type) {
    case "save-order": {
      // A stable draft ID makes repeated taps, retries and queued saves idempotent.
      if (state.orders.some((o) => o.id === action.draft.id)) return state;
      if (!validDate(action.date))
        throw new Error("La fecha del pedido no es válida.");
      // The commission C807 keeps is stored with the order (0 if not C807).
      const priced = validateDraft(state, action.draft);
      // Exchange: the garments sent back return to the stock on their own.
      const returned = returnedOf(state, action.draft);
      const products = state.products.map((p) => {
        const used = priced.items.filter((i) => i.productId === p.id);
        const back = returned.filter((i) => i.productId === p.id);
        if (!used.length && !back.length) return p;
        const stock = { ...p.stock };
        used.forEach((i) => {
          stock[i.size] -= i.quantity;
        });
        back.forEach((i) => {
          stock[i.size] += i.quantity;
        });
        validateStock(stock);
        return { ...p, stock, revision: p.revision + 1 };
      });
      const serial = nextOrderNumber(state, action.date);
      const order: Order = {
        id: action.draft.id,
        number: orderNumberText(serial, action.date),
        createdDate: action.date,
        customer: action.draft.customer.trim(),
        destination: action.draft.destination.trim(),
        pickupDate: action.draft.pickupDate,
        channel: requireChannel(action.draft.channel),
        carrier: requireCarrier(action.draft.carrier),
        payment: action.draft.payment,
        status: "Tomado",
        ...priced,
        ...(action.draft.notes?.trim() ? { notes: action.draft.notes.trim() } : {}),
        ...(action.draft.packagePhotoId ? { packagePhotoId: action.draft.packagePhotoId } : {}),
        ...(action.draft.exchangeOf && state.orders.some((o) => o.id === action.draft.exchangeOf)
          ? { exchangeOf: action.draft.exchangeOf }
          : {}),
        ...(returned.length ? { returned } : {}),
        ...(action.draft.payment === "En caja"
          ? { receivedAt: action.date }
          : {}),
      };
      return { ...state, products, orders: [order, ...state.orders], nextOrderNumber: serial + 1 };
    }
    case "stock": {
      validateStock(action.stock);
      const product = state.products.find((p) => p.id === action.id);
      if (!product) throw new Error("No se encontró la prenda.");
      if (product.revision !== action.revision)
        throw new Error(
          "Las existencias cambiaron. Vuelve a abrir el inventario antes de guardar.",
        );
      return {
        ...state,
        products: state.products.map((p) =>
          p.id === action.id
            ? { ...p, stock: { ...action.stock }, revision: p.revision + 1 }
            : p,
        ),
      };
    }
    case "product": {
      const old = state.products.find((p) => p.id === action.product.id);
      if (old && old.revision !== action.revision)
        throw new Error("Esta prenda cambió. Vuelve a abrirla para editar.");
      requireText(action.product.name, "el nombre de la prenda");
      requireText(action.product.code, "el código");
      if (
        state.products.some(
          (p) =>
            p.id !== action.product.id &&
            p.code.toLowerCase() === action.product.code.trim().toLowerCase(),
        )
      )
        throw new Error("Ya hay una prenda con ese código.");
      if (
        !Number.isSafeInteger(action.product.price) ||
        action.product.price < 1
      )
        throw new Error("El precio debe ser mayor que cero.");
      if (action.product.discount !== undefined && !validPercent(action.product.discount))
        throw new Error(`El descuento debe ser de 0 a ${DISCOUNT_MAX} %.`);
      validateStock(action.product.stock);
      const product = {
        ...action.product,
        name: action.product.name.trim(),
        code: action.product.code.trim(),
        stock: old ? old.stock : action.product.stock,
        revision: (old?.revision ?? 0) + 1,
      };
      return {
        ...state,
        products: old
          ? state.products.map((p) => (p.id === product.id ? product : p))
          : [product, ...state.products],
      };
    }
    case "toggle-payment": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      return reduceAdmin(state, {
        type: "payment",
        id: order.id,
        payment: order.payment === "En caja" ? "Pendiente" : "En caja",
        at: action.at,
      });
    }
    case "payment": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      if (order.payment === action.payment) return state;
      // The day the money came in, as a local date (like every date here).
      if (action.payment === "En caja" && !validDate(action.at))
        throw new Error("La fecha del cobro no es válida.");
      if (action.payment === "En caja" && !holdsSale(order))
        throw new Error(
          order.archived
            ? "Restaura el pedido antes de registrar el cobro."
            : "Un pedido no retirado no tiene saldo por cobrar.",
        );
      return {
        ...state,
        orders: state.orders.map((o) =>
          o.id === action.id
            ? {
                ...o,
                payment: action.payment,
                receivedAt:
                  action.payment === "En caja" ? action.at : undefined,
                // Paid: the commission already charged stays. Back to
                // pending: C807 would collect it again, so it is recalculated.
                ...(o.carrier === "C807" && action.payment === "Pendiente"
                  ? { commission: c807Commission(o.total, "Pendiente") }
                  : {}),
              }
            : o,
        ),
      };
    }
    case "advance-status": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      const next = nextStatus(order.status);
      return next
        ? reduceAdmin(state, { type: "status", id: order.id, status: next })
        : state;
    }
    case "status": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      if (!ORDER_STATUSES.includes(action.status)) throw new Error("Elige un estado válido.");
      if (order.status === action.status) return state;
      if (order.archived) throw new Error("Restaura el pedido antes de cambiar su estado.");
      const cancelling = action.status === "No retirado";
      const reopening = order.status === "No retirado";
      // "No retirado" cancels the sale: garments go back to stock and the
      // balance returns (the payment goes back to Pendiente). Leaving it
      // takes the garments again, only if they are still available.
      const products = cancelling
        ? moveStock(state.products, order.items, 1)
        : reopening
          ? moveStock(state.products, order.items, -1)
          : state.products;
      return {
        ...state,
        products,
        orders: state.orders.map((o) => {
          if (o.id !== action.id) return o;
          const next = { ...o, status: action.status };
          if (cancelling) {
            // The balance is not counted while cancelled, but the payment is
            // remembered so a mistaken "No retirado" can be undone exactly.
            if (o.payment === "En caja") next.heldReceivedAt = o.receivedAt ?? o.createdDate;
            next.payment = "Pendiente";
            delete next.receivedAt;
          }
          if (reopening && o.heldReceivedAt) {
            next.payment = "En caja";
            next.receivedAt = o.heldReceivedAt;
            delete next.heldReceivedAt;
          }
          return next;
        }),
      };
    }
    case "edit-order": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      if (order.archived) throw new Error("Restaura el pedido antes de editarlo.");
      validateDraftFields(action.draft);
      const { products, ...priced } = priceOrderEdit(state, order, action.draft);
      const notes = action.draft.notes?.trim();
      return {
        ...state,
        products,
        orders: state.orders.map((o) => {
          if (o.id !== order.id) return o;
          const { notes: _n, ...rest } = o;
          return {
            ...rest,
            customer: action.draft.customer.trim(),
            destination: action.draft.destination.trim(),
            pickupDate: action.draft.pickupDate,
            channel: requireChannel(action.draft.channel),
            carrier: requireCarrier(action.draft.carrier),
            ...priced,
            ...(notes ? { notes } : {}),
          };
        }),
      };
    }
    case "package-photo": {
      if (action.photoId !== null) validatePhotoId(action.photoId);
      if (!state.orders.some((o) => o.id === action.id)) throw new Error("No se encontró el pedido.");
      return {
        ...state,
        orders: state.orders.map((o) => {
          if (o.id !== action.id) return o;
          const { packagePhoto: _legacy, packagePhotoId: _old, ...rest } = o;
          return action.photoId ? { ...rest, packagePhotoId: action.photoId } : rest;
        }),
      };
    }
    case "archive-order": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      if (order.archived) return state;
      // Archiving releases the garments (a "No retirado" order already did).
      const products = holdsSale(order) ? moveStock(state.products, order.items, 1) : state.products;
      return {
        ...state,
        products,
        orders: state.orders.map((o) => (o.id === action.id ? { ...o, archived: true } : o)),
      };
    }
    case "restore-order": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) throw new Error("No se encontró el pedido.");
      if (!order.archived) return state;
      // Restoring reserves the garments again, if they are still available.
      const products = order.status !== "No retirado"
        ? moveStock(state.products, order.items, -1)
        : state.products;
      return {
        ...state,
        products,
        orders: state.orders.map((o) => {
          if (o.id !== action.id) return o;
          const { archived: _a, ...rest } = o;
          return rest;
        }),
      };
    }
    case "store-discount": {
      if (!validPercent(action.percent)) throw new Error(`El descuento debe ser de 0 a ${DISCOUNT_MAX} %.`);
      return { ...state, storeDiscount: action.percent };
    }
    case "save-discount-code": {
      const entry = validateDiscountCode(state, action.code);
      const list = state.discountCodes ?? [];
      const exists = list.some((c) => c.id === entry.id);
      return {
        ...state,
        discountCodes: exists ? list.map((c) => (c.id === entry.id ? entry : c)) : [...list, entry],
      };
    }
    case "delete-discount-code":
      return { ...state, discountCodes: (state.discountCodes ?? []).filter((c) => c.id !== action.id) };
    case "save-blacklist": {
      validateBlacklistEntry(action.entry);
      const list = state.blacklist ?? [];
      const current = list.find((e) => e.id === action.entry.id);
      if ((current?.revision ?? 0) !== action.entry.revision)
        throw new Error("Este registro cambió. Vuelve a abrirlo antes de guardar.");
      const entry: BlacklistEntry = {
        ...action.entry,
        name: action.entry.name.trim(),
        phone: action.entry.phone.trim(),
        destination: action.entry.destination.trim(),
        notes: action.entry.notes.trim(),
        revision: (current?.revision ?? 0) + 1,
      };
      return {
        ...state,
        blacklist: current ? list.map((e) => (e.id === entry.id ? entry : e)) : [entry, ...list],
      };
    }
    case "delete-blacklist":
      return { ...state, blacklist: (state.blacklist ?? []).filter((e) => e.id !== action.id) };
    case "delete-archived-order": {
      const order = state.orders.find((o) => o.id === action.id);
      if (!order) return state;
      if (!order.archived) throw new Error("Solo se pueden eliminar pedidos archivados.");
      // Its garments were already returned when it was archived.
      return { ...state, orders: state.orders.filter((o) => o.id !== action.id) };
    }
    case "profile":
      requireText(action.name, "tu nombre");
      if (action.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(action.email))
        throw new Error("Escribe un correo válido.");
      return {
        ...state,
        profile: { ...state.profile, name: action.name.trim(), email: action.email.trim() },
      };
    case "profile-photo": {
      if (action.photo === null) {
        const { photo: _removed, ...profile } = state.profile;
        return { ...state, profile };
      }
      validateProfilePhoto(action.photo);
      return { ...state, profile: { ...state.profile, photo: action.photo } };
    }
    case "theme":
      return { ...state, theme: action.theme };
    case "design":
      if (!DESIGNS.includes(action.design)) throw new Error("Elige un diseño válido.");
      return { ...state, design: action.design };
    case "save-expense": {
      const incoming = action.expense;
      validateExpense(incoming);
      if (incoming.description.trim().length > TEXT_MAX.name)
        throw new Error(`La descripción admite hasta ${TEXT_MAX.name} caracteres.`);
      validateNotes(incoming.notes);
      const current = state.expenses.find((item) => item.id === incoming.id);
      const expense = {
        ...incoming,
        description: incoming.description.trim(),
        notes: incoming.notes.trim(),
        revision: (current?.revision ?? 0) + 1,
      };
      if (
        current &&
        current.date === expense.date &&
        current.category === expense.category &&
        current.description === expense.description &&
        current.amount === expense.amount &&
        current.method === expense.method &&
        current.notes === expense.notes
      )
        return state;
      if ((current?.revision ?? 0) !== incoming.revision)
        throw new Error("El gasto cambió. Vuelve a abrirlo antes de guardar.");
      return {
        ...state,
        expenses: current
          ? state.expenses.map((item) =>
              item.id === expense.id ? expense : item,
            )
          : [expense, ...state.expenses],
      };
    }
    case "delete-expense": {
      const current = state.expenses.find((item) => item.id === action.id);
      if (!current) return state;
      if (current.revision !== action.revision)
        throw new Error(
          "El gasto cambió. Vuelve a abrirlo antes de eliminarlo.",
        );
      return {
        ...state,
        expenses: state.expenses.filter((item) => item.id !== action.id),
      };
    }
    case "member": {
      requireText(action.member.name, "el nombre del integrante");
      if (
        !action.member.id ||
        !["Vendedor", "Operaciones", "Personalizado"].includes(action.member.role) ||
        ![action.member.sales, action.member.inventory, action.member.collections].every((v) => typeof v === "boolean")
      )
        throw new Error("Revisa el rol y los permisos del integrante.");
      const member = { ...action.member, name: action.member.name.trim() };
      return {
        ...state,
        members: state.members.some((m) => m.id === member.id)
          ? state.members.map((m) => (m.id === member.id ? member : m))
          : [...state.members, member],
      };
    }
    case "restore-backup":
      return validateBackupState(action.state);
  }
}
export function blankProduct(id = `prenda-demo-${Date.now()}`): Product {
  return {
    id,
    name: "",
    code: "",
    price: 2500,
    stock: { S: 0, M: 0, L: 0, XL: 0 },
    revision: 0,
    category: "Compresión",
    description: "",
    photos: [],
    visible: true,
    variant: "Sin vincular",
    categories: ["Camisetas y centros"],
    colors: ["#171817"],
    sizeGuide: "Compresión",
    availableLabel: "Disponible",
    soldOutLabel: "Agotado",
    featured: false,
    badge: "MÁS VENDIDO",
  };
}
/** What a new installation starts with: nothing. Garments, orders and the
 * profile are created by the owner, so no example data ever mixes with
 * real data. */
export function createSeed(): AdminState {
  return {
    version: 1,
    scope: "haki-forma-fictional-only",
    products: [],
    orders: [],
    expenses: [],
    profile: { name: "", email: "" },
    theme: "Claro",
    members: [],
    nextOrderNumber: 1,
  };
}

/** Fictional example data for the tests only (14 garments, 11 orders). */
export function createExampleData(today = localDate()): AdminState {
  const specs: [string, string, string, number, Stock, string, number[]][] = [
    [
      "bat-negro",
      "BAT FULL NEGRO",
      "BATC1-01",
      2500,
      { S: 1, M: 2, L: 1, XL: 0 },
      "Compresión",
      [0],
    ],
    [
      "bat-morada",
      "BAT MORADA",
      "BATC-05",
      2500,
      { S: 1, M: 3, L: 2, XL: 1 },
      "Compresión",
      [1],
    ],
    [
      "boxy-skull",
      "BOXY SKULL",
      "YLAF-01",
      2600,
      { S: 1, M: 6, L: 2, XL: 0 },
      "Oversized",
      [2],
    ],
    [
      "boxy-serpiente",
      "BOXY SERPIENTE",
      "YLAF1-01",
      2600,
      { S: 1, M: 2, L: 2, XL: 1 },
      "Oversized",
      [3],
    ],
    [
      "onyx-roja",
      "ONYX V1 ROJA",
      "ONYX-R01",
      3200,
      { S: 2, M: 4, L: 3, XL: 1 },
      "Compresión",
      [],
    ],
    [
      "compresion-negra",
      "COMPRESIÓN NEGRA",
      "CMP-N03",
      2600,
      { S: 5, M: 6, L: 4, XL: 2 },
      "Compresión",
      [],
    ],
    [
      "pants-core",
      "PANTS CORE",
      "PNT-C04",
      3800,
      { S: 1, M: 5, L: 4, XL: 2 },
      "Pants",
      [],
    ],
    [
      "boxy-arena",
      "BOXY ARENA",
      "BOX-A05",
      2800,
      { S: 2, M: 3, L: 5, XL: 1 },
      "Oversized",
      [],
    ],
    [
      "short-training",
      "SHORT TRAINING",
      "SHT-T06",
      2700,
      { S: 5, M: 7, L: 3, XL: 2 },
      "Pants",
      [],
    ],
    [
      "manga-gris",
      "MANGA LARGA GRIS",
      "MLG-G07",
      3100,
      { S: 1, M: 4, L: 3, XL: 1 },
      "Camisas",
      [],
    ],
    [
      "oversized-graphite",
      "OVERSIZED GRAPHITE",
      "OVR-G08",
      3000,
      { S: 3, M: 6, L: 2, XL: 2 },
      "Oversized",
      [],
    ],
    [
      "pants-track",
      "PANTS TRACK",
      "PNT-T09",
      4000,
      { S: 2, M: 4, L: 3, XL: 1 },
      "Pants",
      [],
    ],
    [
      "compresion-oliva",
      "COMPRESIÓN OLIVA",
      "CMP-O10",
      2800,
      { S: 2, M: 3, L: 4, XL: 1 },
      "Compresión",
      [],
    ],
    [
      "short-combat",
      "SHORT COMBAT",
      "SHT-C11",
      2900,
      { S: 4, M: 6, L: 3, XL: 2 },
      "Pants",
      [],
    ],
  ];
  const products = specs.map(
    ([id, name, code, price, stock, category, photos]) => ({
      ...blankProduct(id),
      name,
      code,
      price,
      stock,
      category,
      photos,
      sizeGuide: category === "Oversized" ? "Oversized" : "Compresión",
      categories: [
        category === "Oversized"
          ? "Oversized"
          : category === "Pants"
            ? "Joggers y shorts"
            : "Camisetas y centros",
      ],
      description:
        id === "bat-negro" ? "Calidad G5\n90% poliéster · 10% elastano" : "",
      variant: id === "bat-negro" ? "BAT NEGRA" : "Sin vincular",
    }),
  );
  const orders: Order[] = [];
  const add = (
    customer: string,
    total: number,
    date: string,
    status: OrderStatus,
    qty = 1,
    paid = false,
    destination = "San Salvador",
    channel: Channel = "WhatsApp",
  ) => {
    const product = products.find((p) => p.id === "boxy-skull")!;
    orders.push({
      id: `seed-${orders.length}`,
      number: `HK-${String(orders.length + 1).padStart(4, "0")}`,
      customer,
      destination,
      createdDate: date,
      pickupDate: date,
      channel,
      carrier: "Pedidos Express",
      items: [
        {
          productId: product.id,
          name: product.name,
          code: product.code,
          size: "M",
          quantity: qty,
          unitPrice: Math.floor(total / qty),
        },
      ],
      subtotal: Math.floor(total / qty) * qty,
      shipping: total - Math.floor(total / qty) * qty,
      total,
      payment: paid ? "En caja" : "Pendiente",
      status,
      ...(paid ? { receivedAt: date } : {}),
    });
  };
  add("Luis", 5200, today, "En camino", 2, true);
  add("Carlos", 2600, today, "Empacado", 2, true, "Santa Tecla", "Instagram");
  add("Juan", 2600, today, "Tomado", 1, true);
  add("Sofía", 5000, today, "Entregado", 1, true);
  const week = weekDates(today);
  add("Miguel A.", 2600, week[1], "Entregado", 1, false, "Quezaltepeque");
  add("Javier A.", 2700, week[1], "Entregado", 1, false, "Santa Tecla");
  add("Ana L.", 4800, week[3], "Entregado", 2, false, "Santa Ana");
  add("Sofía M.", 3200, week[3], "Entregado", 1, false);
  add("Valeria P.", 5200, week[4], "Entregado", 2, false, "Mejicanos");
  add("Diego C.", 3900, week[5], "Entregado", 1, false, "Apopa");
  add("Andrea V.", 5200, week[5], "Entregado", 2, false, "San Miguel");
  // Fixture stock is the available balance AFTER these historical example orders.
  return {
    version: 1,
    scope: "haki-forma-fictional-only",
    products,
    orders,
    expenses: [],
    profile: { name: "HAKI", email: "" },
    theme: "Claro",
    members: [],
    nextOrderNumber: orders.length + 1,
  };
}
export const INCOMPATIBLE_STORAGE =
  "Los datos guardados son de otra versión de la app y no se pueden abrir. No se ha modificado nada.";
const isText = (value: unknown): value is string => typeof value === "string";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const passes = (check: () => void) => {
  try {
    check();
    return true;
  } catch {
    return false;
  }
};
const MEMBER_ROLES: Member["role"][] = ["Vendedor", "Operaciones", "Personalizado"];
export const CHANNELS: Channel[] = ["WhatsApp", "Instagram", "Messenger"];

function validItem(item: unknown): item is OrderItem {
  return (
    isRecord(item) &&
    isText(item.productId) &&
    isText(item.name) &&
    isText(item.code) &&
    SIZES.includes(item.size as Size) &&
    Number.isSafeInteger(item.quantity) &&
    (item.quantity as number) > 0 &&
    Number.isSafeInteger(item.unitPrice) &&
    (item.unitPrice as number) >= 0
  );
}
/** The parts of an order that cannot be guessed: without them it is set aside. */
function soundOrder(o: unknown): o is Order {
  if (
    !isRecord(o) ||
    !isText(o.id) ||
    !o.id ||
    !isText(o.number) ||
    !isText(o.customer) ||
    !isText(o.destination) ||
    !validDate(o.createdDate as string) ||
    !["Pendiente", "En caja"].includes(o.payment as string) ||
    !ORDER_STATUSES.includes(o.status as OrderStatus) ||
    !Array.isArray(o.items) ||
    !o.items.length ||
    !o.items.every(validItem) ||
    !Number.isSafeInteger(o.shipping) ||
    (o.shipping as number) < 0
  )
    return false;
  const subtotal = (o.items as OrderItem[]).reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  return subtotal === o.subtotal && o.total === subtotal + (o.shipping as number);
}
function soundProduct(p: unknown): p is Product {
  return (
    isRecord(p) &&
    isText(p.id) &&
    !!p.id &&
    isText(p.name) &&
    isText(p.code) &&
    Number.isSafeInteger(p.price) &&
    (p.price as number) >= 1 &&
    Number.isSafeInteger(p.revision) &&
    isRecord(p.stock) &&
    passes(() => validateStock(p.stock as Stock))
  );
}
const soundExpense = (e: unknown): e is Expense => isRecord(e) && passes(() => validateExpense(e as unknown as Expense));
const soundBlacklistEntry = (e: unknown): e is BlacklistEntry =>
  isRecord(e) &&
  Number.isSafeInteger(e.revision) &&
  passes(() => validateBlacklistEntry(e as unknown as BlacklistEntry));
const soundMember = (m: unknown): m is Member =>
  isRecord(m) && isText(m.id) && !!m.id && isText(m.name) && MEMBER_ROLES.includes(m.role as Member["role"]);

/** Reads saved data. Only data from another app or version is refused (and
 * left untouched). Inside compatible data, every record is checked one by
 * one: a damaged one is set aside and the small details that can be fixed
 * safely are fixed, so one bad record never locks the owner out of the rest.
 * `repairs` says, in plain words, what was set aside or fixed. */
export function decodeStateReport(raw: string): { state: AdminState; repairs: string[] } {
  const parsed: unknown = JSON.parse(raw);
  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    parsed.scope !== "haki-forma-fictional-only" ||
    !Array.isArray(parsed.products) ||
    !Array.isArray(parsed.orders)
  )
    throw new Error(INCOMPATIBLE_STORAGE);
  const state = parsed as unknown as AdminState & { motion?: boolean };
  const repairs: string[] = [];
  const setAside = <T,>(list: unknown[], sound: (value: unknown) => value is T, one: string, many: string) => {
    const kept = list.filter(sound);
    const dropped = list.length - kept.length;
    if (dropped) repairs.push(dropped === 1 ? `1 ${one} dañado se apartó.` : `${dropped} ${many} dañados se apartaron.`);
    return kept;
  };
  const fixed = new Set<string>();

  state.products = setAside(state.products, soundProduct, "registro de prenda", "registros de prendas");
  const blank = blankProduct("");
  for (const p of state.products as unknown as Record<string, unknown>[])
    for (const [key, value] of Object.entries(blank))
      if (Array.isArray(value) ? !Array.isArray(p[key]) : typeof p[key] !== typeof value) {
        p[key] = Array.isArray(value) ? [...value] : value;
        fixed.add("prendas");
      }
  for (const p of state.products)
    if (!p.photos.every((i) => Number.isSafeInteger(i) && i >= 0)) {
      p.photos = p.photos.filter((i) => Number.isSafeInteger(i) && i >= 0);
      fixed.add("prendas");
    }
  for (const p of state.products)
    if (p.discount !== undefined && !validPercent(p.discount)) {
      delete p.discount;
      fixed.add("prendas");
    }

  state.orders = setAside(state.orders, soundOrder, "pedido", "pedidos");
  for (const o of state.orders) {
    const before = JSON.stringify(o);
    // Details that can be fixed without inventing money or garments.
    if (!validDate(o.pickupDate)) o.pickupDate = o.createdDate;
    if (!CHANNELS.includes(o.channel)) o.channel = "WhatsApp";
    if (!CARRIERS.includes(o.carrier)) o.carrier = "Pedidos Express";
    if (o.notes !== undefined && !isText(o.notes)) delete o.notes;
    if (o.receivedAt !== undefined && !isText(o.receivedAt)) delete o.receivedAt;
    if (o.archived !== undefined && typeof o.archived !== "boolean") o.archived = Boolean(o.archived);
    if (o.heldReceivedAt !== undefined && (!isText(o.heldReceivedAt) || o.status !== "No retirado"))
      delete o.heldReceivedAt;
    if (o.packagePhotoId !== undefined && !validPhotoId(o.packagePhotoId)) delete o.packagePhotoId;
    if (o.exchangeOf !== undefined && !isText(o.exchangeOf)) delete o.exchangeOf;
    if (o.discountCode !== undefined && !isText(o.discountCode)) delete o.discountCode;
    if (o.returned !== undefined && !Array.isArray(o.returned)) delete o.returned;
    if (o.packagePhoto !== undefined && !passes(() => validatePackagePhoto(o.packagePhoto))) delete o.packagePhoto;
    if (JSON.stringify(o) !== before) fixed.add("pedidos");
  }

  const list = (value: unknown, label: string) => {
    if (value === undefined || Array.isArray(value)) return (value as unknown[] | undefined) ?? [];
    repairs.push(`La lista de ${label} estaba dañada y se apartó.`);
    return [];
  };
  state.expenses = setAside(list(state.expenses, "gastos"), soundExpense, "gasto", "gastos");
  if (state.blacklist !== undefined)
    state.blacklist = setAside(list(state.blacklist, "la lista negra"), soundBlacklistEntry, "registro de la lista negra", "registros de la lista negra");
  if (state.discountCodes !== undefined)
    state.discountCodes = setAside(list(state.discountCodes, "códigos de descuento"), soundDiscountCode, "código de descuento", "códigos de descuento");
  if (state.storeDiscount !== undefined && !validPercent(state.storeDiscount)) {
    delete state.storeDiscount;
    fixed.add("descuentos");
  }
  state.members = setAside(list(state.members, "integrantes"), soundMember, "integrante", "integrantes");
  for (const m of state.members)
    for (const key of ["sales", "inventory", "collections"] as const)
      if (typeof m[key] !== "boolean") {
        m[key] = Boolean(m[key]);
        fixed.add("integrantes");
      }

  if (!isRecord(state.profile)) {
    state.profile = { name: "", email: "" };
    fixed.add("perfil");
  }
  if (!isText(state.profile.name) || !isText(state.profile.email)) {
    if (!isText(state.profile.name)) state.profile.name = "";
    if (!isText(state.profile.email)) state.profile.email = "";
    fixed.add("perfil");
  }
  // A damaged avatar never blocks the rest of the saved data: it is dropped.
  if (state.profile.photo !== undefined && !passes(() => validateProfilePhoto(state.profile.photo))) {
    delete state.profile.photo;
    fixed.add("perfil");
  }
  if (!["Claro", "Oscuro"].includes(state.theme)) {
    state.theme = "Claro";
    fixed.add("apariencia");
  }
  // An unknown design falls back to the classic look.
  if (state.design !== undefined && !DESIGNS.includes(state.design)) {
    delete state.design;
    fixed.add("apariencia");
  }
  // A damaged counter is recomputed from the orders (see nextOrderNumber).
  if (
    state.nextOrderNumber !== undefined &&
    (!Number.isSafeInteger(state.nextOrderNumber) || state.nextOrderNumber < 1)
  ) {
    delete state.nextOrderNumber;
    fixed.add("pedidos");
  }
  delete state.motion;
  if (fixed.size) repairs.push(`Se corrigieron detalles dañados en: ${[...fixed].join(", ")}.`);
  return { state, repairs };
}
/** Saved data, read tolerantly (see decodeStateReport). */
export function decodeState(raw: string): AdminState {
  return decodeStateReport(raw).state;
}

// ---------- backup file ----------

export const BACKUP_FORMAT = "haki-admin-backup";
/** Largest backup accepted, in characters (package photos make it grow). */
export const BACKUP_MAX_CHARS = 60_000_000;
export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: string;
  state: AdminState;
}
const NOT_A_BACKUP = "El archivo no es un respaldo compatible de HAKI Admin.";

/** The whole state as a backup file (JSON text). */
export function encodeBackup(state: AdminState, exportedAt: string): string {
  const backup: Backup = { format: BACKUP_FORMAT, version: 1, exportedAt, state };
  return JSON.stringify(backup);
}

/** A state coming from outside the app must be right as a whole: anything
 * the saved-data reader would set aside or fix is refused instead, so a
 * damaged or edited file never replaces good data. Returns a fresh copy. */
function validateBackupState(state: AdminState): AdminState {
  let report: ReturnType<typeof decodeStateReport>;
  try {
    report = decodeStateReport(JSON.stringify(state));
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (report.repairs.length) throw new Error(`El respaldo tiene datos dañados: ${report.repairs[0]}`);
  return report.state;
}

/** Reads a backup file. Throws a clear message for anything else. */
export function decodeBackup(raw: string): Backup {
  if (raw.length > BACKUP_MAX_CHARS) throw new Error("El archivo es demasiado grande para ser un respaldo.");
  let parsed: Partial<Backup> | null;
  try {
    parsed = JSON.parse(raw.replace(/^﻿/, ""));
  } catch {
    throw new Error(NOT_A_BACKUP);
  }
  if (
    !parsed ||
    parsed.format !== BACKUP_FORMAT ||
    parsed.version !== 1 ||
    typeof parsed.exportedAt !== "string" ||
    Number.isNaN(Date.parse(parsed.exportedAt)) ||
    !parsed.state
  )
    throw new Error(NOT_A_BACKUP);
  // Photo ids point into another device's photo store: only the images
  // written inside the file count.
  if (Array.isArray(parsed.state.orders))
    for (const o of parsed.state.orders) if (o && typeof o === "object") delete o.packagePhotoId;
  return { format: BACKUP_FORMAT, version: 1, exportedAt: parsed.exportedAt, state: validateBackupState(parsed.state) };
}

/** What a backup holds, to show before exporting or restoring. */
export function backupCounts(state: AdminState) {
  return {
    orders: state.orders.length,
    products: state.products.length,
    expenses: state.expenses.length,
    blacklist: (state.blacklist ?? []).length,
  };
}
