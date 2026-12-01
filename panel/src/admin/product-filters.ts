// Explicit extension: the Node tests import this file.
import type { Product } from "./model.ts";

/** The filters of the garment picker (new order), in the order they show. */
export const PICKER_FILTERS = ["Camisas", "Camisetas", "Oversized", "Joggers"] as const;
export type PickerFilter = (typeof PICKER_FILTERS)[number];

/** What each filter looks for, in the store's collection names and, for
 * garments that belong to no collection yet, in the garment's own name.
 * "Camisetas" includes the centros; "Oversized" includes the boxy fit. */
const COLLECTION: Record<PickerFilter, RegExp> = {
  Camisas: /^camisas?\b/i,
  Camisetas: /camiseta|centro/i,
  Oversized: /oversized|boxy/i,
  Joggers: /jogger/i,
};
const BY_NAME: Record<PickerFilter, RegExp> = {
  Camisas: /camisa|manga larga/i,
  Camisetas: /camiseta|centro|compresi[oó]n/i,
  Oversized: /oversized|boxy/i,
  Joggers: /jogger|pants|short/i,
};
/** A centro or an oversized/boxy garment is one whichever collection it is in. */
const ALWAYS_BY_NAME: Partial<Record<PickerFilter, RegExp>> = {
  Camisetas: /centro/i,
  Oversized: /oversized|boxy/i,
};

/** Store collection id → its name, from the store's settings. */
export function collectionNames(config: Record<string, unknown> | null | undefined): Record<string, string> {
  const list = Array.isArray(config?.colecciones) ? (config.colecciones as unknown[]) : [];
  const names: Record<string, string> = {};
  for (const item of list) {
    const entry = item as { id?: unknown; nombre?: unknown };
    if (typeof entry?.id === "string" && typeof entry.nombre === "string") names[entry.id] = entry.nombre;
  }
  return names;
}

/** Whether a garment shows under a picker filter. The `category` field of the
 * catalog is not used: in the live catalog it is often wrong (pants marked as
 * "Camisetas"); the collections the owner set up in the store are. */
export function matchesFilter(product: Pick<Product, "name" | "categories">, filter: PickerFilter, names: Record<string, string> = {}) {
  if (ALWAYS_BY_NAME[filter]?.test(product.name)) return true;
  const collections = product.categories.map((id) => names[id] ?? id);
  if (collections.length) return collections.some((name) => COLLECTION[filter].test(name));
  return BY_NAME[filter].test(product.name);
}
