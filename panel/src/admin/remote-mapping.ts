// Explicit extension: the Node tests import this file.
// Translates the records of the live HAKI system (Supabase, dollars, Spanish
// field names) to this app's model (cents, one status) and back. The original
// record is kept in `remote.payload`, so saving never drops a field this app
// does not use (fechaExpress, destinoImagen, cobroSolicitadoAt…).
import {
  blankProduct,
  dayOf,
  EXPENSE_CATEGORIES,
  EXPENSE_METHODS,
  NUMBERING_FROM,
  SIZES,
  validPercent,
  type Carrier,
  type Channel,
  type Expense,
  type Order,
  type OrderStatus,
  type Product,
  type Size,
  type Stock,
} from "./model.ts";
import { normalizeFraming } from "./framing.ts";

type Json = Record<string, unknown>;
/** The store's generic drawings for garments without a photo. */
const PLACEHOLDER = /^images\/(producto|tee-black|tee-gray|leggings|shorts)\.svg$/;
const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
/** Dollars (as stored) to cents, without float drift: 25.1 → 2510. */
export const toCents = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
/** Cents to dollars with two decimals, as the server stores them. */
export const toDollars = (cents: number) => Number((cents / 100).toFixed(2));

export function carrierFrom(entrega: unknown): Carrier {
  const value = text(entrega).toLowerCase();
  if (value.includes("c807")) return "C807";
  if (value.includes("pedido express") || value.includes("pedidos express")) return "Pedidos Express";
  if (value.includes("delivery")) return "Delivery";
  return "Otro";
}
/** The server's spelling ("Pedido Express"), kept when the carrier did not change. */
export function entregaFrom(carrier: Carrier, previous?: unknown): string {
  if (previous !== undefined && carrierFrom(previous) === carrier) return text(previous);
  return carrier === "Pedidos Express" ? "Pedido Express" : carrier;
}

/** estado (Pendiente/Retirado/No retirado/Cancelado) + etapaEnvio
 * (Pedido tomado/Empacado/Enviado) → this app's single status. */
export function statusFrom(estado: unknown, etapa: unknown): OrderStatus {
  if (estado === "No retirado" || estado === "Cancelado") return "No retirado";
  if (estado === "Retirado") return "Entregado";
  if (etapa === "Enviado") return "En camino";
  if (etapa === "Empacado") return "Empacado";
  return "Tomado";
}
export function statusTo(status: OrderStatus, previous: Json = {}): { estado: string; etapaEnvio: string } {
  switch (status) {
    case "Tomado":
      return { estado: "Pendiente", etapaEnvio: "Pedido tomado" };
    case "Empacado":
      return { estado: "Pendiente", etapaEnvio: "Empacado" };
    case "En camino":
      return { estado: "Pendiente", etapaEnvio: "Enviado" };
    case "Entregado":
      return { estado: "Retirado", etapaEnvio: "Enviado" };
    case "No retirado":
      // "Cancelado" stays "Cancelado"; the stage is left as it was.
      return {
        estado: previous.estado === "Cancelado" ? "Cancelado" : "No retirado",
        etapaEnvio: text(previous.etapaEnvio) || "Pedido tomado",
      };
  }
}

const CHANNELS: Channel[] = ["WhatsApp", "Instagram", "Messenger"];

/** A server sale → Order. `number` is given by the caller (see numberOrders). */
export function orderFromSale(sale: Json, options: { number: string; archived?: boolean }): Order {
  const items = (Array.isArray(sale.items) ? sale.items : []).map((raw) => {
    const item = raw as Json;
    return {
      productId: text(item.codigo).toUpperCase(),
      name: text(item.nombre),
      code: text(item.codigo).toUpperCase(),
      size: (SIZES.includes(text(item.talla).toUpperCase() as Size) ? text(item.talla).toUpperCase() : "M") as Size,
      quantity: Math.max(1, Math.trunc(Number(item.cantidad) || 1)),
      unitPrice: toCents(item.precio),
    };
  });
  // Totals are rebuilt in cents from the lines, so they always add up.
  const subtotal = items.reduce((n, i) => n + i.unitPrice * i.quantity, 0);
  const shipping = toCents(sale.envio);
  const carrier = carrierFrom(sale.entrega);
  const order: Order = {
    id: text(sale.id),
    number: options.number,
    createdDate: text(sale.fecha),
    customer: text(sale.cliente),
    destination: text(sale.lugarHorario),
    pickupDate: text(sale.fechaRetiro) || text(sale.fecha),
    channel: CHANNELS.includes(sale.canal as Channel) ? (sale.canal as Channel) : "Instagram",
    carrier,
    items,
    shipping,
    subtotal,
    total: subtotal + shipping,
    payment: sale.dinero === "En caja" ? "En caja" : "Pendiente",
    status: statusFrom(sale.estado, sale.etapaEnvio),
    commission: carrier === "C807" ? toCents(sale.comisionC807) : 0,
    remote: { payload: sale, updatedAt: text(sale.updatedAt) || undefined },
  };
  if (order.payment === "En caja" && text(sale.fechaCobro)) order.receivedAt = dayOf(text(sale.fechaCobro));
  if (text(sale.notas).trim()) order.notes = text(sale.notas).trim();
  if (text(sale.fotoPaquete)) order.photoRef = text(sale.fotoPaquete);
  if (text(sale.cambioDe)) order.exchangeOf = text(sale.cambioDe);
  if (text(sale.codigoDescuento)) order.discountCode = text(sale.codigoDescuento);
  if (Array.isArray(sale.prendasDevueltas) && sale.prendasDevueltas.length) {
    order.returned = sale.prendasDevueltas.map((raw) => {
      const r = raw as Json;
      const code = text(r.codigo).toUpperCase();
      const size = text(r.talla).toUpperCase();
      return {
        productId: code,
        name: text(r.nombre),
        code,
        size: (SIZES.includes(size as Size) ? size : "M") as Size,
        quantity: Math.max(1, Math.trunc(Number(r.cantidad) || 1)),
        unitPrice: 0,
      };
    });
  }
  if (options.archived) order.archived = true;
  // A payment remembered while "No retirado" (see the status action).
  if (order.status === "No retirado" && text(sale.cobroRetenido)) order.heldReceivedAt = text(sale.cobroRetenido);
  return order;
}

