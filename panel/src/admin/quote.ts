// Pure TypeScript with an explicit extension: the Node tests import this file.
// Reads a quotation sent from the online catalogue (WhatsApp/Instagram text)
// and turns it into the garments of a new order. Only the name, the garments
// and the amounts are taken; destination, carrier and payment stay manual.
import { normalizeCode, salePrice, SIZES, type AdminState, type Item, type Size } from "./model.ts";

export interface QuoteLine {
  name: string;
  code: string;
  size: Size;
  quantity: number;
  /** Line amount as written in the quotation, in cents. */
  amount: number;
}
export interface Quote {
  customer: string;
  lines: QuoteLine[];
  subtotal?: number;
  shipping?: number;
  /** The quotation had a shipping line that could not be read safely. */
  shippingIgnored?: boolean;
  total?: number;
  /** "Código de descuento" typed by the customer (as written). */
  discountCode?: string;
}

/** Longest text read, and most garment lines: a real quotation is far shorter. */
export const QUOTE_MAX_CHARS = 20_000;
const QUOTE_MAX_LINES = 50;
const CUSTOMER_MAX = 120;
/** Highest shipping taken from a quotation ($100.00); above it the amount is
 * surely misread, so it is left for the owner to type. */
export const QUOTE_MAX_SHIPPING = 10_000;

/** An amount as people write it, in cents: "26", "26.00", "26,00",
 * "1,234.56" or "1.234,56". With both marks, the last one is the decimal one;
 * with one mark, it is decimal when 1–2 digits follow it and a thousands mark
 * when groups of 3 follow. Anything else is undefined, never a guess. */
export function quoteCents(value: string): number | undefined {
  const text = value.trim();
  if (!/^\d[\d.,]*$/.test(text) || /[.,]{2}|[.,]$/.test(text)) return undefined;
  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  let whole = text;
  let decimals = "";
  if (lastDot >= 0 && lastComma >= 0) {
    const mark = lastDot > lastComma ? "." : ",";
    const at = Math.max(lastDot, lastComma);
    whole = text.slice(0, at);
    decimals = text.slice(at + 1);
    if (whole.includes(mark)) return undefined; // e.g. "1.234.56,7"
    if (!/^\d{1,3}([.,]\d{3})*$/.test(whole)) return undefined;
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? "." : ",";
    const parts = text.split(mark);
    if (parts.length === 2 && parts[1].length <= 2) [whole, decimals] = parts;
    else if (parts.slice(1).every((p) => p.length === 3) && parts[0].length <= 3) whole = text;
    else return undefined;
  }
  if (decimals && !/^\d{1,2}$/.test(decimals)) return undefined;
  const units = Number(whole.replace(/[.,]/g, ""));
  const result = units * 100 + Number(decimals.padEnd(2, "0") || 0);
  return Number.isSafeInteger(result) && result <= 99_999_999 ? result : undefined;
}

function labelled(text: string, label: string) {
  const match = text.match(new RegExp(`^[ \\t]*${label}[ \\t]*:[ \\t]*(.+)$`, "im"));
  return match ? match[1].trim() : "";
}
function amount(text: string, label: string) {
  const value = labelled(text, label).match(/\$?\s*([\d.,]+)/);
  return value ? quoteCents(value[1]) : undefined;
}

