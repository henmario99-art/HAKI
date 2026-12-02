// Explicit extension, like repository.ts: the Node tests import this file.
import { CARRIERS, collectible, EXPENSE_CATEGORIES, EXPENSE_METHODS, holdsSale, SIZES, weekDates, type AdminState, type Order, type Size } from "../model.ts";

/** The day an order belongs to in Ventas, the summaries and the dashboard:
 * its pickup date (16/11/2026). Moving the pickup to next Monday moves
 * the order to next week. */
export const orderDay = (order: Pick<Order, "pickupDate">) => order.pickupDate;

/** Orders not yet sent or picked up: they still have to leave the store. */
export const isPending = (order: Order) => order.status === "Tomado" || order.status === "Empacado";

/** The week at a glance, for orders picked up that week (cents and counts).
 * Archived orders are left out; "No retirado" ones count as orders but carry
 * no money and no garments (their stock and balance went back). */
export function weekStats(state: AdminState, date: string) {
  const days = weekDates(date);
  const orders = state.orders.filter((o) => !o.archived && days.includes(orderDay(o)));
  const sold = orders.filter(holdsSale);
  return {
    days,
    /** Value of every garment sold: the sum of each line, without shipping. */
    sales: sold.reduce((n, o) => n + o.subtotal, 0),
    /** Still to collect: garments plus shipping of every unpaid order of the
     * week, whether or not the customer has picked it up yet (an order already
     * sent but not collected counts). Cancelled ("No retirado") and archived
     * orders carry no money. */
    toCollect: sold.filter((o) => o.payment === "Pendiente").reduce((n, o) => n + o.total, 0),
    orders: orders.length,
    garments: sold.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0),
    pending: orders.filter(isPending).length,
    notCollected: orders.filter((o) => o.status === "No retirado").length,
  };
}

/** Cobros at a glance for some days (a week, or one chosen day): what is
 * still to collect and what is already in the till, overall and by carrier. */
export function collectionStats(state: AdminState, days: string[]) {
  const orders = state.orders.filter((o) => collectible(o) && days.includes(o.pickupDate));
  const pending = orders.filter((o) => o.payment === "Pendiente");
  const paid = orders.filter((o) => o.payment === "En caja");
  const sum = (list: Order[]) => list.reduce((n, o) => n + o.total, 0);
  return {
    toCollect: sum(pending),
    pendingPackages: pending.length,
    inCash: sum(paid),
    paidPackages: paid.length,
    packages: orders.length,
    byCarrier: CARRIERS.map((carrier) => {
      const own = pending.filter((o) => o.carrier === carrier);
      return { carrier, toCollect: sum(own), packages: own.length };
    }),
  };
}

/** Gastos at a glance for some days: total, count, by category and method
 * (only those used), largest first. */
export function expenseStats(state: AdminState, days: string[]) {
  const entries = state.expenses.filter((e) => days.includes(e.date));
  const total = entries.reduce((n, e) => n + e.amount, 0);
  const group = <K extends string>(keys: readonly K[], key: (e: (typeof entries)[number]) => K) =>
    keys
      .map((k) => {
        const own = entries.filter((e) => key(e) === k);
        return { name: k as string, amount: own.reduce((n, e) => n + e.amount, 0), count: own.length };
      })
      .filter((g) => g.count > 0)
      .sort((a, b) => b.amount - a.amount);
  return {
    total,
    count: entries.length,
    byCategory: group(EXPENSE_CATEGORIES, (e) => e.category),
    byMethod: group(EXPENSE_METHODS, (e) => e.method),
  };
}

/** Inventory summary: all garments (every size added up), low stock, and
 * the units available per size. */
export function inventoryStats(state: AdminState, lowAt = 3) {
  const bySize = { S: 0, M: 0, L: 0, XL: 0 } as Record<Size, number>;
  let total = 0;
  let low = 0;
  let hidden = 0;
  for (const p of state.products) {
    let units = 0;
    for (const size of SIZES) {
      bySize[size] += p.stock[size];
      units += p.stock[size];
    }
    total += units;
    if (units <= lowAt) low += 1;
    if (!p.visible) hidden += 1;
  }
  return { total, products: state.products.length, low, hidden, bySize };
}