/** HK numbers: the stored `numero` when there is one; otherwise by creation
 * order, after the highest stored one. From 1 January 2027 (Mario, 18/12)
 * the numbers start again at HK-00001, counted only among those orders. */
export function numberOrders(sales: Json[]) {
  const numbers = new Map<string, string>();
  const day = (sale: Json) => (text(sale.createdAt) || text(sale.fecha)).slice(0, 10);
  const fresh = (sale: Json) => day(sale) >= NUMBERING_FROM;
  let highest = 0;
  let highestFresh = 0;
  for (const sale of sales) {
    const match = /^HK-(\d+)$/.exec(text(sale.numero));
    if (!match) continue;
    if (fresh(sale)) highestFresh = Math.max(highestFresh, Number(match[1]));
    else highest = Math.max(highest, Number(match[1]));
  }
  const sorted = [...sales].sort((a, b) =>
    (text(a.createdAt) || text(a.fecha)).localeCompare(text(b.createdAt) || text(b.fecha)),
  );
  let next = highest;
  let nextFresh = highestFresh;
  for (const sale of sorted) {
    const stored = text(sale.numero);
    if (/^HK-\d+$/.test(stored)) numbers.set(text(sale.id), stored);
    else if (fresh(sale)) numbers.set(text(sale.id), `HK-${String(++nextFresh).padStart(5, "0")}`);
    else numbers.set(text(sale.id), `HK-${String(++next).padStart(4, "0")}`);
  }
  return { numbers, next: next + 1 };
}

/** The commission C807 keeps, in dollars. The server (haki_prepare_sale)
 * decides it again when it saves: 4% of the total over $25 or $1, only while
 * the order is still to collect; a paid order keeps what it was charged. */
function c807Fields(order: Pick<Order, "carrier" | "commission">) {
  if (order.carrier !== "C807") return { comisionC807: 0 };
  return { comisionC807: toDollars(order.commission ?? 0) };
}

/** Order (+ the catalog, for numeric product ids) → the record the server
 * saves. Starts from the original record so unknown fields survive. */
export function saleFromOrder(order: Order, productIds: Map<string, number>): Json {
  const previous = order.remote?.payload ?? {};
  // Old sales may hold garments no longer in the catalog: their stored id is kept.
  const storedIds = new Map(
    (Array.isArray(previous.items) ? previous.items : []).map((raw) => {
      const item = raw as Json;
      return [text(item.codigo).toUpperCase(), Number(item.productId)] as const;
    }),
  );
  const items = order.items.map((item) => {
    const productId = productIds.get(item.code) ?? productIds.get(item.productId) ?? storedIds.get(item.code);
    if (!productId) throw new Error(`La prenda ${item.name} no está en el catálogo.`);
    return {
      productId,
      codigo: item.code,
      nombre: item.name,
      talla: item.size,
      cantidad: item.quantity,
      precio: toDollars(item.unitPrice),
    };
  });
  const sale: Json = {
    ...previous,
    id: order.id,
    numero: order.number,
    fecha: order.createdDate,
    canal: order.channel,
    cliente: order.customer,
    lugarHorario: order.destination,
    fechaRetiro: order.pickupDate,
    items,
    envio: toDollars(order.shipping),
    subtotal: toDollars(order.subtotal),
    total: toDollars(order.total),
    entrega: entregaFrom(order.carrier, previous.entrega),
    ...statusTo(order.status, previous),
    dinero:
      order.payment === "En caja" ? "En caja" : previous.dinero === "No retiró" && order.status === "No retirado" ? "No retiró" : "Pendiente",
    notas: order.notes ?? "",
    ...c807Fields(order),
  };
  // Sales saved earlier may carry the old "v2" mark: it must not reach the server.
  delete sale.reglaC807;
  if (order.payment === "En caja") sale.fechaCobro = order.receivedAt ?? previous.fechaCobro ?? order.createdDate;
  else delete sale.fechaCobro;
  if (order.heldReceivedAt) sale.cobroRetenido = order.heldReceivedAt;
  else delete sale.cobroRetenido;
  if (order.photoRef) sale.fotoPaquete = order.photoRef;
  else delete sale.fotoPaquete;
  if (order.exchangeOf) sale.cambioDe = order.exchangeOf;
  else delete sale.cambioDe;
  delete sale.descuentoCodigo;
  if (order.discountCode) {
    sale.codigoDescuento = order.discountCode;
  } else {
    delete sale.codigoDescuento;
  }
  if (order.returned?.length)
    sale.prendasDevueltas = order.returned.map((r) => ({ productId: r.productId, codigo: r.code, nombre: r.name, talla: r.size, cantidad: r.quantity }));
  else delete sale.prendasDevueltas;
  if (order.remote?.updatedAt) sale.updatedAt = order.remote.updatedAt;
  return sale;
}