/** "Código de descuento: CREADOR10 (-10%)" → "CREADOR10". */
function discountCode(text: string) {
  return normalizeCode(labelled(text, "C[óo]digo de descuento").split(/[\s(]/)[0] ?? "").slice(0, 30);
}

/** "* BOXY SKULL (YLAF-01) — Talla L x1 — $26.00" (dashes, bullets and the
 * "x" may vary). Throws a clear message when the text is not a quotation. */
export function parseQuote(text: string): Quote {
  const source = String(text ?? "").replace(/\r/g, "");
  if (source.length > QUOTE_MAX_CHARS) throw new Error("El texto es demasiado largo para ser una cotización.");
  const customer = labelled(source, "Nombre").slice(0, CUSTOMER_MAX).trim();
  const lines: QuoteLine[] = [];
  const line = /^[ \t]*[*•·-][ \t]*(.+?)[ \t]*\(([^)]+)\)[ \t]*[—–-]+[ \t]*Talla[ \t]+([A-Za-z]+)[ \t]*[x×][ \t]*(\d+)[ \t]*(?:[—–-]+[ \t]*\$?[ \t]*([\d.,]+))?/gim;
  for (const match of source.matchAll(line)) {
    const size = match[3].toUpperCase() as Size;
    if (!SIZES.includes(size)) throw new Error(`Talla no reconocida en la cotización: ${match[3]}.`);
    const quantity = Number(match[4]);
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Revisa las cantidades de la cotización.");
    if (quantity > 999) throw new Error("Revisa las cantidades de la cotización.");
    if (lines.length >= QUOTE_MAX_LINES) throw new Error("La cotización tiene demasiadas prendas.");
    lines.push({
      name: match[1].trim(),
      code: match[2].trim(),
      size,
      quantity,
      amount: match[5] ? (quoteCents(match[5]) ?? 0) : 0,
    });
  }
  if (!customer) throw new Error("No se encontró el nombre en la cotización.");
  if (!lines.length) throw new Error("No se encontraron prendas en la cotización.");
  const shipping = amount(source, "Env[ií]o estimado");
  return {
    customer,
    lines,
    subtotal: amount(source, "Subtotal de prendas"),
    // A misread or implausible shipping is never prefilled.
    shipping: shipping !== undefined && shipping <= QUOTE_MAX_SHIPPING ? shipping : undefined,
    shippingIgnored: labelled(source, "Env[ií]o estimado") !== "" && (shipping === undefined || shipping > QUOTE_MAX_SHIPPING),
    total: amount(source, "Total estimado"),
    ...(discountCode(source) ? { discountCode: discountCode(source) } : {}),
  };
}

/** Matches each quoted garment with the inventory (by code, then by name)
 * and checks stock. Returns the order lines and any price difference. */
export function quoteToItems(state: AdminState, quote: Quote) {
  const items: Item[] = [];
  for (const line of quote.lines) {
    const code = line.code.toLowerCase();
    const name = line.name.toLowerCase();
    const product =
      state.products.find((p) => p.code.trim().toLowerCase() === code) ??
      state.products.find((p) => p.name.trim().toLowerCase() === name);
    if (!product) throw new Error(`No está en el inventario: ${line.name} (${line.code}).`);
    const existing = items.find((i) => i.productId === product.id && i.size === line.size);
    if (existing) existing.quantity += line.quantity;
    else items.push({ productId: product.id, size: line.size, quantity: line.quantity });
  }
  for (const item of items) {
    const product = state.products.find((p) => p.id === item.productId)!;
    if (product.stock[item.size] < item.quantity)
      throw new Error(`${product.name}, talla ${item.size}: solo quedan ${product.stock[item.size]} unidades.`);
  }
  // Today's prices with the store discount; the code only frees the shipping.
  const code = (state.discountCodes ?? []).find((c) => c.active && normalizeCode(c.code) === (quote.discountCode ?? ""));
  const catalogSubtotal = items.reduce(
    (sum, item) =>
      sum + salePrice(state, state.products.find((p) => p.id === item.productId)!) * item.quantity,
    0,
  );
  const quotedSubtotal = quote.subtotal ?? quote.lines.reduce((sum, l) => sum + l.amount, 0);
  return {
    items,
    /** The quoted code when it is active here; an unknown one is left out. */
    discountCode: code?.code,
    codeUnknown: Boolean(quote.discountCode && !code),
    catalogSubtotal,
    quotedSubtotal,
    /** True when today's prices differ from what the customer was quoted. */
    priceChanged: quotedSubtotal > 0 && quotedSubtotal !== catalogSubtotal,
  };
}
