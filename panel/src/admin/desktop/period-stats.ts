// Explicit extension, like repository.ts: the Node tests import this file.
import { collectible, holdsSale, ORDER_STATUSES, orderCommission, shiftDate, type AdminState, type Channel, type OrderStatus } from "../model.ts";

/** Every date from `start` to `end`, both included (YYYY-MM-DD). */
export function rangeDays(start: string, end: string) {
  const days: string[] = [];
  if (!start || !end || start > end) return days;
  for (let day = start; day <= end && days.length < 400; day = shiftDate(day, 1)) days.push(day);
  return days;
}

/** The period of the same length right before [start, end], to compare with. */
export function previousRange(start: string, end: string) {
  const length = rangeDays(start, end).length;
  return { start: shiftDate(start, -length), end: shiftDate(start, -1) };
}

/** Relative change; null when there is nothing to compare against. */
export function change(now: number, before: number) {
  if (before === 0) return now === 0 ? 0 : null;
  return (now - before) / before;
}

const LOW_STOCK = 3;

/** Business figures for the orders taken and expenses paid in a date range.
 * Amounts are in cents. "Neto" is the garments alone; shipping is apart. */
export function periodStats(state: AdminState, start: string, end: string) {
  const days = rangeDays(start, end);
  const inRange = (date: string) => date >= start && date <= end;
  // Archived orders are left out. "No retirado" ones count as orders taken but
  // carry no money nor garments: their stock and balance went back.
  const orders = state.orders.filter((o) => !o.archived && inRange(o.pickupDate));
  const sold = orders.filter(holdsSale);
  const collect = state.orders.filter((o) => collectible(o) && inRange(o.pickupDate));
  const expenses = state.expenses.filter((e) => inRange(e.date));

  const net = sold.reduce((n, o) => n + o.subtotal, 0);
  const shipping = sold.reduce((n, o) => n + o.shipping, 0);
  const spent = expenses.reduce((n, e) => n + e.amount, 0);
  const commissionTotal = sold.reduce((n, o) => n + orderCommission(o), 0);
  const garments = sold.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0);

  const byDay = days.map((date) => {
    const dayOrders = orders.filter((o) => o.pickupDate === date);
    return { date, net: dayOrders.filter(holdsSale).reduce((n, o) => n + o.subtotal, 0), orders: dayOrders.length };
  });

  const productMap = new Map<string, { productId: string; name: string; quantity: number; amount: number }>();
  for (const order of sold)
    for (const item of order.items) {
      const entry = productMap.get(item.productId) ?? { productId: item.productId, name: item.name, quantity: 0, amount: 0 };
      entry.quantity += item.quantity;
      entry.amount += item.unitPrice * item.quantity;
      productMap.set(item.productId, entry);
    }
  const products = [...productMap.values()].sort((a, b) => b.quantity - a.quantity || b.amount - a.amount);

  const channels = (["WhatsApp", "Instagram", "Messenger"] as Channel[]).map((channel) => {
    const list = orders.filter((o) => o.channel === channel);
    return { channel, orders: list.length, amount: list.filter(holdsSale).reduce((n, o) => n + o.subtotal, 0) };
  });
  const statuses = ORDER_STATUSES.map((status: OrderStatus) => ({ status, orders: orders.filter((o) => o.status === status).length }));

  const destinationMap = new Map<string, { name: string; orders: number }>();
  for (const order of orders) {
    const key = order.destination.trim().toLowerCase();
    if (!key) continue;
    const entry = destinationMap.get(key) ?? { name: order.destination.trim(), orders: 0 };
    entry.orders += 1;
    destinationMap.set(key, entry);
  }
  const destinations = [...destinationMap.values()].sort((a, b) => b.orders - a.orders);

  const categoryMap = new Map<string, number>();
  for (const expense of expenses) categoryMap.set(expense.category, (categoryMap.get(expense.category) ?? 0) + expense.amount);
  const expenseCategories = [...categoryMap.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);

  const lowStock = state.products
    .map((p) => ({ productId: p.id, name: p.name, stock: Object.values(p.stock).reduce((n, v) => n + v, 0) }))
    .filter((p) => p.stock <= LOW_STOCK)
    .sort((a, b) => a.stock - b.stock);

  return {
    days,
    /** Garments sold (sum of each line), without shipping. */
    net,
    shipping,
    /** Everything charged: garments plus shipping. */
    gross: net + shipping,
    expenses: spent,
    /** What C807 keeps (4% of the total over $25, else $1) on orders it collected. */
    commissions: commissionTotal,
    c807Orders: sold.filter((o) => o.carrier === "C807").length,
    /** Total que queda = garments − C807 commissions − expenses (agreed formula). */
    left: net - commissionTotal - spent,
    /** Collection follows the pickup date, like the Cobros screen: money
     * already in the till for the orders picked up in the period… */
    inCash: collect.filter((o) => o.payment === "En caja").reduce((n, o) => n + o.total, 0),
    /** …and still to collect (garments plus shipping). */
    pending: collect.filter((o) => o.payment === "Pendiente").reduce((n, o) => n + o.total, 0),
    orders: orders.length,
    garments,
    averageTicket: sold.length ? Math.round((net + shipping) / sold.length) : 0,
    byDay,
    products,
    channels,
    statuses,
    destinations,
    expenseCategories,
    lowStock,
  };
}

export type PeriodStats = ReturnType<typeof periodStats>;