/** A catalog product + its stock row → Product (id = the product code). */
export function productFromCatalog(raw: Json, stock: Partial<Stock> | undefined): Product {
  const code = text(raw.codigo).toUpperCase();
  const images = [raw.imagen, raw.imagen2, raw.imagen3].map(text).filter((src) => src && !PLACEHOLDER.test(src));
  return {
    ...blankProduct(code),
    name: text(raw.nombre),
    code,
    price: toCents(raw.precio),
    stock: Object.fromEntries(SIZES.map((s) => [s, Math.max(0, Math.trunc(Number(stock?.[s]) || 0))])) as Stock,
    revision: 0,
    category: text(raw.categoria) || "Sin categoría",
    description: text(raw.descripcion),
    photos: [],
    visible: raw.borrador !== true,
    categories: Array.isArray(raw.colecciones) ? raw.colecciones.map(text) : [],
    colors: Array.isArray(raw.colores) ? raw.colores.map(text) : [],
    sizeGuide: text(raw.guiaTallas),
    featured: raw.masVendido === true,
    badge: text(raw.etiquetaMasVendido),
    remoteId: Number(raw.id) || undefined,
    images,
    framing: normalizeFraming(raw.encuadre),
    ...(validPercent(raw.descuento) ? { discount: raw.descuento } : {}),
    remote: { payload: raw },
  };
}

/** Product → catalog record, starting from the original one. */
export function catalogFromProduct(product: Product): Json {
  const previous = product.remote?.payload ?? {};
  // Without photos, the store's generic drawing (if it had one) is kept.
  const fallback = PLACEHOLDER.test(text(previous.imagen)) ? text(previous.imagen) : "";
  const [imagen = fallback, imagen2, imagen3] = product.images ?? [];
  const record: Json = {
    ...previous,
    id: product.remoteId ?? previous.id,
    codigo: product.code,
    nombre: product.name,
    precio: toDollars(product.price),
    categoria: product.category,
    descripcion: product.description,
    borrador: !product.visible,
    colecciones: product.categories,
    colores: product.colors,
    masVendido: product.featured,
    etiquetaMasVendido: product.badge,
    imagen,
  };
  if (product.sizeGuide) record.guiaTallas = product.sizeGuide;
  // Own discount (percent); none = the store-wide one applies.
  if (product.discount !== undefined) record.descuento = product.discount;
  else delete record.descuento;
  if (imagen2) record.imagen2 = imagen2;
  else delete record.imagen2;
  if (imagen3) record.imagen3 = imagen3;
  else delete record.imagen3;
  // The cover's framing on the store; none (or the default) = centred.
  const framing = imagen ? normalizeFraming(product.framing) : undefined;
  if (framing) record.encuadre = framing;
  else delete record.encuadre;
  return record;
}

export function expenseFromServer(raw: Json): Expense {
  const category = text(raw.categoria);
  const method = text(raw.metodo);
  return {
    id: text(raw.id),
    date: text(raw.fecha),
    category: (EXPENSE_CATEGORIES as readonly string[]).includes(category) ? (category as Expense["category"]) : "Otros",
    description: text(raw.descripcion),
    amount: toCents(raw.monto),
    method: (EXPENSE_METHODS as readonly string[]).includes(method) ? (method as Expense["method"]) : "Sin especificar",
    notes: text(raw.notas),
    revision: 0,
    remote: { payload: raw, updatedAt: text(raw.updatedAt) || undefined },
  };
}
export function expenseToServer(expense: Expense): Json {
  const previous = expense.remote?.payload ?? {};
  return {
    ...previous,
    id: expense.id,
    fecha: expense.date,
    categoria: expense.category,
    descripcion: expense.description,
    monto: toDollars(expense.amount),
    metodo: expense.method === "Sin especificar" ? "" : expense.method,
    notas: expense.notes,
  };
}
