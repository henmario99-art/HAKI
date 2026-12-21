import { test } from "node:test";
import assert from "node:assert/strict";
import {
  backupCounts,
  blankProduct,
  createExampleData as createSeed,
  createSeed as createEmptySeed,
  blacklistMatches,
  dayOf,
  decodeBackup,
  decodeState,
  decodeStateReport,
  draftFromOrder,
  encodeBackup,
  exchangeDraft,
  localDate,
  mostStockFirst,
  newDraft,
  nextOrderNumber,
  nextStatus,
  orderCommission,
  parseMoney,
  priceDraft,
  draftFreeShipping,
  reduceAdmin,
  STORAGE_KEY,
  unitsLeft,
  validDate,
  shiftDate,
  weekDates,
  type AdminState,
  type Draft,
  type Expense,
} from "../src/admin/model.ts";
import { AdminRepository, CONFLICT_MESSAGE, RECOVERY_KEY, type PhotoStore, type Storage } from "../src/admin/repository.ts";

const date = "2026-11-08";
function draft(id = "test-order"): Draft {
  return {
    ...newDraft(),
    id,
    customer: "Cliente ficticio",
    destination: "Santa Ana",
    pickupDate: date,
    channel: "WhatsApp",
    carrier: "Pedidos Express",
    items: [{ productId: "boxy-skull", size: "M", quantity: 2 }],
    shipping: "1.25",
  };
}
function save(state: AdminState, order = draft()) {
  return reduceAdmin(state, { type: "save-order", draft: order, date });
}

test("cambio de prenda: pedido nuevo vinculado, prenda gratis, envío doble y stock normal", () => {
  let s = save(createSeed(date));
  const original = s.orders.find((o) => o.id === "test-order")!;
  const before = s.products.find((p) => p.id === "pants-core")!.stock.L;
  const skullBefore = s.products.find((p) => p.id === "boxy-skull")!.stock.M;
  const ex = exchangeDraft(original, date, s.orders);
  assert.equal(ex.exchangeOf, original.id);
  assert.equal(ex.shipping, ((original.shipping * 2) / 100).toFixed(2));
  assert.equal(ex.customer, original.customer);
  s = reduceAdmin(s, {
    type: "save-order",
    draft: { ...ex, id: "exchange-1", items: [{ productId: "pants-core", size: "L", quantity: 1 }] },
    date,
  });
  const created = s.orders.find((o) => o.id === "exchange-1")!;
  assert.equal(created.exchangeOf, original.id);
  assert.equal(created.subtotal, 0);
  assert.equal(created.items[0].unitPrice, 0);
  assert.equal(created.shipping, original.shipping * 2);
  assert.equal(created.total, original.shipping * 2);
  assert.equal(created.payment, "Pendiente");
  assert.equal(s.products.find((p) => p.id === "pants-core")!.stock.L, before - 1);
  // The two skulls the customer sent back are in the stock again.
  assert.equal(s.products.find((p) => p.id === "boxy-skull")!.stock.M, skullBefore + 2);
  // The original order is untouched.
  assert.deepEqual(s.orders.find((o) => o.id === original.id), original);
  // Default: everything the original had comes back (2 skulls size M).
  assert.equal(created.returned?.[0].quantity, 2);
  // Editing the exchange never charges the new garments.
  const edited = reduceAdmin(s, {
    type: "edit-order",
    id: "exchange-1",
    draft: { ...draftFromOrder(created), items: [{ productId: "pants-core", size: "L", quantity: 1 }, { productId: "boxy-skull", size: "M", quantity: 1 }] },
  });
  assert.equal(edited.orders.find((o) => o.id === "exchange-1")!.subtotal, 0);
  // A second exchange of the same order can't take back more than it had.
  assert.throws(
    () =>
      reduceAdmin(s, {
        type: "save-order",
        draft: { ...ex, id: "exchange-2", items: [{ productId: "pants-core", size: "L", quantity: 1 }], returnedItems: [{ productId: "boxy-skull", size: "M", quantity: 1 }] },
        date,
      }),
    /sin pasar/,
  );
  // Partial return: only one of the two garments comes back.
  const partial = reduceAdmin(createSeed(date), { type: "save-order", draft: draft("p-order"), date });
  const po = partial.orders.find((o) => o.id === "p-order")!;
  const m0 = partial.products.find((p) => p.id === "boxy-skull")!.stock.M;
  const after = reduceAdmin(partial, {
    type: "save-order",
    draft: { ...exchangeDraft(po, date, partial.orders), id: "p-ex", items: [{ productId: "pants-core", size: "L", quantity: 1 }], returnedItems: [{ productId: "boxy-skull", size: "M", quantity: 1 }] },
    date,
  });
  assert.equal(after.products.find((p) => p.id === "boxy-skull")!.stock.M, m0 + 1);
  // Nothing returned: stock only goes down for the new garment.
  const none = reduceAdmin(partial, {
    type: "save-order",
    draft: { ...exchangeDraft(po, date, partial.orders), id: "n-ex", items: [{ productId: "pants-core", size: "L", quantity: 1 }], returnedItems: [] },
    date,
  });
  assert.equal(none.products.find((p) => p.id === "boxy-skull")!.stock.M, m0);
  assert.equal(none.orders.find((o) => o.id === "n-ex")!.returned, undefined);
});

test("editar pedido: corrige datos y prendas moviendo solo la diferencia de stock", () => {
  let s = save(createSeed(date));
  const order = s.orders.find((o) => o.id === "test-order")!;
  const skull = () => s.products.find((p) => p.id === "boxy-skull")!;
  const core = () => s.products.find((p) => p.id === "pants-core")!;
  const m0 = skull().stock.M;
  const l0 = core().stock.L;
  const soldAt = order.items[0].unitPrice;
  // A later price change never rewrites what was sold.
  s = reduceAdmin(s, { type: "product", product: { ...skull(), price: soldAt + 500 }, revision: skull().revision });
  const coreRevision = core().revision;
  // Only the customer changes: stock and products stay untouched.
  const renamed = reduceAdmin(s, { type: "edit-order", id: order.id, draft: { ...draftFromOrder(order), customer: "  Otro Cliente " } });
  assert.equal(renamed.orders.find((o) => o.id === order.id)!.customer, "Otro Cliente");
  assert.deepEqual(renamed.products.map((p) => p.revision), s.products.map((p) => p.revision));
  // One fewer skull, one pants added, new carrier and shipping.
  s = reduceAdmin(s, {
    type: "edit-order",
    id: order.id,
    draft: {
      ...draftFromOrder(order),
      items: [{ productId: "boxy-skull", size: "M", quantity: 1 }, { productId: "pants-core", size: "L", quantity: 1 }],
      shipping: "3.00",
      destination: "Metrocentro",
    },
  });
  const edited = s.orders.find((o) => o.id === order.id)!;
  assert.deepEqual([edited.number, edited.status, edited.createdDate], [order.number, order.status, order.createdDate]);
  assert.equal(edited.items.find((i) => i.productId === "boxy-skull")!.unitPrice, soldAt);
  assert.equal(edited.items.find((i) => i.productId === "pants-core")!.unitPrice, core().price);
  assert.equal(edited.subtotal, soldAt + core().price);
  assert.deepEqual([edited.shipping, edited.total, edited.destination], [300, edited.subtotal + 300, "Metrocentro"]);
  assert.deepEqual([skull().stock.M, core().stock.L, core().revision], [m0 + 1, l0 - 1, coreRevision + 1]);
  // More than the stock (plus what the order already holds) is refused.
  assert.throws(
    () => reduceAdmin(s, { type: "edit-order", id: order.id, draft: { ...draftFromOrder(edited), items: [{ productId: "pants-core", size: "L", quantity: l0 + 1 }] } }),
    /no quedan unidades suficientes/,
  );
  assert.throws(() => reduceAdmin(s, { type: "edit-order", id: order.id, draft: { ...draftFromOrder(edited), items: [] } }), /al menos una prenda/);
  // A "No retirado" order holds no stock: editing it moves none.
  const cancelled = reduceAdmin(s, { type: "status", id: order.id, status: "No retirado" });
  const recut = reduceAdmin(cancelled, { type: "edit-order", id: order.id, draft: { ...draftFromOrder(edited), items: [{ productId: "boxy-skull", size: "M", quantity: 2 }] } });
  assert.deepEqual(recut.products, cancelled.products);
  const archived = reduceAdmin(s, { type: "archive-order", id: order.id });
  assert.throws(() => reduceAdmin(archived, { type: "edit-order", id: order.id, draft: draftFromOrder(edited) }), /Restaura/);
});
test("resumen de gastos: total, por categoría y por método de la semana", async () => {
  const { expenseStats } = await import("../src/admin/desktop/week-stats.ts");
  const week = weekDates(date);
  let s = createSeed(date);
  const base = expenseStats(s, week);
  const add = (id: string, amount: number, category: Expense["category"], method: Expense["method"], day = week[1]) => {
    s = reduceAdmin(s, { type: "save-expense", expense: { id, date: day, category, description: "", amount, method, notes: "", revision: 0 } });
  };
  add("g-a", 1000, "Guías", "Efectivo");
  add("g-b", 500, "Guías", "Transferencia");
  add("g-c", 700, "Guías", "Efectivo", shiftDate(week[6], 1)); // next week: left out
  const stats = expenseStats(s, week);
  assert.deepEqual([stats.total - base.total, stats.count - base.count], [1500, 2]);
  assert.equal(stats.byCategory.reduce((n, g) => n + g.amount, 0), stats.total);
  assert.equal(stats.byMethod.reduce((n, g) => n + g.amount, 0), stats.total);
  assert.equal(expenseStats(s, [week[1]]).byCategory.find((g) => g.name === "Guías")!.amount >= 1500, true);
});
test("lista negra: solo alerta cuando coinciden nombre Y destino; nunca bloquea", async () => {
  const { blacklistMatches } = await import("../src/admin/model.ts");
  let s = reduceAdmin(createSeed(date), {
    type: "save-blacklist",
    entry: { id: "bl-1", name: "Juan Carlos", phone: "7000-0000", destination: "Santa Ana", reason: "No retiró", notes: "", addedDate: date, revision: 0 },
  });
  assert.equal(s.blacklist!.length, 1);
  assert.equal(blacklistMatches(s, "Juan Carlos", "San Salvador").length, 0, "solo el nombre no basta");
  assert.equal(blacklistMatches(s, "Pedro", "Santa Ana").length, 0, "solo el destino no basta");
  assert.equal(blacklistMatches(s, "juan  carlos", "SANTA ANA").length, 1);
  assert.equal(blacklistMatches(s, "Juan Carlos Pérez", "Santa Ana, centro").length, 1);
  assert.equal(blacklistMatches(s, "Juan", "Santa Ana").length, 0, "un solo nombre es demasiado amplio");
  // A matching customer can still be saved: the warning never blocks.
  s = reduceAdmin(s, { type: "save-order", draft: { ...draft("bl-order"), customer: "Juan Carlos", destination: "Santa Ana" }, date });
  assert.ok(s.orders.some((o) => o.id === "bl-order"));
  assert.throws(() => reduceAdmin(s, { type: "save-blacklist", entry: { ...s.blacklist![0], destination: " ", revision: 1 } }), /destino/);
  assert.throws(() => reduceAdmin(s, { type: "save-blacklist", entry: { ...s.blacklist![0], name: "Otro", revision: 0 } }), /cambió/);
  s = reduceAdmin(s, { type: "delete-blacklist", id: "bl-1" });
  assert.equal(s.blacklist!.length, 0);
});

test("pegar cotización: toma nombre, prendas y montos del texto del catálogo", async () => {
  const { parseQuote, quoteToItems } = await import("../src/admin/quote.ts");
  const text = [
    "Hola HAKI 👋",
    "Quiero solicitar una cotización.",
    "",
    "Nombre: Saúl Sánchez",
    "Departamento: San Salvador",
    "Municipio: San Salvador",
    "",
    "Productos:",
    "* BOXY SKULL (YLAF-01) — Talla L x1 — $26.00",
    "",
    "Subtotal de prendas: $26.00",
    "Envío estimado: $1.00",
    "Total estimado: $27.00",
    "",
    "Autorizo el uso de estos datos para atender mi cotización conforme al aviso de privacidad de HAKI versión 2026-10-27.2.",
  ].join("\r\n");
  const quote = parseQuote(text);
  assert.equal(quote.customer, "Saúl Sánchez");
  assert.deepEqual(quote.lines, [{ name: "BOXY SKULL", code: "YLAF-01", size: "L", quantity: 1, amount: 2600 }]);
  assert.equal(quote.subtotal, 2600);
  assert.equal(quote.shipping, 100);
  assert.equal(quote.total, 2700);
  const seed = createSeed(date);
  const result = quoteToItems(seed, quote);
  assert.deepEqual(result.items, [{ productId: "boxy-skull", size: "L", quantity: 1 }]);
  assert.equal(result.priceChanged, seed.products.find((p) => p.id === "boxy-skull")!.price !== 2600);
  // Variants: plain dashes, "×", several lines of the same garment.
  const two = parseQuote("Nombre: Ana\n- BOXY SKULL (ylaf-01) - Talla l × 1 - $26.00\n• BOXY SKULL (YLAF-01) — Talla L x1 — $26.00");
  assert.deepEqual(quoteToItems(seed, two).items, [{ productId: "boxy-skull", size: "L", quantity: 2 }]);
  // Amounts as people write them; never a guess.
  const { quoteCents } = await import("../src/admin/quote.ts");
  const amounts: [string, number | undefined][] = [
    ["26", 2600], ["26.00", 2600], ["26,00", 2600], ["3,50", 350], ["3.5", 350], ["1,5", 150],
    ["1,234.56", 123456], ["1.234,56", 123456], ["1,000", 100000], ["1.000", 100000], ["12,345", 1234500], ["1,234,567", undefined /* over $999,999.99 */],
    ["", undefined], ["abc", undefined], ["1.2.3", undefined], ["3,", undefined], ["3,505", 350500], ["3,5050", undefined],
    ["1.234.56,7", undefined], ["1..2", undefined], ["99999999999", undefined],
  ];
  for (const [text, cents] of amounts) assert.equal(quoteCents(text), cents, text);
  // Comma decimals no longer turn $3,50 into $350; a shipping line that cannot
  // be read safely is left for the owner and flagged.
  const comma = parseQuote("Nombre: Ana\n* BOXY SKULL (YLAF-01) — Talla L x1 — $26,00\nSubtotal de prendas: $26,00\nEnvío estimado: $3,50");
  assert.deepEqual([comma.lines[0].amount, comma.subtotal, comma.shipping, comma.shippingIgnored], [2600, 2600, 350, false]);
  const odd = parseQuote("Nombre: Ana\n* BOXY SKULL (YLAF-01) — Talla L x1\nEnvío estimado: $350.000");
  assert.deepEqual([odd.shipping, odd.shippingIgnored], [undefined, true]);
  assert.throws(() => parseQuote("Nombre: Ana\n" + "x".repeat(20_001)), /demasiado largo/);
  assert.throws(() => parseQuote("Nombre: Ana\n* BOXY SKULL (YLAF-01) — Talla L x5000"), /cantidades/);
  assert.equal(parseQuote("Nombre: " + "A".repeat(500) + "\n* BOXY SKULL (YLAF-01) — Talla L x1").customer.length, 120);
  // Clear errors when it is not a quotation or the garment cannot be sold.
  assert.throws(() => parseQuote("hola"), /nombre/);
  assert.throws(() => parseQuote("Nombre: Ana\nsin prendas"), /prendas/);
  assert.throws(() => quoteToItems(seed, parseQuote("Nombre: Ana\n* NADA (ZZZ-99) — Talla M x1 — $1.00")), /No está en el inventario/);
  assert.throws(() => quoteToItems(seed, parseQuote("Nombre: Ana\n* BOXY SKULL (YLAF-01) — Talla L x999 — $1.00")), /solo quedan/);
});

test("no retirado devuelve stock y saldo; archivar, restaurar y borrar respetan el inventario", async () => {
  const { weekStats } = await import("../src/admin/desktop/week-stats.ts");
  const seed = createSeed(date);
  const stockM = (s: AdminState) => s.products.find((p) => p.id === "boxy-skull")!.stock.M;
  const start = stockM(seed);
  const order = (s: AdminState) => s.orders.find((o) => o.id === "test-order")!;
  let s = save(seed, { ...draft(), notes: "  Llamar antes  ", payment: "En caja" });
  assert.equal(stockM(s), start - 2);
  assert.equal(order(s).notes, "Llamar antes");
  const salesWith = weekStats(s, date).sales;

  // No retirado works as a cancellation: stock back, balance back.
  s = reduceAdmin(s, { type: "status", id: "test-order", status: "No retirado" });
  assert.equal(stockM(s), start);
  assert.equal(order(s).payment, "Pendiente");
  assert.equal(order(s).receivedAt, undefined);
  assert.equal(weekStats(s, date).sales, salesWith - order(s).subtotal);
  assert.throws(() => reduceAdmin(s, { type: "payment", id: "test-order", payment: "En caja", at: date }), /no retirado/);
  // Leaving it takes the garments again.
  s = reduceAdmin(s, { type: "status", id: "test-order", status: "Entregado" });
  assert.equal(stockM(s), start - 2);

  // Archive releases stock and hides it from the totals; restore reserves again.
  s = reduceAdmin(s, { type: "archive-order", id: "test-order" });
  assert.equal(stockM(s), start);
  assert.equal(weekStats(s, date).sales, salesWith - order(s).subtotal);
  assert.throws(() => reduceAdmin(s, { type: "status", id: "test-order", status: "Tomado" }), /Restaura/);
  s = reduceAdmin(s, { type: "restore-order", id: "test-order" });
  assert.equal(stockM(s), start - 2);
  assert.equal(order(s).archived, undefined);
  // Only archived orders can be deleted, and deleting never touches stock again.
  assert.throws(() => reduceAdmin(s, { type: "delete-archived-order", id: "test-order" }), /archivados/);
  s = reduceAdmin(reduceAdmin(s, { type: "archive-order", id: "test-order" }), { type: "delete-archived-order", id: "test-order" });
  assert.equal(stockM(s), start);
  assert.equal(s.orders.some((o) => o.id === "test-order"), false);

  // Restoring fails, without changes, when the garments were sold meanwhile.
  let t = reduceAdmin(save(seed), { type: "archive-order", id: "test-order" });
  t = reduceAdmin(t, { type: "stock", id: "boxy-skull", stock: { ...t.products.find((p) => p.id === "boxy-skull")!.stock, M: 1 }, revision: t.products.find((p) => p.id === "boxy-skull")!.revision });
  assert.throws(() => reduceAdmin(t, { type: "restore-order", id: "test-order" }), /no quedan unidades/);

  // A package photo taken while creating the order is saved with it (by id:
  // the image itself lives in the photo store).
  const withPhoto = save(seed, { ...draft(), packagePhotoId: "foto-abc123" });
  assert.equal(order(withPhoto).packagePhotoId, "foto-abc123");
  assert.equal(order(withPhoto).packagePhoto, undefined);
  assert.throws(() => save(seed, { ...draft(), packagePhotoId: "data:image/jpeg;base64,BBBB" }), /no es válida/);

  // Package photo: optional, validated, removable.
  let u = reduceAdmin(save(seed), { type: "package-photo", id: "test-order", photoId: "foto-abc123" });
  assert.equal(order(u).packagePhotoId, "foto-abc123");
  assert.throws(() => reduceAdmin(u, { type: "package-photo", id: "test-order", photoId: "../../secreto" }), /no es válida/);
  u = reduceAdmin(u, { type: "package-photo", id: "test-order", photoId: null });
  assert.equal("packagePhotoId" in order(u), false);
});

test("los gastos se agregan a instalaciones anteriores y se guardan en centavos", async () => {
  const { expenses: _expenses, ...oldSnapshot } = createSeed(date);
  let stored = JSON.stringify({ ...oldSnapshot, motion: false });
  const storage: Storage = {
    getItem: async () => stored,
    setItem: async (_, value) => {
      stored = value;
    },
  };
  const repo = new AdminRepository(storage);
  const legacy = await repo.load();
  assert.deepEqual(legacy.expenses, []);
  assert.equal("motion" in legacy, false);
  const expense: Expense = {
    id: "gasto-prueba",
    date,
    category: "Guías",
    description: " Recarga ",
    amount: parseMoney("4,50"),
    method: "Transferencia",
    notes: "Local",
    revision: 0,
  };
  const first = await repo.transact({ type: "save-expense", expense });
  assert.equal(first.expenses[0].amount, 450);
  assert.equal(first.expenses[0].description, "Recarga");
  assert.equal(first.expenses[0].revision, 1);
  assert.strictEqual(
    await repo.transact({ type: "save-expense", expense }),
    first,
  );
  await assert.rejects(
    repo.transact({ type: "save-expense", expense: { ...expense, amount: 0 } }),
    /mayor que cero/,
  );
  await assert.rejects(
    repo.transact({
      type: "save-expense",
      expense: { ...expense, amount: 500 },
    }),
    /cambió/,
  );
  const edited = await repo.transact({
    type: "save-expense",
    expense: { ...first.expenses[0], amount: 500 },
  });
  assert.equal(
    (await new AdminRepository(storage).load()).expenses[0].amount,
    500,
  );
  await assert.rejects(
    repo.transact({ type: "delete-expense", id: expense.id, revision: 1 }),
    /cambió/,
  );
  assert.deepEqual(
    (
      await repo.transact({
        type: "delete-expense",
        id: expense.id,
        revision: edited.expenses[0].revision,
      })
    ).expenses,
    [],
  );
});

test("cada toque avanza un estado y el cobro alterna sin tocar existencias", () => {
  const initial = save(createSeed(date));
  const id = initial.orders[0].id;
  let state = initial;
  for (const next of ["Empacado", "En camino", "Entregado"]) {
    state = reduceAdmin(state, { type: "advance-status", id });
    assert.equal(state.orders[0].status, next);
  }
  // Up to Entregado the stock is untouched; No retirado is checked apart.
  assert.strictEqual(state.products, initial.products);
  // One tap stops at Entregado: No retirado cancels the sale and is only
  // chosen on purpose.
  assert.strictEqual(reduceAdmin(state, { type: "advance-status", id }), state);
  assert.equal(nextStatus("Entregado"), undefined);
  assert.equal(nextStatus("En camino"), "Entregado");
  const notCollected = reduceAdmin(state, { type: "status", id, status: "No retirado" });
  assert.equal(notCollected.orders[0].status, "No retirado");
  assert.strictEqual(reduceAdmin(notCollected, { type: "advance-status", id }), notCollected);
  state = reduceAdmin(state, { type: "toggle-payment", id, at: date });
  assert.equal(state.orders[0].payment, "En caja");
  assert.equal(state.orders[0].receivedAt, date);
  state = reduceAdmin(state, { type: "toggle-payment", id, at: date });
  assert.equal(state.orders[0].payment, "Pendiente");
  assert.equal(state.orders[0].receivedAt, undefined);
  assert.strictEqual(state.products, initial.products);
});
test("datos nuevos con límites de longitud; integrantes validados", () => {
  const seed = createSeed(date);
  assert.throws(() => save(seed, { ...draft(), customer: "x".repeat(121) }), /120/);
  assert.throws(() => save(seed, { ...draft(), destination: "x".repeat(201) }), /200/);
  const expense: Expense = { id: "g", date, category: "Guías", description: "x".repeat(121), amount: 100, method: "Efectivo", notes: "", revision: 0 };
  assert.throws(() => reduceAdmin(seed, { type: "save-expense", expense }), /120/);
  assert.throws(() => reduceAdmin(seed, { type: "save-expense", expense: { ...expense, description: "", notes: "x".repeat(501) } }), /500/);
  const member = { id: "m", name: "Alex", role: "Vendedor" as const, sales: true, inventory: false, collections: false };
  assert.equal(reduceAdmin(seed, { type: "member", member }).members.length, 1);
  assert.throws(() => reduceAdmin(seed, { type: "member", member: { ...member, role: "Admin" as never } }), /rol/);
  // Older saved data with longer texts still loads untouched.
  const older = save(seed);
  older.orders[0] = { ...older.orders[0], customer: "x".repeat(300) };
  assert.equal(decodeStateReport(JSON.stringify(older)).repairs.length, 0);
});
test("datos del sistema real: se traducen y vuelven sin perder campos", async () => {
  const m = await import("../src/admin/remote-mapping.ts");
  // A fictional record with the live system's shape.
  const sale = {
    id: "8f0c1d2e-0000-4000-8000-000000000001",
    fecha: "2026-11-10", canal: "Instagram", cliente: "Cliente Ficticio", lugarHorario: "Metrocentro 3 pm",
    fechaExpress: "", fechaRetiro: "2026-11-12", destinoDriveId: "x1", destinoImagen: "https://drive.example/x1",
    items: [{ productId: 7, codigo: "boxy-01", nombre: "BOXY", talla: "m", cantidad: 2, precio: 26.1 }],
    envio: 3.5, subtotal: 52.2, total: 55.7, entrega: "Pedido Express", costoGuiaC807: 0, comisionC807: 0,
    estado: "Pendiente", etapaEnvio: "Empacado", dinero: "Pendiente", cobroSolicitadoAt: "", cobroCanceladoAt: "",
    notas: "  Portón negro ", createdAt: "2026-11-10T15:00:00.000Z", updatedAt: "2026-11-10T15:00:00.000Z",
    fotoPaquete: "https://ejemplo.supabase.co/storage/v1/object/public/haki-public/catalog/p.jpg",
  };
  const order = m.orderFromSale(sale, { number: "HK-0007" });
  assert.deepEqual(
    [order.subtotal, order.shipping, order.total, order.items[0].unitPrice, order.items[0].size, order.items[0].code],
    [5220, 350, 5570, 2610, "M", "BOXY-01"],
  );
  assert.deepEqual([order.status, order.carrier, order.payment, order.pickupDate, order.notes], ["Empacado", "Pedidos Express", "Pendiente", "2026-11-12", "Portón negro"]);
  assert.equal(order.photoRef, sale.fotoPaquete);
  // Unchanged round trip keeps every field the app does not use.
  const back = m.saleFromOrder(order, new Map([["BOXY-01", 7]]));
  // A garment no longer in the catalog keeps its stored id.
  assert.equal((m.saleFromOrder(order, new Map()).items as { productId: number }[])[0].productId, 7);
  for (const key of ["fechaExpress", "destinoDriveId", "destinoImagen", "cobroSolicitadoAt", "createdAt", "updatedAt", "fotoPaquete"])
    assert.equal(back[key], (sale as Record<string, unknown>)[key], key);
  assert.deepEqual([back.envio, back.subtotal, back.total, back.estado, back.etapaEnvio, back.entrega], [3.5, 52.2, 55.7, "Pendiente", "Empacado", "Pedido Express"]);
  // Status mapping both ways.
  for (const status of ["Tomado", "Empacado", "En camino", "Entregado", "No retirado"] as const) {
    const t = m.statusTo(status);
    assert.equal(m.statusFrom(t.estado, t.etapaEnvio), status);
  }
  assert.equal(m.statusFrom("Cancelado", "Enviado"), "No retirado");
  assert.equal(m.statusTo("No retirado", { estado: "Cancelado" }).estado, "Cancelado");
  assert.deepEqual(["Pedido Express", "C807 domicilio", "Delivery", "Moto"].map(m.carrierFrom), ["Pedidos Express", "C807", "Delivery", "Otro"]);
  // A paid C807 sale keeps the commission it was charged.
  const c807 = m.orderFromSale({ ...sale, entrega: "C807", dinero: "En caja", comisionC807: 1 }, { number: "HK-0008" });
  assert.equal(orderCommission(c807), 100);
  // HK numbers: stored ones respected, the rest by creation order after them.
  const { numbers, next } = m.numberOrders([
    { id: "b", createdAt: "2026-10-02" }, { id: "a", createdAt: "2026-10-01" }, { id: "c", numero: "HK-0040", createdAt: "2026-09-30" },
  ]);
  assert.deepEqual([numbers.get("a"), numbers.get("b"), numbers.get("c"), next], ["HK-0041", "HK-0042", "HK-0040", 43]);
  // Catalog and expenses.
  const product = m.productFromCatalog({ id: 7, codigo: "boxy-01", nombre: "BOXY", precio: 26, borrador: false, imagen: "https://x/1.jpg", colores: ["#000"], colecciones: ["Oversized"], extra: 1 }, { S: 1, M: 2 });
  assert.deepEqual([product.id, product.price, product.stock.M, product.stock.L, product.remoteId, product.images], ["BOXY-01", 2600, 2, 0, 7, ["https://x/1.jpg"]]);
  assert.equal(m.catalogFromProduct(product).extra, 1);
  const expense = m.expenseFromServer({ id: "e1", fecha: "2026-11-01", categoria: "Guías", descripcion: "Recarga", monto: 12.5, metodo: "", notas: "" });
  assert.deepEqual([expense.amount, expense.method], [1250, "Sin especificar"]);
  assert.deepEqual([m.expenseToServer(expense).monto, m.expenseToServer(expense).metodo], [12.5, ""]);
});
test("conectada al sistema real: cada acción se guarda en el servidor sin perder nada", async () => {
  const { RemoteRepository } = await import("../src/admin/remote-repository.ts");
  type J = Record<string, any>;
  const reserves = (s: J | null) => !!s && !["Cancelado", "No retirado"].includes(s.estado);
  // A small fake of the live server, with the same stock rules as the RPCs.
  const server = {
    sales: new Map<string, J>(),
    archived: new Map<string, string>(),
    inventory: { "BOXY-01": { S: 1, M: 3, L: 0, XL: 0 }, "PANT-02": { S: 0, M: 2, L: 2, XL: 0 } } as Record<string, J>,
    catalog: [
      { id: 7, codigo: "BOXY-01", nombre: "BOXY", precio: 26, borrador: false, imagen: "https://x/b.jpg", colores: [], colecciones: [] },
      { id: 9, codigo: "PANT-02", nombre: "PANTS", precio: 38, borrador: false, imagen: "", colores: [], colecciones: [], extraField: "keep" },
      { id: 11, codigo: "RARO-03", nombre: "Sin precio", precio: 0, borrador: true }, // the app cannot show it
    ] as J[],
    version: "v1",
    expenses: new Map<string, J>(),
    extras: { value: {}, updatedAt: "" } as J,
    clock: 0,
    move(old: J | null, next: J | null) {
      const delta = new Map<string, number>();
      for (const [sale, sign] of [[old, 1], [next, -1]] as const)
        if (reserves(sale)) for (const i of sale!.items) delta.set(`${i.codigo}:${i.talla}`, (delta.get(`${i.codigo}:${i.talla}`) ?? 0) + sign * i.cantidad);
      for (const [key, d] of delta) {
        const [code, size] = key.split(":");
        if (server.inventory[code][size] + d < 0) throw new Error(`Stock insuficiente para ${code} talla ${size}.`);
      }
      for (const [key, d] of delta) {
        const [code, size] = key.split(":");
        server.inventory[code][size] += d;
      }
    },
    stamp: () => `2026-11-14T00:00:${String(++server.clock).padStart(2, "0")}.000Z`,
    prepare(sale: J) {
      const subtotal = sale.items.reduce((n: number, i: J) => n + i.precio * i.cantidad, 0);
      const envio = sale.envio;
      let comisionC807 = 0;
      // Same rule as haki_prepare_sale: C807 keeps 4% of the total over $25
      // (else $1) while the sale is pending; a paid one keeps what it had.
      if (String(sale.entrega).includes("C807")) {
        const total = subtotal + envio;
        if (sale.dinero === "Pendiente") comisionC807 = total <= 0 ? 0 : total <= 25 ? 1 : Math.round(total * 4) / 100;
        else comisionC807 = sale.comisionC807 ?? 0;
      }
      return { ...sale, subtotal, envio, total: Math.round((subtotal + envio) * 100) / 100, comisionC807 };
    },
  };
  const inv = () => structuredClone(server.inventory);
  const api = {
    async snapshot() {
      return {
        sales: [...server.sales.values()].map((s) => ({ ...s, archivedAt: server.archived.get(s.id) ?? null })),
        expenses: [...server.expenses.values()],
        inventory: inv(),
        catalog: { config: { frase: "tienda" }, products: structuredClone(server.catalog), version: server.version },
        extras: structuredClone(server.extras),
      };
    },
    async createSale(sale: J) {
      const saved = { ...server.prepare(sale), id: sale.id ?? "x", createdAt: server.stamp() };
      saved.updatedAt = saved.createdAt;
      server.move(null, saved);
      server.sales.set(saved.id, saved);
      return { sale: saved, inventory: inv() };
    },
    async updateSale(sale: J, expected?: string) {
      const old = server.sales.get(sale.id)!;
      if (expected && expected !== old.updatedAt) throw new Error("La venta cambió en otro dispositivo.");
      const saved = { ...old, ...server.prepare({ ...old, ...sale }), updatedAt: server.stamp() };
      server.move(old, saved);
      server.sales.set(saved.id, saved);
      return { sale: saved, inventory: inv() };
    },
    async archiveSale(id: string) {
      server.move(server.sales.get(id)!, null);
      server.archived.set(id, server.stamp());
      return { archivedAt: server.archived.get(id)!, inventory: inv() };
    },
    async restoreSale(id: string) {
      server.move(null, server.sales.get(id)!);
      server.archived.delete(id);
      return { sale: server.sales.get(id)!, inventory: inv() };
    },
    async purgeSale(id: string, archivedAt: string) {
      if (server.archived.get(id) !== archivedAt) throw new Error("La venta cambió.");
      server.sales.delete(id);
      server.archived.delete(id);
    },
    async saveExpense(expense: J) {
      const saved = { ...expense, updatedAt: server.stamp() };
      server.expenses.set(saved.id, saved);
      return { expense: saved };
    },
    async deleteExpense(id: string) {
      server.expenses.delete(id);
    },
    async saveCatalog(products: J[], expected: string) {
      if (expected !== server.version) throw new Error("El catálogo cambió.");
      server.catalog = structuredClone(products);
      server.version = `v${server.clock++}`;
      return { products: structuredClone(products), version: server.version, inventory: inv() };
    },
    async setInventory(code: string, _id: number | undefined, stock: J, expected: J) {
      const current = server.inventory[code] ?? { S: 0, M: 0, L: 0, XL: 0 };
      if (["S", "M", "L", "XL"].some((s) => (current[s] ?? 0) !== (expected[s] ?? 0))) throw new Error("El inventario cambió.");
      server.inventory[code] = { ...stock };
      return { inventory: inv() };
    },
    async upload() {
      return { ref: "private:paquetes/1-a-paquete.jpg" };
    },
    async photoUrl(ref: string) {
      return `https://firmada/${ref}`;
    },
    async saveExtras(value: J, expected: string) {
      if (expected !== server.extras.updatedAt) throw new Error("Estos datos cambiaron.");
      server.extras = { value: structuredClone(value), updatedAt: server.stamp() };
      return { updatedAt: server.extras.updatedAt };
    },
  };
  // Ids in the format the live system requires (UUID).
  assert.match(newDraft().id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const repo = new RemoteRepository(api);
  let shown: AdminState | null = null;
  repo.subscribe((s) => (shown = s));
  let state = await repo.load();
  assert.deepEqual(state.products.map((p) => p.code), ["BOXY-01", "PANT-02"]); // the unreadable one is only hidden
  assert.equal(state.products[0].stock.M, 3);

  // New order with a private package photo: stock moves on the server.
  const ref = await repo.savePhoto("data:image/jpeg;base64,/9j/AA==");
  const draft = { ...newDraft(), id: "11111111-0000-4000-8000-000000000001", customer: "Cliente Ficticio", destination: "Metro", pickupDate: date, channel: "WhatsApp" as const, items: [{ productId: "BOXY-01", size: "M" as const, quantity: 2 }], carrier: "C807" as const, packagePhotoId: ref };
  state = await repo.transact({ type: "save-order", draft, date });
  const saved = server.sales.get(draft.id)!;
  // Shipping as typed ($1.00); C807 keeps 4% of the whole total ($53.00).
  assert.deepEqual([saved.subtotal, saved.envio, saved.total, saved.comisionC807, saved.numero, saved.fotoPaquete, saved.reglaC807], [52, 1, 53, 2.12, "HK-0001", ref, undefined]);
  assert.equal(server.inventory["BOXY-01"].M, 1);
  assert.equal(state.products[0].stock.M, 1);
  assert.equal(state.orders[0].number, "HK-0001");
  assert.equal(await repo.photoUrl(ref), `https://firmada/${ref}`);

  // Status, payment and a mistaken "No retirado" that is undone. The change
  // shows at once, before the server answers.
  const pending = repo.transact({ type: "advance-status", id: draft.id });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(shown!.orders.find((o) => o.id === draft.id)!.status, "Empacado");
  state = await pending;
  assert.equal(server.sales.get(draft.id)!.etapaEnvio, "Empacado");
  state = await repo.transact({ type: "toggle-payment", id: draft.id, at: date });
  assert.deepEqual([server.sales.get(draft.id)!.dinero, server.sales.get(draft.id)!.fechaCobro], ["En caja", date]);
  state = await repo.transact({ type: "status", id: draft.id, status: "No retirado" });
  assert.deepEqual([server.sales.get(draft.id)!.estado, server.sales.get(draft.id)!.dinero, server.inventory["BOXY-01"].M], ["No retirado", "Pendiente", 3]);
  const reloaded = await new RemoteRepository(api).load();
  assert.equal(reloaded.orders[0].heldReceivedAt, date);
  state = await repo.transact({ type: "status", id: draft.id, status: "Entregado" });
  assert.deepEqual([server.sales.get(draft.id)!.estado, server.sales.get(draft.id)!.dinero, server.inventory["BOXY-01"].M], ["Retirado", "En caja", 1]);

  // Editing the order: the server moves only the stock difference.
  const current = state.orders.find((o) => o.id === draft.id)!;
  state = await repo.transact({ type: "edit-order", id: draft.id, draft: { ...draftFromOrder(current), customer: "Cliente Editado", items: [{ productId: "BOXY-01", size: "M", quantity: 1 }] } });
  assert.deepEqual([server.sales.get(draft.id)!.cliente, server.sales.get(draft.id)!.items.length, server.inventory["BOXY-01"].M], ["Cliente Editado", 1, 2]);
  assert.equal(state.orders.find((o) => o.id === draft.id)!.number, "HK-0001");
  state = await repo.transact({ type: "edit-order", id: draft.id, draft: { ...draftFromOrder(state.orders.find((o) => o.id === draft.id)!), items: [{ productId: "BOXY-01", size: "M", quantity: 2 }] } });
  assert.equal(server.inventory["BOXY-01"].M, 1);

  // Archive, restore, archive again and delete for good.
  state = await repo.transact({ type: "archive-order", id: draft.id });
  assert.equal(server.inventory["BOXY-01"].M, 3);
  state = await repo.transact({ type: "restore-order", id: draft.id });
  assert.equal(server.inventory["BOXY-01"].M, 1);
  state = await repo.transact({ type: "archive-order", id: draft.id });
  state = await repo.transact({ type: "delete-archived-order", id: draft.id });
  assert.equal(server.sales.has(draft.id), false);
  assert.equal(server.inventory["BOXY-01"].M, 3);

  // Stock, product edit (keeps the hidden product and unknown fields), new product.
  state = await repo.transact({ type: "stock", id: "PANT-02", stock: { S: 1, M: 2, L: 2, XL: 0 }, revision: state.products[1].revision });
  assert.equal(server.inventory["PANT-02"].S, 1);
  const pants = state.products.find((p) => p.id === "PANT-02")!;
  state = await repo.transact({ type: "product", product: { ...pants, price: 4000 }, revision: pants.revision });
  assert.deepEqual(server.catalog.map((p) => p.codigo), ["BOXY-01", "PANT-02", "RARO-03"]);
  assert.deepEqual([server.catalog[1].precio, server.catalog[1].extraField], [40, "keep"]);
  state = await repo.transact({ type: "product", product: { ...blankProduct("NUEVA-04"), name: "NUEVA", code: "NUEVA-04", stock: { S: 2, M: 0, L: 0, XL: 0 } }, revision: 0 });
  assert.deepEqual([server.catalog[0].codigo, server.catalog[0].id, server.inventory["NUEVA-04"].S, server.catalog.length], ["NUEVA-04", 12, 2, 4]);

  // Expenses and shared extras.
  const expense: Expense = { id: "g1", date, category: "Guías", description: "Recarga", amount: 1250, method: "Efectivo", notes: "", revision: 0 };
  state = await repo.transact({ type: "save-expense", expense });
  assert.equal(server.expenses.get("g1")!.monto, 12.5);
  state = await repo.transact({ type: "save-expense", expense: { ...state.expenses[0], amount: 1500 } });
  assert.equal(server.expenses.get("g1")!.monto, 15);
  state = await repo.transact({ type: "delete-expense", id: "g1", revision: state.expenses[0].revision });
  assert.equal(server.expenses.size, 0);
  state = await repo.transact({ type: "save-blacklist", entry: { id: "bl", name: "Persona Ficticia", phone: "", destination: "Santa Ana", reason: "Otro", notes: "", addedDate: date, revision: 0 } });
  state = await repo.transact({ type: "theme", theme: "Oscuro" });
  assert.deepEqual([server.extras.value.blacklist.length, server.extras.value.theme], [1, "Oscuro"]);

  // Another device saved first: refused, and the newer data is shown.
  state = await repo.transact({ type: "save-order", draft: { ...draft, id: "11111111-0000-4000-8000-000000000002", carrier: "Pedidos Express", packagePhotoId: undefined }, date });
  const other = server.sales.get("11111111-0000-4000-8000-000000000002")!;
  server.sales.set(other.id, { ...other, cliente: "Cambiado en la PC", updatedAt: "2026-11-14T09:00:00.000Z" });
  await assert.rejects(repo.transact({ type: "advance-status", id: other.id }), /cambió/);
  state = await repo.load();
  assert.equal(state.orders.find((o) => o.id === other.id)!.customer, "Cambiado en la PC");
  await assert.rejects(repo.transact({ type: "restore-backup", state }), /no está disponible/);
});
test("ajustes de la tienda: solo se envía lo cambiado y nada más se pisa", async () => {
  const { RemoteRepository } = await import("../src/admin/remote-repository.ts");
  let saved: Record<string, unknown> = { frase: "HAKI", anuncio: "Envíos desde $1", gymrat: { titulo: "TEST" } };
  let version = "v1";
  const sent: Record<string, unknown>[] = [];
  const api = {
    async snapshot() {
      return { sales: [], expenses: [], inventory: {}, catalog: { config: structuredClone(saved), products: [], version }, extras: { value: {}, updatedAt: "" } };
    },
    async saveStoreConfig(changes: Record<string, unknown>, expected: string) {
      if (expected !== version) throw new Error("El catálogo cambió desde que lo abriste.");
      sent.push(changes);
      saved = { ...saved, ...changes };
      version = `v${sent.length + 1}`;
      return { config: structuredClone(saved), version };
    },
  };
  const repo = new RemoteRepository(api as never);
  await repo.load();
  assert.deepEqual(repo.storeConfig.anuncio, "Envíos desde $1");
  const after = await repo.saveStoreConfig({ anuncio: "Envío gratis desde $69.99" });
  assert.deepEqual(sent, [{ anuncio: "Envío gratis desde $69.99" }]);
  assert.deepEqual([after.frase, after.anuncio, (after.gymrat as { titulo: string }).titulo], ["HAKI", "Envío gratis desde $69.99", "TEST"]);
  // Someone saved from the old panel meanwhile: refused, and the newer settings are loaded.
  version = "v9";
  saved = { ...saved, frase: "HAKI SV" };
  await assert.rejects(repo.saveStoreConfig({ anuncio: "otro" }), /cambió/);
  assert.equal(repo.storeConfig.frase, "HAKI SV");
  await repo.saveStoreConfig({ anuncio: "otro" });
  assert.equal(saved.anuncio, "otro");
});
test("una instalación nueva arranca vacía y lo guarda", async () => {
  const empty = createEmptySeed();
  assert.deepEqual([empty.products.length, empty.orders.length, empty.expenses.length, empty.profile.name], [0, 0, 0, ""]);
  const storage = new MemoryStorage();
  const loaded = await new AdminRepository(storage).load(); // default seed
  assert.deepEqual(loaded, empty);
  assert.deepEqual(decodeStateReport(storage.value!).repairs, []);
  assert.equal(nextOrderNumber(loaded), 1);
});
test("A cobrar sigue la fecha de retiro, como la pantalla Cobros", async () => {
  const { weekStats } = await import("../src/admin/desktop/week-stats.ts");
  const { periodStats } = await import("../src/admin/desktop/period-stats.ts");
  const week = weekDates(date);
  // Taken last week, picked up (and to be paid) this week.
  const nextWeekDay = shiftDate(week[0], -3);
  let s = reduceAdmin(createSeed(date), { type: "save-order", draft: { ...draft("late"), pickupDate: week[2] }, date: nextWeekDay });
  // Taken this week, picked up next week.
  s = reduceAdmin(s, { type: "save-order", draft: { ...draft("early"), pickupDate: shiftDate(week[6], 2) }, date: week[1] });
  // Cobros only lists orders already picked up (Entregado).
  s = reduceAdmin(s, { type: "status", id: "late", status: "Entregado" });
  const late = s.orders.find((o) => o.id === "late")!;
  const early = s.orders.find((o) => o.id === "early")!;
  const base = weekStats(createSeed(date), date).toCollect;
  assert.equal(weekStats(s, date).toCollect, base + late.total);
  assert.equal(periodStats(s, week[0], week[6]).pending, base + late.total);
  // Sales also follow the pickup date (16/11): the order moved to next week
  // counts there, the one picked up this week counts here.
  assert.equal(weekStats(s, date).sales, weekStats(createSeed(date), date).sales + late.subtotal);
  assert.equal(weekStats(s, shiftDate(week[6], 2)).sales >= early.subtotal, true);
  assert.equal(periodStats(s, week[0], week[6]).net, weekStats(s, date).sales);
});
test("editar la fecha de retiro pasa el pedido a esa semana; resumen de cobros", async () => {
  const { weekStats, collectionStats } = await import("../src/admin/desktop/week-stats.ts");
  const week = weekDates(date);
  const nextMonday = shiftDate(week[6], 1);
  let s = save(createSeed(date), { ...draft("mover"), pickupDate: week[3], carrier: "C807" });
  s = reduceAdmin(s, { type: "status", id: "mover", status: "Entregado" });
  const order = s.orders.find((o) => o.id === "mover")!;
  const before = weekStats(s, date);
  s = reduceAdmin(s, { type: "edit-order", id: "mover", draft: { ...draftFromOrder(order), pickupDate: nextMonday } });
  assert.equal(weekStats(s, date).orders, before.orders - 1);
  assert.equal(weekStats(s, nextMonday).orders >= 1, true);
  // Cobros summary of this week: packages and money still to collect.
  const c = collectionStats(s, week);
  const pending = s.orders.filter((o) => !o.archived && o.status === "Entregado" && week.includes(o.pickupDate) && o.payment === "Pendiente");
  assert.deepEqual([c.pendingPackages, c.toCollect], [pending.length, pending.reduce((n, o) => n + o.total, 0)]);
  assert.equal(c.byCarrier.reduce((n, x) => n + x.toCollect, 0), c.toCollect);
  assert.equal(c.packages, c.pendingPackages + c.paidPackages);
  const moved = collectionStats(s, [nextMonday]);
  assert.equal(moved.byCarrier.find((x) => x.carrier === "C807")!.packages >= 1, true);
});
test("la fecha del cobro es un día local y se muestra el día correcto", () => {
  const s = save(createSeed(date));
  const paid = reduceAdmin(s, { type: "toggle-payment", id: "test-order", at: "2026-11-13" });
  assert.equal(paid.orders[0].receivedAt, "2026-11-13");
  assert.throws(() => reduceAdmin(s, { type: "toggle-payment", id: "test-order", at: "2026-11-14T03:00:00.000Z" }), /fecha del cobro/);
  // A bare day is shown as that day, never the day before (UTC midnight).
  assert.equal(dayOf("2026-11-13"), "2026-11-13");
  // Older data with a full timestamp shows the local day it fell on.
  assert.equal(dayOf("2026-11-13T15:00:00"), "2026-11-13");
});
test("un No retirado por error se deshace con su cobro tal como estaba", () => {
  const paid = save(createSeed(date), { ...draft(), payment: "En caja" });
  const id = "test-order";
  const order = (s: AdminState) => s.orders.find((o) => o.id === id)!;
  assert.equal(order(paid).receivedAt, date);
  const cancelled = reduceAdmin(paid, { type: "status", id, status: "No retirado" });
  assert.equal(order(cancelled).payment, "Pendiente");
  assert.equal(order(cancelled).receivedAt, undefined);
  assert.equal(order(cancelled).heldReceivedAt, date);
  const back = reduceAdmin(cancelled, { type: "status", id, status: "Entregado" });
  assert.equal(order(back).payment, "En caja");
  assert.equal(order(back).receivedAt, date);
  assert.equal(order(back).heldReceivedAt, undefined);
  // An unpaid order comes back unpaid.
  const unpaid = reduceAdmin(reduceAdmin(save(createSeed(date)), { type: "status", id, status: "No retirado" }), { type: "status", id, status: "Tomado" });
  assert.equal(order(unpaid).payment, "Pendiente");
  // If the garments are gone, reopening fails and nothing changes.
  const sold = reduceAdmin(cancelled, { type: "stock", id: "boxy-skull", stock: { ...cancelled.products.find((p) => p.id === "boxy-skull")!.stock, M: 0 }, revision: cancelled.products.find((p) => p.id === "boxy-skull")!.revision });
  assert.throws(() => reduceAdmin(sold, { type: "status", id, status: "Entregado" }), /no quedan unidades/);
  assert.equal(order(sold).heldReceivedAt, date);
});
test("los números de pedido nunca se repiten, aunque se eliminen pedidos", () => {
  let s = createSeed(date); // HK-0001 … HK-0011
  const last = s.orders.find((o) => o.number === "HK-0011")!.id;
  s = reduceAdmin(s, { type: "archive-order", id: last });
  s = reduceAdmin(s, { type: "delete-archived-order", id: last });
  s = save(s, draft("a"));
  assert.equal(s.orders[0].number, "HK-0012"); // not HK-0011 again
  const middle = s.orders.find((o) => o.number === "HK-0004")!.id;
  s = reduceAdmin(reduceAdmin(s, { type: "archive-order", id: middle }), { type: "delete-archived-order", id: middle });
  s = save(s, draft("b"));
  assert.equal(s.orders[0].number, "HK-0013");
  const numbers = s.orders.map((o) => o.number);
  assert.equal(new Set(numbers).size, numbers.length);
  // The counter survives storage; a damaged one is recomputed from the orders.
  assert.equal(nextOrderNumber(decodeState(JSON.stringify(s))), 14);
  assert.equal(nextOrderNumber(decodeState(JSON.stringify({ ...s, nextOrderNumber: -3 }))), 14);
  // Data saved before the counter existed: above the highest number left.
  const { nextOrderNumber: _counter, ...older } = createSeed(date);
  assert.equal(nextOrderNumber(older), 12);
});
test("No retirado persiste, devuelve las prendas al stock y el cobro a Pendiente", async () => {
  let stored = JSON.stringify(save(createSeed(date), { ...draft(), payment: "En caja" }));
  const storage: Storage = {
    getItem: async () => stored,
    setItem: async (_, value) => {
      stored = value;
    },
  };
  const repository = new AdminRepository(storage);
  const before = await repository.load();
  const order = before.orders[0];
  await repository.transact({
    type: "status",
    id: order.id,
    status: "No retirado",
  });
  const after = await new AdminRepository(storage).load();
  const { receivedAt: _paidAt, ...unpaid } = order;
  // Amounts stay as recorded; the balance goes back and so do the garments.
  // The payment is remembered (heldReceivedAt) in case it was a mistake.
  assert.deepEqual(after.orders[0], { ...unpaid, status: "No retirado", payment: "Pendiente", heldReceivedAt: date });
  const m = (s: AdminState) => s.products.find((p) => p.id === "boxy-skull")!.stock.M;
  assert.equal(m(after), m(before) + 2);
});
test("guardar vincula pedido, existencias y cobro pendiente sin modificar el estado anterior", () => {
  const state = createSeed(date);
  const next = save(state);
  const o = next.orders[0];
  assert.equal(o.total, 5325);
  assert.equal(o.payment, "Pendiente");
  assert.equal(o.createdDate, date);
  assert.equal(next.products.find((p) => p.id === "boxy-skull")!.stock.M, 4);
  assert.equal(state.products.find((p) => p.id === "boxy-skull")!.stock.M, 6);
  assert.equal(next.orders.length, state.orders.length + 1);
});
test("los importes se calculan en centavos y validan decimales", () => {
  assert.equal(parseMoney("0.29"), 29);
  assert.equal(parseMoney("1,25"), 125);
  for (const value of ["-1", "1.005", "NaN", "Infinity", "", "1e2"])
    assert.throws(() => parseMoney(value));
  assert.equal(priceDraft(createSeed(date), draft()).total, 5325);
});
test("guardar la misma operación dos veces es idempotente", () => {
  const first = save(createSeed(date));
  const second = save(first);
  assert.strictEqual(first, second);
  assert.equal(second.orders.filter((o) => o.id === "test-order").length, 1);
});
test("las líneas repetidas se agregan antes de comprobar el stock", () => {
  const state = createSeed(date);
  const d = draft();
  d.items = [
    { productId: "boxy-skull", size: "M", quantity: 4 },
    { productId: "boxy-skull", size: "M", quantity: 3 },
  ];
  assert.throws(() => save(state, d), /solo quedan/);
  d.items[1].quantity = 2;
  const next = save(state, d);
  assert.equal(next.orders[0].items.length, 1);
  assert.equal(next.products.find((p) => p.id === "boxy-skull")!.stock.M, 0);
});
test("rechaza stock insuficiente, talla inválida y cantidad no entera de forma atómica", () => {
  const state = createSeed(date);
  const before = JSON.stringify(state);
  for (const quantity of [0, -1, 1.2, 7, NaN]) {
    const d = draft();
    d.items[0].quantity = quantity;
    assert.throws(() => save(state, d));
    assert.equal(JSON.stringify(state), before);
  }
  const d = draft();
  d.items[0].size = "XXL" as "M";
  assert.throws(() => save(state, d));
});
test("pedido incompleto y producto inexistente no cambian existencias", () => {
  const state = createSeed(date);
  for (const override of [
    { customer: "" },
    { destination: "  " },
    { pickupDate: "2026-02-30" },
    { items: [] },
  ])
    assert.throws(() => save(state, { ...draft(), ...override }));
  const d = draft();
  d.items[0].productId = "missing";
  assert.throws(() => save(state, d), /no está disponible/);
});
test("confirmar o revertir cobro no descuenta inventario otra vez", () => {
  const state = save(createSeed(date));
  const next = reduceAdmin(state, {
    type: "payment",
    id: "test-order",
    payment: "En caja",
    at: date,
  });
  assert.equal(next.orders[0].payment, "En caja");
  assert.deepEqual(state.products, next.products);
  assert.strictEqual(
    reduceAdmin(next, {
      type: "payment",
      id: "test-order",
      payment: "En caja",
      at: date,
    }),
    next,
  );
  const undone = reduceAdmin(next, {
    type: "payment",
    id: "test-order",
    payment: "Pendiente",
    at: date,
  });
  assert.equal(undone.orders[0].receivedAt, undefined);
  assert.equal(undone.orders.filter((o) => o.id === "test-order").length, 1);
});
test("un pedido pagado se guarda en caja desde el principio", () => {
  const next = save(createSeed(date), { ...draft(), payment: "En caja" });
  assert.equal(next.orders[0].receivedAt, date);
});
test("inventario evita negativos y conflictos de revisión", () => {
  const state = createSeed(date);
  const p = state.products[0];
  assert.throws(() =>
    reduceAdmin(state, {
      type: "stock",
      id: p.id,
      revision: p.revision,
      stock: { ...p.stock, M: -1 },
    }),
  );
  const updated = reduceAdmin(state, {
    type: "stock",
    id: p.id,
    revision: p.revision,
    stock: { ...p.stock, M: 12 },
  });
  assert.equal(updated.products[0].stock.M, 12);
  assert.throws(
    () =>
      reduceAdmin(updated, {
        type: "stock",
        id: p.id,
        revision: p.revision,
        stock: p.stock,
      }),
    /cambiaron/,
  );
});
test("un pedido invalida la revisión antigua del inventario", () => {
  const state = createSeed(date);
  const p = state.products.find((p) => p.id === "boxy-skull")!;
  const next = save(state);
  assert.throws(
    () =>
      reduceAdmin(next, {
        type: "stock",
        id: p.id,
        revision: p.revision,
        stock: p.stock,
      }),
    /cambiaron/,
  );
});
test("editar precios preserva los totales históricos", () => {
  const state = save(createSeed(date));
  const p = state.products.find((p) => p.id === "boxy-skull")!;
  const next = reduceAdmin(state, {
    type: "product",
    product: { ...p, price: 9900 },
    revision: p.revision,
  });
  assert.equal(next.orders[0].total, 5325);
  assert.equal(priceDraft(next, draft("another")).total, 19925);
});
test("fechas reales, cambio de semana y años bisiestos", () => {
  assert.ok(validDate("2028-02-29"));
  assert.ok(!validDate("2026-02-29"));
  assert.deepEqual(weekDates(date), [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-07",
    "2026-11-08",
  ]);
  assert.equal(localDate(new Date(2026, 10, 8, 23, 59)), date);
});
class MemoryPhotos implements PhotoStore {
  map = new Map<string, string>();
  fail = false;
  async put(id: string, photo: string) {
    if (this.fail) throw new Error("sin espacio para fotos");
    this.map.set(id, photo);
  }
  async read(id: string) {
    return this.map.get(id) ?? null;
  }
  async remove(id: string) {
    this.map.delete(id);
  }
  async ids() {
    return [...this.map.keys()];
  }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
class MemoryStorage implements Storage {
  value: string | null = null;
  recovery: string | null = null;
  writes = 0;
  fail = false;
  async getItem(key: string) {
    if (key === RECOVERY_KEY) return this.recovery;
    assert.equal(key, STORAGE_KEY);
    return this.value;
  }
  async setItem(key: string, value: string) {
    if (key === RECOVERY_KEY) {
      this.recovery = value;
      return;
    }
    assert.equal(key, STORAGE_KEY);
    if (this.fail) throw new Error("disco lleno");
    this.value = value;
    this.writes++;
  }
}
test("un dato dañado nunca bloquea la app: se aparta y el original se guarda", async () => {
  const good = save(createSeed(date));
  const damaged = structuredClone(good) as any;
  damaged.orders[1].items[0] = null; // unreadable order
  damaged.orders[2].customer = 5; // unreadable order
  damaged.orders[3].pickupDate = "ayer"; // fixable detail
  damaged.products[0].code = undefined; // unreadable garment
  damaged.products[1].colors = "negro"; // fixable detail
  damaged.expenses = [{ id: "e", date: "2026-02-30" }];
  damaged.blacklist = [{ id: "b", name: 5, destination: "Santa Ana" }];
  damaged.members = [{ id: "m", name: "Alex", role: "Admin" }];
  damaged.profile = { name: 7 };
  damaged.theme = "Azul";
  const raw = JSON.stringify(damaged);

  const { state, repairs } = decodeStateReport(raw);
  assert.equal(state.orders.length, good.orders.length - 2);
  assert.equal(state.products.length, good.products.length - 1);
  assert.equal(state.orders.find((o) => o.id === good.orders[3].id)!.pickupDate, good.orders[3].createdDate);
  assert.deepEqual(state.products[0].colors, ["#171817"]);
  assert.deepEqual([state.expenses.length, state.blacklist!.length, state.members.length], [0, 0, 0]);
  assert.deepEqual([state.profile.name, state.profile.email, state.theme], ["", "", "Claro"]);
  assert.ok(repairs.includes("2 pedidos dañados se apartaron."));
  assert.ok(repairs.some((r) => r.startsWith("Se corrigieron detalles dañados en:")));
  // Every screen helper still works on the result.
  assert.doesNotThrow(() => blacklistMatches(state, "Ana", "Santa Ana"));
  assert.equal(decodeStateReport(JSON.stringify(good)).repairs.length, 0);

  // The app opens; the original text is kept apart before anything is written
  // over it, and an earlier copy is never replaced.
  const storage = new MemoryStorage();
  storage.value = raw;
  const repo = new AdminRepository(storage);
  const loaded = await repo.load();
  assert.equal(loaded.orders.length, good.orders.length - 2);
  assert.equal(storage.recovery, raw);
  assert.ok(repo.repairs.length > 0);
  await repo.transact({ type: "theme", theme: "Oscuro" });
  assert.equal(storage.recovery, raw);
  assert.equal(await repo.recoveryCopy(), raw);
  storage.value = JSON.stringify({ ...damaged, theme: "Rojo" });
  await new AdminRepository(storage).load();
  assert.equal(storage.recovery, raw);

  // Empty or unreadable text is refused and left as it is: never replaced by
  // the example data. It can still be exported exactly as found.
  for (const bad of ["", "{roto"]) {
    const s = new MemoryStorage();
    s.value = bad;
    const r = new AdminRepository(s, () => createSeed(date));
    await assert.rejects(r.load(), /dañados y no se pueden leer/);
    assert.equal(s.value, bad);
    assert.equal(s.writes, 0);
    assert.equal(await r.storedText(), bad);
  }
});
test("persistencia sobrevive a una nueva instancia y mantiene todos los apartados", async () => {
  const storage = new MemoryStorage();
  const repo = new AdminRepository(storage, () => createSeed(date));
  await repo.transact({ type: "save-order", draft: draft(), date });
  await repo.transact({ type: "theme", theme: "Oscuro" });
  await repo.transact({
    type: "member",
    member: {
      id: "demo-team",
      name: "Alex ficticio",
      role: "Operaciones",
      sales: false,
      inventory: true,
      collections: true,
    },
  });
  const reloaded = await new AdminRepository(storage).load();
  assert.equal(reloaded.orders[0].id, "test-order");
  assert.equal(reloaded.theme, "Oscuro");
  assert.equal(reloaded.members[0].name, "Alex ficticio");
});
test("dos guardados simultáneos del mismo borrador solo escriben un pedido", async () => {
  const storage = new MemoryStorage();
  const repo = new AdminRepository(storage, () => createSeed(date));
  const a = { type: "save-order" as const, draft: draft(), date };
  await Promise.all([repo.transact(a), repo.transact(a)]);
  const state = await repo.load();
  assert.equal(state.orders.filter((o) => o.id === "test-order").length, 1);
  assert.equal(storage.writes, 2);
});
test("dos pedidos compitiendo por la última unidad: solo uno se guarda", async () => {
  const storage = new MemoryStorage();
  const initial = createSeed(date);
  initial.products.find((p) => p.id === "boxy-skull")!.stock.M = 1;
  const repo = new AdminRepository(storage, () => initial);
  const a = draft("a"),
    b = draft("b");
  a.items[0].quantity = 1;
  b.items[0].quantity = 1;
  const result = await Promise.allSettled([
    repo.transact({ type: "save-order", draft: a, date }),
    repo.transact({ type: "save-order", draft: b, date }),
  ]);
  assert.equal(result.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await repo.load()).products.find((p) => p.id === "boxy-skull")!.stock.M,
    0,
  );
});
test("dos pestañas sobre el mismo almacenamiento: ninguna pisa los cambios de la otra", async () => {
  const storage = new MemoryStorage();
  const tabA = new AdminRepository(storage, () => createSeed(date));
  const tabB = new AdminRepository(storage, () => createSeed(date));
  await tabA.load();
  await tabB.load();
  let shownInA: AdminState | null = null;
  tabA.subscribe((state) => (shownInA = state));

  // B saves an order; A, still showing the old data, changes the theme.
  await tabB.transact({ type: "save-order", draft: draft(), date });
  const writes = storage.writes;
  await assert.rejects(tabA.transact({ type: "theme", theme: "Oscuro" }), (e: Error) => e.message === CONFLICT_MESSAGE);
  assert.equal(storage.writes, writes); // nothing overwritten
  assert.equal(JSON.parse(storage.value!).orders[0].id, "test-order");
  // A now shows B's order and can repeat its change on top of it.
  assert.equal(shownInA!.orders[0].id, "test-order");
  await tabA.transact({ type: "theme", theme: "Oscuro" });
  const saved = JSON.parse(storage.value!) as AdminState;
  assert.equal(saved.theme, "Oscuro");
  assert.equal(saved.orders[0].id, "test-order");

  // refresh() adopts the other tab's data without writing anything.
  const before = storage.writes;
  assert.equal((await tabB.refresh()).theme, "Oscuro");
  assert.equal(storage.writes, before);

  // Racing writes under a shared lock: one wins, the other is refused, and
  // both stored changes survive once retried.
  let chain: Promise<unknown> = Promise.resolve();
  const lock = <T,>(work: () => Promise<T>) => {
    const run = chain.then(work);
    chain = run.catch(() => undefined);
    return run;
  };
  const shared = new MemoryStorage();
  const x = new AdminRepository(shared, () => createSeed(date), null, lock);
  const y = new AdminRepository(shared, () => createSeed(date), null, lock);
  await Promise.all([x.load(), y.load()]);
  const results = await Promise.allSettled([
    x.transact({ type: "save-order", draft: draft("x"), date }),
    y.transact({ type: "save-order", draft: draft("y"), date }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  const loser = results[0].status === "rejected" ? x : y;
  await loser.transact({ type: "save-order", draft: draft(loser === x ? "x" : "y"), date });
  const ids = (JSON.parse(shared.value!) as AdminState).orders.map((o) => o.id);
  assert.ok(ids.includes("x") && ids.includes("y"));
});
test("un fallo de almacenamiento no publica cambios y permite reintentar", async () => {
  const storage = new MemoryStorage();
  const repo = new AdminRepository(storage, () => createSeed(date));
  const previous = await repo.load();
  storage.fail = true;
  await assert.rejects(
    repo.transact({ type: "save-order", draft: draft(), date }),
    /disco lleno/,
  );
  assert.strictEqual(await repo.load(), previous);
  storage.fail = false;
  const next = await repo.transact({
    type: "save-order",
    draft: draft(),
    date,
  });
  assert.equal(next.orders[0].id, "test-order");
});
test("datos corruptos o de otro ámbito no se reemplazan por fixtures", async () => {
  const storage = new MemoryStorage();
  storage.value = '{"scope":"production"}';
  await assert.rejects(new AdminRepository(storage).load());
  assert.equal(storage.writes, 0);
  assert.throws(() => decodeState("{bad json}"));
});
test("respaldo: exportar y restaurar devuelve los mismos datos, fotos incluidas", async () => {
  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  const photos = new MemoryPhotos();
  const source = new AdminRepository(new MemoryStorage(), () => createSeed(date), photos);
  const photoId = await source.savePhoto(photo);
  await source.transact({ type: "save-order", draft: { ...draft(), packagePhotoId: photoId, notes: "Nota ficticia" }, date });
  const original = await source.transact({
    type: "save-blacklist",
    entry: { id: "bl-1", name: "Persona Ficticia", phone: "0000-0000", destination: "Santa Ana", reason: "Otro", notes: "", addedDate: date, revision: 0 },
  });
  // The file is complete on its own: the image is written inside the order.
  const file = await source.exportBackup("2026-11-13T18:00:00.000Z");
  const backup = decodeBackup(file);
  assert.equal(backup.exportedAt, "2026-11-13T18:00:00.000Z");
  assert.equal(backup.state.orders[0].packagePhoto, photo);
  assert.equal(backup.state.orders[0].packagePhotoId, undefined);
  assert.deepEqual(backupCounts(backup.state), {
    orders: original.orders.length,
    products: original.products.length,
    expenses: 0,
    blacklist: 1,
  });
  // A file without photos round-trips exactly.
  assert.deepEqual(decodeBackup(encodeBackup(createSeed(date), "2026-11-13T18:00:00.000Z")).state, createSeed(date));

  // Restoring on another device: photos go to its store, the state replaces
  // everything, persists and survives a new instance.
  const storage = new MemoryStorage();
  const otherPhotos = new MemoryPhotos();
  const repo = new AdminRepository(storage, () => createSeed("2026-01-05"), otherPhotos);
  await repo.transact({ type: "theme", theme: "Oscuro" });
  await repo.restoreBackup(backup.state);
  const reloaded = await new AdminRepository(storage, undefined, otherPhotos).load();
  const restoredId = reloaded.orders[0].packagePhotoId!;
  assert.equal(await otherPhotos.read(restoredId), photo);
  assert.equal(reloaded.orders[0].packagePhoto, undefined);
  assert.equal(storage.value!.includes("base64"), false);
  const { packagePhotoId: _a, ...restoredOrder } = reloaded.orders[0];
  const { packagePhotoId: _b, ...originalOrder } = original.orders[0];
  assert.deepEqual(restoredOrder, originalOrder);
  assert.deepEqual(reloaded.blacklist, original.blacklist);
  assert.equal(reloaded.theme, original.theme);
});
test("fotos de paquetes fuera del estado: se migran al cargar y se borran cuando nadie las usa", async () => {
  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  // Data saved by an earlier version: the image inside the order.
  const legacy = save(createSeed(date));
  legacy.orders[0] = { ...legacy.orders[0], packagePhoto: photo };
  const storage = new MemoryStorage();
  storage.value = JSON.stringify(legacy);

  // If the photo store fails, nothing is lost: the old state stays and works.
  const failing = new MemoryPhotos();
  failing.fail = true;
  const kept = await new AdminRepository(storage, undefined, failing).load();
  assert.equal(kept.orders[0].packagePhoto, photo);
  assert.equal(JSON.parse(storage.value!).orders[0].packagePhoto, photo);

  // Next time it moves: image to the store, only its id in the state.
  const photos = new MemoryPhotos();
  // An old unused photo (e.g. a draft never saved) is swept; a recent one is
  // spared, since another tab may be about to use it.
  const old = `foto-${(Date.now() - 2 * 24 * 60 * 60 * 1000).toString(36)}-viejo`;
  const recent = `foto-${Date.now().toString(36)}-reciente`;
  photos.map.set(old, photo);
  photos.map.set(recent, photo);
  const repo = new AdminRepository(storage, undefined, photos);
  const migrated = await repo.load();
  const id = migrated.orders[0].packagePhotoId!;
  assert.equal(migrated.orders[0].packagePhoto, undefined);
  assert.equal(await photos.read(id), photo);
  assert.equal(JSON.parse(storage.value!).orders[0].packagePhotoId, id);
  assert.equal(storage.value!.includes("base64"), false);
  await settle();
  assert.deepEqual((await photos.ids()).sort(), [id, recent].sort()); // the old orphan is gone

  // Removing the photo from the order deletes the image too.
  await repo.transact({ type: "package-photo", id: "test-order", photoId: null });
  await settle();
  assert.deepEqual(await photos.ids(), [recent]);

  // A broken reference or image in saved data never blocks loading.
  const damaged = save(createSeed(date));
  damaged.orders[0] = { ...damaged.orders[0], packagePhotoId: "../x", packagePhoto: "https://ejemplo.invalid/p.gif" };
  const decoded = decodeState(JSON.stringify(damaged));
  assert.equal(decoded.orders[0].packagePhotoId, undefined);
  assert.equal(decoded.orders[0].packagePhoto, undefined);
});
test("respaldo: archivos ajenos, dañados o editados se rechazan sin tocar los datos", async () => {
  const valid = JSON.parse(encodeBackup(createSeed(date), "2026-11-13T18:00:00.000Z"));
  const broken = (change: (b: any) => void) => {
    const copy = structuredClone(valid);
    change(copy);
    return JSON.stringify(copy);
  };
  const rejected = [
    "",
    "{bad json}",
    "null",
    JSON.stringify(createSeed(date)), // a raw state, not a backup file
    broken((b) => (b.format = "otro")),
    broken((b) => (b.version = 2)),
    broken((b) => (b.exportedAt = "ayer")),
    broken((b) => (b.state.orders[0].items[0] = null)),
    broken((b) => (b.state.orders[0].customer = 5)),
    broken((b) => (b.state.orders[0].total += 1)),
    broken((b) => (b.state.orders[0].packagePhoto = "https://ejemplo.invalid/p.gif")),
    broken((b) => (b.state.products[0].code = undefined)),
    broken((b) => (b.state.blacklist = [{ id: "x", name: 5, destination: "Santa Ana" }])),
    broken((b) => (b.state.members = [{ id: "m", name: "A", role: "Admin" }])),
  ];
  for (const text of rejected) assert.throws(() => decodeBackup(text), (e: Error) => !(e instanceof TypeError) && /respaldo|válid/i.test(e.message), text.slice(0, 60));
  assert.equal(decodeBackup("﻿" + JSON.stringify(valid)).state.orders.length, valid.state.orders.length);

  const storage = new MemoryStorage();
  const repo = new AdminRepository(storage, () => createSeed(date));
  const before = await repo.load();
  const bad = { ...before, orders: [{ ...before.orders[0], customer: 5 }] } as unknown as AdminState;
  await assert.rejects(repo.transact({ type: "restore-backup", state: bad }));
  assert.strictEqual(await repo.load(), before);
});
test("fixtures coherentes: cobros pendientes suman 276 dólares y el almacenamiento es exclusivo", () => {
  const state = createSeed(date);
  assert.equal(
    state.orders
      .filter((o) => o.payment === "Pendiente")
      .reduce((n, o) => n + o.total, 0),
    27600,
  );
  assert.deepEqual(decodeState(JSON.stringify(state)), state);
  assert.equal(STORAGE_KEY, "@haki/admin/forma-demo/v1");
});


test("una sola foto de perfil optimizada se guarda, se conserva al editar y se puede quitar", () => {
  const seed = createSeed(date);
  const photo = `data:image/jpeg;base64,${"A".repeat(4000)}`;
  const withPhoto = reduceAdmin(seed, { type: "profile-photo", photo });
  assert.equal(withPhoto.profile.photo, photo);
  assert.equal(seed.profile.photo, undefined);
  // A second photo replaces the first one: never more than one.
  const replaced = reduceAdmin(withPhoto, { type: "profile-photo", photo: `${photo}AAAA` });
  assert.equal(replaced.profile.photo, `${photo}AAAA`);
  // Editing name or email keeps the photo.
  const edited = reduceAdmin(withPhoto, { type: "profile", name: "Dueño H", email: "" });
  assert.equal(edited.profile.photo, photo);
  assert.equal(edited.profile.name, "Dueño H");
  assert.equal(reduceAdmin(withPhoto, { type: "profile-photo", photo: null }).profile.photo, undefined);
  // Only compact JPEG data is accepted, and the state is left untouched.
  for (const bad of ["file:///tmp/a.jpg", "data:image/png;base64,AAAA", `data:image/jpeg;base64,${"A".repeat(200_000)}`]) {
    assert.throws(() => reduceAdmin(seed, { type: "profile-photo", photo: bad }));
  }
  // It survives persistence; a damaged one is dropped without losing the rest.
  assert.equal(decodeState(JSON.stringify(withPhoto)).profile.photo, photo);
  const damaged = decodeState(JSON.stringify({ ...withPhoto, profile: { ...withPhoto.profile, photo: "x" } }));
  assert.equal(damaged.profile.photo, undefined);
  assert.equal(damaged.orders.length, withPhoto.orders.length);
});

test("el diseño de la app se elige en Apariencia, se guarda y vuelve a Clásico si es desconocido", () => {
  const seed = createSeed(date);
  assert.equal(seed.design, undefined);
  const air = reduceAdmin(seed, { type: "design", design: "Aire" });
  assert.equal(air.design, "Aire");
  // Changing the design never touches the data or the theme.
  assert.equal(air.theme, seed.theme);
  assert.deepEqual(air.orders, seed.orders);
  assert.equal(reduceAdmin(air, { type: "design", design: "Clásico" }).design, "Clásico");
  assert.throws(() => reduceAdmin(seed, { type: "design", design: "Neón" as never }));
  assert.equal(decodeState(JSON.stringify(air)).design, "Aire");
  assert.equal(decodeState(JSON.stringify({ ...air, design: "Neón" })).design, undefined);
});

test("C807 se queda 4% del total (prendas + envío) si pasa de $25, $1 si no, y nada si ya está cobrado", async () => {
  const { c807Commission, orderCommission, orderReceived, priceDraft, priceOrderEdit } = await import("../src/admin/model.ts");
  // The business example: $26 garments + $4.50 shipping = $30.50 → 4% = $1.22 → receives $29.28.
  assert.equal(c807Commission(3050), 122);
  assert.equal(3050 - c807Commission(3050), 2928);
  // The threshold is on the whole total: over $25 → 4%, $25 or less → $1.
  assert.equal(c807Commission(2500), 100);
  assert.equal(c807Commission(2501), 100); // 4% of 25.01 = 1.00
  assert.equal(c807Commission(2600), 104);
  assert.equal(c807Commission(2000), 100);
  assert.equal(c807Commission(0), 0);
  // Already paid: no commission, only the shipping.
  assert.equal(c807Commission(3050, "En caja"), 0);
  // Only C807 carries it; older orders without a stored amount carry none.
  assert.equal(orderCommission({ carrier: "C807", commission: 122 }), 122);
  assert.equal(orderCommission({ carrier: "Pedidos Express", commission: 122 }), 0);
  assert.equal(orderCommission({ carrier: "C807" }), 0);
  assert.equal(orderReceived({ carrier: "C807", total: 3050, commission: 122 }), 2928);

  const seed = createSeed(date);
  const unit = seed.products.find((p) => p.id === "boxy-skull")!.price;
  // The shipping is the one typed (editable); the commission is not added to it.
  const one = { ...draft("c807-a"), carrier: "C807" as const, shipping: "4.50", items: [{ productId: "boxy-skull", size: "M" as const, quantity: 1 }] };
  const priced = priceDraft(seed, one);
  assert.equal(priced.shipping, 450);
  assert.equal(priced.total, unit + 450);
  assert.equal(priced.commission, c807Commission(unit + 450));
  // Editing the shipping or the garments recalculates the commission.
  assert.equal(priceDraft(seed, { ...one, shipping: "9.99" }).shipping, 999);
  assert.equal(priceDraft(seed, { ...one, items: [{ productId: "boxy-skull", size: "M", quantity: 2 }] }).commission, c807Commission(unit * 2 + 450));
  // Paid on creation: no commission. Other carriers: none either.
  assert.equal(priceDraft(seed, { ...one, payment: "En caja" }).commission, 0);
  const express = priceDraft(seed, { ...one, carrier: "Pedidos Express", shipping: "1.25" });
  assert.equal(express.shipping, 125);
  assert.equal(express.commission, 0);
  // The saved order stores the commission and keeps the typed shipping.
  const saved = reduceAdmin(seed, { type: "save-order", draft: one, date }).orders.find((o) => o.id === "c807-a")!;
  assert.equal(saved.shipping, 450);
  assert.equal(saved.total, saved.subtotal + 450);
  assert.equal(saved.commission, c807Commission(saved.total));
  // Collecting it keeps the commission charged; undoing it charges it again.
  const paid = reduceAdmin(reduceAdmin(seed, { type: "save-order", draft: one, date }), { type: "payment", id: "c807-a", payment: "En caja", at: date });
  assert.equal(orderCommission(paid.orders.find((o) => o.id === "c807-a")!), saved.commission);
  // Editing a pending order recalculates it with the new shipping.
  const edited = priceOrderEdit(seed, saved, { ...one, shipping: "6.00" });
  assert.equal(edited.commission, c807Commission(saved.subtotal + 600));
  // Switching away from C807 drops the commission.
  assert.equal(priceOrderEdit(seed, saved, { ...one, carrier: "Delivery" }).commission, 0);
});

test("el resumen semanal de escritorio suma ventas, cobros pendientes, prendas y estados", async () => {
  const { weekStats } = await import("../src/admin/desktop/week-stats.ts");
  const seed = createSeed(date);
  const days = weekDates(date);
  const week = seed.orders.filter((o) => days.includes(o.createdDate));
  const stats = weekStats(seed, date);
  assert.equal(stats.orders, week.length);
  // Ventas: each garment's line value, never shipping.
  assert.equal(stats.sales, week.reduce((n, o) => n + o.items.reduce((m, i) => m + i.unitPrice * i.quantity, 0), 0));
  // A cobrar: garments plus shipping, only for money not yet in the till.
  assert.equal(stats.toCollect, week.filter((o) => o.payment === "Pendiente").reduce((n, o) => n + o.subtotal + o.shipping, 0));
  assert.equal(stats.garments, week.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0));
  assert.equal(stats.pending, week.filter((o) => o.status === "Tomado" || o.status === "Empacado").length);
  assert.equal(stats.notCollected, week.filter((o) => o.status === "No retirado").length);
  // Collecting the money moves it out of "a cobrar" without touching sales.
  const pendingOrder = week.find((o) => o.payment === "Pendiente");
  if (pendingOrder) {
    const paid = reduceAdmin(seed, { type: "toggle-payment", id: pendingOrder.id, at: date });
    const after = weekStats(paid, date);
    assert.equal(after.toCollect, stats.toCollect - pendingOrder.total);
    assert.equal(after.sales, stats.sales);
  }
  // A week with no orders reads all zeros.
  const empty = weekStats(seed, "2020-01-08");
  assert.deepEqual([empty.sales, empty.toCollect, empty.orders, empty.garments, empty.pending, empty.notCollected], [0, 0, 0, 0, 0, 0]);
});

test("el dashboard calcula cualquier periodo elegido y lo compara con el anterior", async () => {
  const { periodStats, previousRange, rangeDays, change } = await import("../src/admin/desktop/period-stats.ts");
  const { weekStats } = await import("../src/admin/desktop/week-stats.ts");
  const seed = createSeed(date);
  const week = weekDates(date);
  // A week chosen as a period matches the weekly summary.
  const stats = periodStats(seed, week[0], week[6]);
  const weekly = weekStats(seed, date);
  assert.equal(stats.days.length, 7);
  assert.equal(stats.net, weekly.sales);
  assert.equal(stats.pending, weekly.toCollect);
  assert.equal(stats.orders, weekly.orders);
  assert.equal(stats.garments, weekly.garments);
  // Totals agree with their breakdowns.
  assert.equal(stats.gross, stats.net + stats.shipping);
  // Total que queda = prendas − comisiones C807 − gastos (agreed formula).
  assert.equal(stats.left, stats.net - stats.commissions - stats.expenses);
  assert.equal(stats.byDay.reduce((n, d) => n + d.net, 0), stats.net);
  assert.equal(stats.products.reduce((n, p) => n + p.quantity, 0), stats.garments);
  assert.equal(stats.channels.reduce((n, c) => n + c.orders, 0), stats.orders);
  assert.equal(stats.statuses.reduce((n, s) => n + s.orders, 0), stats.orders);
  // The cobro block lists only picked-up (Entregado) orders.
  assert.equal(stats.inCash + stats.pending, seed.orders.filter((o) => !o.archived && o.status === "Entregado" && week.includes(o.pickupDate)).reduce((n, o) => n + o.total, 0));
  if (stats.products.length > 1) assert.ok(stats.products[0].quantity >= stats.products[1].quantity);
  const soldCount = seed.orders.filter((o) => week.includes(o.createdDate) && !o.archived && o.status !== "No retirado").length;
  if (soldCount) assert.equal(stats.averageTicket, Math.round(stats.gross / soldCount));
  // A custom "month": any first and last day, across calendar months and leap years.
  assert.equal(rangeDays("2028-02-25", "2028-03-03").length, 8);
  assert.deepEqual(rangeDays("2026-11-30", "2026-11-02"), []);
  assert.deepEqual(previousRange("2026-11-02", "2026-11-29"), { start: "2026-10-05", end: "2026-11-01" });
  // Expenses count only inside the chosen days.
  const withExpense = reduceAdmin(seed, {
    type: "save-expense",
    expense: { id: "gasto-prueba", date: week[2], category: "Guías", description: "Prueba", amount: 1250, method: "Efectivo", notes: "", revision: 0 } as Expense,
  });
  assert.equal(periodStats(withExpense, week[0], week[6]).expenses, 1250);
  assert.equal(periodStats(withExpense, week[3], week[6]).expenses, 0);
  // C807 commissions add up per order, only for C807 at the automatic rate.
  const { orderCommission } = await import("../src/admin/model.ts");
  assert.equal(stats.commissions, seed.orders.filter((o) => week.includes(o.createdDate) && !o.archived && o.status !== "No retirado").reduce((n, o) => n + orderCommission(o), 0));
  assert.equal(change(150, 100), 0.5);
  assert.equal(change(0, 0), 0);
  assert.equal(change(5, 0), null);
});

test("la foto de la pestaña Perfil se recorta en un círculo con esquinas transparentes", async () => {
  const { circlePng, decodePng, encodePng, base64ToBytes, bytesToBase64 } = await import("../src/admin/png-circle.ts");
  const zlib = await import("node:zlib");
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  // A real compressed PNG, as an encoder would write it, with every filter type.
  const makePng = (w: number, h: number, channels: 3 | 4, strategy: number) => {
    const pixels = new Uint8Array(w * h * channels);
    for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 37 + (i % 7) * 11) & 0xff;
    const stride = w * channels;
    const raw = Buffer.alloc((stride + 1) * h);
    for (let y = 0; y < h; y++) {
      const filter = y % 5;
      raw[y * (stride + 1)] = filter;
      for (let x = 0; x < stride; x++) {
        const v = pixels[y * stride + x];
        const a = x >= channels ? pixels[y * stride + x - channels] : 0;
        const b = y ? pixels[(y - 1) * stride + x] : 0;
        const c = x >= channels && y ? pixels[(y - 1) * stride + x - channels] : 0;
        const p = a + b - c;
        const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
        const predictor = [0, a, b, (a + b) >> 1, paeth][filter];
        raw[y * (stride + 1) + 1 + x] = (v - predictor) & 0xff;
      }
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
    const png = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw, { strategy })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    return { png: new Uint8Array(png), pixels };
  };
  for (const channels of [3, 4] as const) {
    for (const strategy of [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_FIXED]) {
      const { png, pixels } = makePng(84, 84, channels, strategy);
      const decoded = decodePng(png);
      assert.equal(decoded.width, 84);
      for (let i = 0; i < 84 * 84; i++)
        for (let k = 0; k < channels; k++) assert.equal(decoded.pixels[i * 4 + k], pixels[i * channels + k]);
      const circle = decodePng(circlePng(png));
      const alpha = (x: number, y: number) => circle.pixels[(y * 84 + x) * 4 + 3];
      const source = channels === 4 ? (x: number, y: number) => pixels[(y * 84 + x) * 4 + 3] : () => 255;
      // Corners vanish; the middle keeps its colour and opacity; the rim is soft.
      for (const [x, y] of [[0, 0], [83, 0], [0, 83], [83, 83], [5, 5]]) assert.equal(alpha(x, y), 0);
      assert.equal(alpha(42, 42), source(42, 42));
      assert.deepEqual([...circle.pixels.subarray((42 * 84 + 42) * 4, (42 * 84 + 42) * 4 + 3)], [...decoded.pixels.subarray((42 * 84 + 42) * 4, (42 * 84 + 42) * 4 + 3)]);
      // Every pixel keeps exactly its share of the circle: a soft 1 px rim.
      let soft = 0;
      for (let y = 0; y < 84; y++)
        for (let x = 0; x < 84; x++) {
          const coverage = Math.max(0, Math.min(1, 42 - Math.hypot(x + 0.5 - 42, y + 0.5 - 42) + 0.5));
          assert.equal(alpha(x, y), Math.round(source(x, y) * coverage));
          if (coverage > 0 && coverage < 1) soft++;
        }
      assert.ok(soft > 100, `borde suave ${soft}`);
    }
  }
  // Round trip through base64, as the app hands it to the tab bar.
  const sample = encodePng(3, 2, new Uint8Array(24).map((_, i) => i * 10));
  assert.deepEqual([...base64ToBytes(bytesToBase64(sample))], [...sample]);
  assert.deepEqual([...decodePng(sample).pixels], [...new Uint8Array(24).map((_, i) => i * 10)]);
});

test("resumen de inventario suma todas las tallas y el borrador usa el día elegido", async () => {
  const { inventoryStats } = await import("../src/admin/desktop/week-stats.ts");
  const { newDraft } = await import("../src/admin/model.ts");
  const state = createSeed("2026-11-17");
  const stats = inventoryStats(state);
  const expected = state.products.reduce((n, p) => n + p.stock.S + p.stock.M + p.stock.L + p.stock.XL, 0);
  assert.equal(stats.total, expected);
  assert.equal(stats.bySize.S + stats.bySize.M + stats.bySize.L + stats.bySize.XL, expected);
  assert.equal(newDraft("2026-11-18").pickupDate, "2026-11-18");
});

test("Cobros solo muestra pedidos entregados y nunca cancelados ni archivados", async () => {
  const { collectionStats } = await import("../src/admin/desktop/week-stats.ts");
  const { collectible } = await import("../src/admin/model.ts");
  const week = weekDates(date);
  const base = collectionStats(createSeed(date), week).packages;
  let s = save(createSeed(date), { ...draft("a"), pickupDate: week[1] });
  assert.equal(collectionStats(s, week).packages, base);
  s = reduceAdmin(s, { type: "status", id: "a", status: "Entregado" });
  assert.equal(collectionStats(s, week).packages, base + 1);
  assert.equal(collectible(s.orders.find((o) => o.id === "a")!), true);
  s = reduceAdmin(s, { type: "status", id: "a", status: "No retirado" });
  assert.equal(collectionStats(s, week).packages, base);
});

test("miniaturas: las fotos de la tienda se piden reducidas al CDN de imágenes", async () => {
  const { storeImageUrl } = await import("../src/admin/image-url.ts");
  const site = "https://haki-sv.netlify.app";
  // Sin ancho: igual que antes (dirección completa, sin redimensionar).
  assert.equal(storeImageUrl("images/a.webp"), `${site}/images/a.webp`);
  assert.equal(storeImageUrl("images/producto.svg"), undefined);
  assert.equal(storeImageUrl(undefined, 186), undefined);
  // Con ancho: copia reducida, al tamaño estándar inmediato superior.
  assert.equal(storeImageUrl("images/a b.webp", 186), `${site}/.netlify/images?url=${encodeURIComponent("/images/a b.webp")}&w=320&q=75`);
  assert.equal(storeImageUrl(`${site}/images/x.jpg`, 100), `${site}/.netlify/images?url=%2Fimages%2Fx.jpg&w=160&q=75`);
  assert.equal(storeImageUrl("images/x.jpg", 5000), `${site}/.netlify/images?url=%2Fimages%2Fx.jpg&w=800&q=75`);
  const storage = "https://uysfqzlihiosebqzvfrl.supabase.co/storage/v1/object/public/haki-public/";
  const proxied = "/.netlify/functions/catalog-image?path=catalog%2F123-abc.webp";
  assert.equal(storeImageUrl(`${storage}catalog/123-abc.webp`, 186), `${site}/.netlify/images?url=${encodeURIComponent(proxied)}&w=320&q=75`);
  // Lo demás no se toca: fotos locales, otros dominios, rutas fuera del catálogo, svg/gif.
  for (const src of ["data:image/png;base64,AA", "blob:x", "https://otro.com/a.jpg", `${storage}otra/a.jpg`])
    assert.equal(storeImageUrl(src, 186), src);
  assert.equal(storeImageUrl("images/anim.gif", 186), `${site}/images/anim.gif`);
});

test("A cobrar suma todo lo pendiente de la semana, aunque el paquete ya esté enviado y sin retirar", async () => {
  const { weekStats } = await import("../src/admin/desktop/week-stats.ts");
  const base = createSeed(date);
  const day = weekDates(date)[2];
  const model = base.orders[0];
  const mk = (id: string, patch: Partial<(typeof base.orders)[number]>) => ({
    ...model, id, number: `HK-${id}`, pickupDate: day, createdDate: day, items: model.items, subtotal: 2000, shipping: 200, total: 2200, ...patch,
  });
  const s = {
    ...base,
    orders: [
      mk("1", { status: "Tomado", payment: "Pendiente" }),
      mk("2", { status: "En camino", payment: "Pendiente" }),
      mk("3", { status: "Entregado", payment: "Pendiente" }),
      mk("4", { status: "Entregado", payment: "En caja" }),
      mk("5", { status: "No retirado", payment: "Pendiente" }),
      mk("6", { status: "En camino", payment: "Pendiente", archived: true }),
      mk("7", { status: "En camino", payment: "Pendiente", pickupDate: weekDates(shiftDate(date, 7))[0] }),
    ],
  };
  // Three unpaid and not cancelled: pending, on its way and picked up.
  assert.equal(weekStats(s, date).toCollect, 2200 * 3);
});

test("la hoja de ventas de la semana lleva las columnas y formatos de la hoja del negocio", async () => {
  const { weekSheetRows, buildWeekXlsx, pickupLabel, weekRangeLabel } = await import("../src/admin/sales-sheet.ts");
  assert.equal(pickupLabel("2026-11-16"), "Lunes 16");
  assert.equal(pickupLabel("2026-09-05"), "Sábado 05");
  assert.equal(weekRangeLabel(weekDates("2026-11-17")), "16 al 22 de noviembre");
  assert.equal(weekRangeLabel(weekDates("2026-08-31")), "31 de agosto al 6 de septiembre");
  const base = createSeed(date);
  const day = weekDates(date)[1];
  const model = base.orders[0];
  const item = model.items[0];
  const mk = (id: string, patch: Partial<(typeof base.orders)[number]>) => ({
    ...model, id, number: `HK-${id}`, pickupDate: day, createdDate: day, customer: `Cliente ${id}`, ...patch,
  });
  const s = {
    ...base,
    orders: [
      mk("a", { items: [{ ...item, code: "BATC-02", size: "S", quantity: 1 }, { ...item, code: "SUPL-01", size: "L", quantity: 2 }], subtotal: 5100, shipping: 200, total: 5300, carrier: "Pedidos Express", payment: "Pendiente", status: "Entregado", channel: "WhatsApp" }),
      mk("b", { subtotal: 1500, shipping: 450, total: 1950, carrier: "C807", payment: "Pendiente", status: "En camino", channel: "Instagram" }),
      mk("c", { subtotal: 2600, shipping: 225, total: 2825, carrier: "Delivery", payment: "En caja", status: "Entregado" }),
      mk("d", { status: "No retirado", payment: "Pendiente", archived: false }),
      mk("e", { archived: true }),
    ],
  };
  const rows = weekSheetRows(s, date);
  assert.equal(rows.length, 4); // the archived one is left out
  const a = rows.find((r) => r.customer === "Cliente a")!;
  assert.equal(a.pickupDay, "Martes 03"); // the test week is Nov 2-8
  assert.equal(a.order, 'BATC-02"S" + SUPL-01"L" x2');
  assert.deepEqual([a.value, a.shipping, a.toCollect], [5100, 200, 5300]);
  assert.deepEqual([a.carrier, a.status, a.money], ["Pedido Express", "Retirado", "Pendiente"]);
  const b = rows.find((r) => r.customer === "Cliente b")!;
  assert.deepEqual([b.carrier, b.toCollect, b.status, b.money], ["C807", 0, "Pendiente", "Pendiente"]); // C807: the carrier collects
  const c = rows.find((r) => r.customer === "Cliente c")!;
  assert.deepEqual([c.toCollect, c.money], [0, "en caja"]);
  const d = rows.find((r) => r.customer === "Cliente d")!;
  assert.deepEqual([d.status, d.money, d.toCollect], ["No retirado", "No retiró", 0]);
  // The file: a real zip with the sheet parts and the owner's headers.
  const { bytes, name } = buildWeekXlsx(s, date);
  assert.equal(name, `haki-ventas-${weekDates(date)[0]}.xlsx`);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  const text = Buffer.from(bytes).toString("utf8");
  for (const piece of ["xl/worksheets/sheet1.xml", "xl/styles.xml", "Dia entregado a express", "Dia que retiró el cliente", "Lugar y horario", "Total a cobrar", "Encomienda", "SEMANA 2 AL 8 DE NOVIEMBRE", 'BATC-02&quot;S&quot; + SUPL-01&quot;L&quot; x2'])
    assert.ok(text.includes(piece), piece);
});

test("filtros del selector: camisetas con centros, camisas, joggers y oversized con boxy fit", async () => {
  const { matchesFilter, collectionNames } = await import("../src/admin/product-filters.ts");
  const names = collectionNames({
    colecciones: [
      { id: "collection-1", nombre: "Camisetas, Centros" },
      { id: "collection-2", nombre: "Camisas" },
      { id: "collection-3", nombre: "Joggers, Shorts" },
      { id: "collection-4", nombre: "Oversized" },
    ],
  });
  const p = (name: string, ...categories: string[]) => ({ name, categories });
  const only = (product: ReturnType<typeof p>) =>
    (["Camisas", "Camisetas", "Oversized", "Joggers"] as const).filter((f) => matchesFilter(product, f, names));
  assert.deepEqual(only(p("BAT MANGA LARGA", "collection-2")), ["Camisas"]);
  assert.deepEqual(only(p("BATMAN BLANCA", "collection-1")), ["Camisetas"]);
  assert.deepEqual(only(p("SUP-CENTRO NEGRO", "collection-1")), ["Camisetas"]);
  assert.deepEqual(only(p("YOUNGLA PANTS", "collection-3")), ["Joggers"]);
  assert.deepEqual(only(p("BOXY SKULL ROJA", "collection-4")), ["Oversized"]);
  // Centro oversized: both. A centro filed elsewhere still counts as a centro.
  assert.deepEqual(only(p("SUPERMAN CENTRO OVERSIZED", "collection-1")), ["Camisetas", "Oversized"]);
  assert.deepEqual(only(p("YOYNGLA CENTRO", "collection-3")), ["Camisetas", "Joggers"]);
  // Not in any collection yet: by the name.
  assert.deepEqual(only(p("AOT PANTS ROJO")), ["Joggers"]);
  assert.deepEqual(only(p("PRENDA SIN NOMBRE CLARO")), []);
  // Names the app itself saves (this device's own data).
  assert.deepEqual(only(p("PANTS CORE", "Joggers y shorts")), ["Joggers"]);
  assert.deepEqual(only(p("ONYX", "Camisetas y centros")), ["Camisetas"]);
});
test("encuadre de la portada: se guarda como en la tienda y se calcula igual que su CSS", async () => {
  const f = await import("../src/admin/framing.ts");
  const m = await import("../src/admin/remote-mapping.ts");
  // Saved values are clamped and rounded; the default means "no framing".
  assert.deepEqual(f.normalizeFraming({ x: 120, y: "10", zoom: 9 }), { x: 100, y: 10, zoom: 4 });
  assert.equal(f.normalizeFraming({ x: 50, y: 50, zoom: 1 }), undefined);
  assert.equal(f.normalizeFraming("x"), undefined);
  // Portrait photo 400×800 in a 300×400 card: cover fills the width.
  assert.deepEqual(f.framedRect(300, 400, 400, 800, { x: 50, y: 0, zoom: 1 }), { left: 0, top: 0, width: 300, height: 600 });
  assert.deepEqual(f.framedRect(300, 400, 400, 800, { x: 50, y: 100, zoom: 1 }), { left: 0, top: -200, width: 300, height: 600 });
  // Zoom 2 around the centre: same as scale(2) with origin 50% 50%.
  assert.deepEqual(f.framedRect(300, 400, 400, 800, { x: 50, y: 50, zoom: 2 }), { left: -150, top: -400, width: 600, height: 1200 });
  // Dragging the photo down 100 points shows more of its top.
  assert.deepEqual(f.panFraming({ x: 50, y: 50, zoom: 1 }, 0, 100, 300, 400, 400, 800), { x: 50, y: 0, zoom: 1 });
  assert.deepEqual(f.zoomFraming({ x: 50, y: 50, zoom: 3.9 }, 0.25), { x: 50, y: 50, zoom: 4 });
  // Round trip through the catalog record; removed with the cover or when reset.
  const raw = { id: 7, codigo: "BOXY-01", nombre: "BOXY", precio: 26, imagen: "https://x/1.jpg", encuadre: { x: 40, y: 12, zoom: 1.5 } };
  const product = m.productFromCatalog(raw, {});
  assert.deepEqual(product.framing, { x: 40, y: 12, zoom: 1.5 });
  assert.deepEqual(m.catalogFromProduct(product).encuadre, { x: 40, y: 12, zoom: 1.5 });
  assert.equal("encuadre" in m.catalogFromProduct({ ...product, framing: undefined }), false);
  assert.equal("encuadre" in m.catalogFromProduct({ ...product, images: [] }), false);
});

test("descuentos: general, propio por prenda y código de creador = envío gratis en Pedidos Express", async () => {
  let state = createSeed(date);
  const skull = state.products.find((p) => p.id === "boxy-skull")!;
  state = { ...state, products: state.products.map((p) => (p.id === skull.id ? { ...p, price: 3000 } : p)) };
  state = reduceAdmin(state, { type: "store-discount", percent: 10 });
  assert.equal(state.storeDiscount, 10);
  assert.throws(() => reduceAdmin(state, { type: "store-discount", percent: 95 }), /descuento/);
  // Sin código: precio con el 10 % general.
  let priced = priceDraft(state, draft());
  assert.equal(priced.items[0].unitPrice, 2700);
  assert.equal(priced.discountCode, undefined);
  // Código desconocido: error claro; vacío: sin código.
  assert.throws(() => priceDraft(state, { ...draft(), discountCode: "NOEXISTE" }), /código de descuento no es válido/);
  assert.equal(priceDraft(state, { ...draft(), discountCode: "  " }).items[0].unitPrice, 2700);
  // El código no cambia precios: solo deja gratis el envío de Pedidos Express.
  state = reduceAdmin(state, { type: "save-discount-code", code: { id: "c1", code: "creador 10", active: true } });
  assert.equal(state.discountCodes![0].code, "CREADOR10");
  assert.throws(
    () => reduceAdmin(state, { type: "save-discount-code", code: { id: "c2", code: "Creador10", active: true } }),
    /Ya existe/,
  );
  priced = priceDraft(state, { ...draft(), discountCode: "creador10" });
  assert.equal(priced.items[0].unitPrice, 2700);
  assert.equal(priced.subtotal, 5400);
  assert.equal(priced.shipping, 0);
  assert.equal(priced.total, 5400);
  assert.equal(priced.discountCode, "CREADOR10");
  assert.equal(draftFreeShipping(state, { ...draft(), discountCode: "creador10" }), true);
  // Con otra entrega el envío se cobra normal (el código se guarda igual).
  const c807 = priceDraft(state, { ...draft(), carrier: "C807", discountCode: "CREADOR10" });
  assert.equal(c807.shipping, 125);
  assert.equal(c807.discountCode, "CREADOR10");
  assert.equal(draftFreeShipping(state, { ...draft(), carrier: "Delivery", discountCode: "CREADOR10" }), false);
  assert.equal(draftFreeShipping(state, { ...draft(), discountCode: "NOEXISTE" }), false);
  const saved = save(state, { ...draft(), discountCode: "CREADOR10" });
  const order = saved.orders.find((o) => o.id === "test-order")!;
  assert.equal(order.discountCode, "CREADOR10");
  assert.equal("codePercent" in order, false);
  assert.equal(order.shipping, 0);
  assert.equal(order.total, 5400);
  // Descuento propio de la prenda reemplaza al general (0 = sin descuento).
  const own = { ...state, products: state.products.map((p) => (p.id === skull.id ? { ...p, discount: 0 } : p)) };
  assert.equal(priceDraft(own, draft()).items[0].unitPrice, 3000);
  const own25 = { ...state, products: state.products.map((p) => (p.id === skull.id ? { ...p, discount: 25 } : p)) };
  assert.equal(priceDraft(own25, draft()).items[0].unitPrice, 2250);
  // Código inactivo no vale; eliminado tampoco.
  const off = reduceAdmin(state, { type: "save-discount-code", code: { ...state.discountCodes![0], active: false } });
  assert.throws(() => priceDraft(off, { ...draft(), discountCode: "CREADOR10" }), /no es válido/);
  assert.equal(reduceAdmin(state, { type: "delete-discount-code", id: "c1" }).discountCodes!.length, 0);
  // Editar el pedido: las líneas nuevas toman el precio de hoy y el envío sigue gratis.
  const edited = reduceAdmin(saved, {
    type: "edit-order",
    id: "test-order",
    draft: { ...draftFromOrder(order), items: [...draftFromOrder(order).items, { productId: skull.id, size: "L", quantity: 1 }] },
  });
  const editedOrder = edited.orders.find((o) => o.id === "test-order")!;
  assert.equal(editedOrder.items.find((i) => i.size === "L")!.unitPrice, 2700);
  assert.equal(editedOrder.shipping, 0);
  // Un dato dañado se aparta sin bloquear lo demás.
  const report = decodeStateReport(JSON.stringify({ ...state, storeDiscount: 400, discountCodes: [{ id: 1 }] }));
  assert.equal(report.state.storeDiscount, undefined);
  assert.equal(report.state.discountCodes!.length, 0);
});

test("descuentos: la cotización trae el código y el servidor lo guarda", async () => {
  const { parseQuote, quoteToItems } = await import("../src/admin/quote.ts");
  const m = await import("../src/admin/remote-mapping.ts");
  let state = createSeed(date);
  const skull = state.products.find((p) => p.id === "boxy-skull")!;
  state = { ...state, products: state.products.map((p) => (p.id === skull.id ? { ...p, price: 3000 } : p)) };
  state = reduceAdmin(state, { type: "store-discount", percent: 10 });
  state = reduceAdmin(state, { type: "save-discount-code", code: { id: "c1", code: "CREADOR10", active: true } });
  const text = [
    "Nombre: Ana",
    `* ${skull.name} (${skull.code}) — Talla M x1 — $27.00`,
    "Código de descuento: creador10 (envío gratis)",
    "Subtotal de prendas: $27.00",
  ].join("\n");
  const quote = parseQuote(text);
  assert.equal(quote.discountCode, "CREADOR10");
  const result = quoteToItems(state, quote);
  assert.equal(result.discountCode, "CREADOR10");
  assert.equal(result.priceChanged, false);
  assert.equal(quoteToItems(state, { ...quote, discountCode: "OTRO" }).codeUnknown, true);
  // Ida y vuelta con el servidor.
  const saved = save(state, { ...draft(), discountCode: "CREADOR10" });
  const order = saved.orders.find((o) => o.id === "test-order")!;
  const sale = m.saleFromOrder(order, new Map([[skull.code, 7]]));
  assert.equal(sale.codigoDescuento, "CREADOR10");
  assert.equal("descuentoCodigo" in sale, false);
  const back = m.orderFromSale(sale, { number: order.number });
  assert.equal(back.discountCode, "CREADOR10");
  // Descuento propio en el catálogo.
  const record = m.catalogFromProduct({ ...skull, discount: 15 });
  assert.equal(record.descuento, 15);
  assert.equal(m.productFromCatalog(record, skull.stock).discount, 15);
  assert.equal("descuento" in m.catalogFromProduct({ ...skull, remote: { payload: record } }), false);
});

test("agencies: search ignores accents, ranks by name and needs two letters", async () => {
  const { readAgencies, searchAgencies } = await import("../src/admin/agencies.ts");
  const list = readAgencies([
    { name: "San Miguel Bodega", department: "San Miguel", kind: "agencia" },
    { name: "Usulután", department: "Usulután", kind: "agencia" },
    { name: "Alegría", department: "Usulután", kind: "punto" },
    { name: "Plaza Jerez", department: "San Salvador", kind: "agencia" },
    { name: "Jerez", department: "San Salvador", kind: "punto" },
    { name: "Roto", kind: "agencia" },
    null,
  ]);
  const names = (text: string) => searchAgencies(list, text).map((a) => a.name);
  assert.equal(list.length, 5);
  assert.deepEqual(names("u"), []);
  assert.deepEqual(names("USULUTAN"), ["Usulután", "Alegría"]);
  assert.deepEqual(names("jerez"), ["Jerez", "Plaza Jerez"]);
  assert.deepEqual(names("bodega miguel"), ["San Miguel Bodega"]);
  assert.deepEqual(names("colonia escalón casa 4"), []);
  assert.deepEqual(readAgencies("x"), []);
  assert.equal(searchAgencies(list, "sa", 2).length, 2);
});

test("agencies: photo only for an exact destination and only from the carrier", async () => {
  const { agencyNamed, readAgencies } = await import("../src/admin/agencies.ts");
  const { agencyThumbUrl } = await import("../src/admin/image-url.ts");
  const image = "https://pedidosexpress.com.sv/uploads/cobertura/turin.jpg?v=1";
  const list = readAgencies([{ name: "Turín", department: "Ahuachapán", kind: "punto", image }]);
  assert.equal(agencyNamed(list, " turin ")?.image, image);
  assert.equal(agencyNamed(list, "Turín centro"), undefined);
  assert.equal(agencyNamed(list, ""), undefined);
  assert.equal(agencyThumbUrl(image), `https://haki-sv.netlify.app/.netlify/images?url=${encodeURIComponent(image)}&w=320&q=75`);
  assert.equal(agencyThumbUrl("https://otro.com/x.jpg"), undefined);
  assert.equal(agencyThumbUrl(undefined), undefined);
});

test("encomienda: un pedido nuevo no trae ninguna y no se guarda sin elegirla", () => {
  const s = createSeed(date);
  assert.equal(newDraft().carrier, "");
  assert.throws(() => save(s, { ...draft(), carrier: "" }), /Selecciona la encomienda/);
  const saved = save(s, { ...draft(), carrier: "Delivery" });
  const order = saved.orders.find((o) => o.id === "test-order")!;
  assert.equal(order.carrier, "Delivery");
  assert.throws(
    () => reduceAdmin(saved, { type: "edit-order", id: order.id, draft: { ...draftFromOrder(order), carrier: "" } }),
    /Selecciona la encomienda/,
  );
  // Without one, the order is priced the same while it is written.
  assert.equal(priceDraft(s, { ...draft(), carrier: "" }).total, priceDraft(s, draft()).total);
});

test("prendas: primero las que tienen más existencias, sin tocar el inventario", () => {
  const s = createSeed(date);
  const before = s.products.map((p) => p.id);
  const sorted = mostStockFirst(s.products);
  const left = sorted.map(unitsLeft);
  assert.deepEqual(left, [...left].sort((a, b) => b - a));
  assert.deepEqual(s.products.map((p) => p.id), before);
  assert.deepEqual([...sorted.map((p) => p.id)].sort(), [...before].sort());
  // With the same units, in the order they were.
  const same = s.products.map((p) => ({ ...p, stock: { S: 1, M: 1, L: 1, XL: 1 } }));
  assert.deepEqual(mostStockFirst(same).map((p) => p.id), before);
});

test("origen: un pedido nuevo no trae ninguno y no se guarda sin elegirlo", () => {
  const s = createSeed(date);
  assert.equal(newDraft().channel, "");
  assert.throws(() => save(s, { ...draft(), channel: "" }), /Selecciona el origen/);
  const saved = save(s, { ...draft(), channel: "Messenger" });
  const order = saved.orders.find((o) => o.id === "test-order")!;
  assert.equal(order.channel, "Messenger");
  assert.equal(draftFromOrder(order).channel, "Messenger");
  assert.equal(exchangeDraft({ ...order, status: "Entregado" }, date, saved.orders).channel, "Messenger");
});

test("acceso: ningún token en el dispositivo; cookie del sitio, código y cierre en el servidor", async () => {
  const { HttpApi, SessionError } = await import("../src/admin/remote-api.ts");
  const stored = new Map<string, string>([["@haki/admin/session/v1", "token-viejo"]]);
  const storage = {
    getItem: async (key: string) => stored.get(key) ?? null,
    setItem: async (key: string, value: string) => void stored.set(key, value),
    removeItem: async (key: string) => void stored.delete(key),
  };
  const calls: { url: string; init: RequestInit }[] = [];
  let answer: (url: string) => [number, object] = () => [200, {}];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const [status, body] = answer(url);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  try {
    const api = new HttpApi(storage);
    answer = () => [200, { authenticated: false }];
    assert.equal(await api.hasSession(), false);
    assert.equal(stored.size, 0); // the old token is erased as it opens
    await assert.rejects(api.snapshot(), SessionError);
    // A wrong password is not "your session ended".
    answer = () => [401, { error: "Correo o contraseña incorrectos." }];
    await assert.rejects(api.login("a@b.test", "x"), /incorrectos/);
    const session = { accountId: "1", name: "Ana", email: "a@b.test", role: "propietario", permissions: [] };
    // Email and password open the session.
    answer = () => [200, { ok: true, session }];
    assert.equal(await api.login("a@b.test", "clave"), null);
    assert.equal(api.session?.name, "Ana");
    // A server that still asks for the code: two steps.
    api.session = null;
    answer = (url) => (url.includes("login") ? [200, { challenge: "reto" }] : [200, { session }]);
    await api.verify((await api.login("a@b.test", "clave"))!, "123456");
    assert.equal(api.session?.name, "Ana");
    // A delicate action: the code is asked once and the action repeated.
    let asked = 0;
    let ended = 0;
    api.listen(async () => void asked++, () => void ended++);
    answer = () => (asked ? [200, { ok: true }] : [403, { error: "Confirma", code: "reauth" }]);
    await api.authorizeExport("ventas-semana");
    assert.equal(asked, 1);
    // If the server cannot close it, it is not closed.
    answer = () => [503, { error: "No se pudo cerrar" }];
    await assert.rejects(api.logout(), /No se pudo cerrar/);
    assert.ok(api.session);
    answer = () => [401, {}];
    await assert.rejects(api.snapshot(), SessionError);
    assert.deepEqual([api.session, ended], [null, 1]);
    for (const { init } of calls) {
      const headers = init.headers as Record<string, string>;
      assert.equal(headers["x-haki-panel"], "1");
      assert.equal(init.credentials, "include");
      assert.deepEqual(Object.keys(headers).filter((h) => /token|authorization/i.test(h)), []);
    }
    assert.equal(stored.size, 0);
  } finally {
    globalThis.fetch = real;
  }
});

test("cambio de prenda: el servidor devuelve las piezas; la app no toca el inventario", async () => {
  const { RemoteRepository } = await import("../src/admin/remote-repository.ts");
  const catalog = [{ id: 7, codigo: "BOXY-01", nombre: "BOXY", precio: 26, borrador: false, imagen: "", colores: [], colecciones: [] }];
  const base = { id: "22222222-0000-4000-8000-000000000001", numero: "HK-0001", cliente: "Cliente Ficticio", lugarHorario: "Metro", fecha: date, canal: "WhatsApp", entrega: "C807", dinero: "En caja", estado: "Retirado", etapaEnvio: "Entregado", envio: 4.5, subtotal: 26, total: 30.5, items: [{ productId: 7, codigo: "BOXY-01", nombre: "BOXY", talla: "M", cantidad: 1, precio: 26 }], createdAt: "2026-11-14T00:00:00.000Z", updatedAt: "2026-11-14T00:00:00.000Z" };
  const created: Record<string, unknown>[] = [];
  const api = {
    async snapshot() {
      return { sales: [base], expenses: [], inventory: { "BOXY-01": { S: 2, M: 0, L: 0, XL: 0 } }, catalog: { config: {}, products: catalog, version: "v1" }, extras: { value: {}, updatedAt: "" } };
    },
    async createSale(sale: Record<string, unknown>) {
      created.push(sale);
      return { sale: { ...sale, createdAt: base.createdAt, updatedAt: base.updatedAt }, inventory: { "BOXY-01": { S: 1, M: 1, L: 0, XL: 0 } } };
    },
    async setInventory() {
      throw new Error("no debe llamarse");
    },
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const repo = new RemoteRepository(api as any);
  const state = await repo.load();
  const exchange = { ...exchangeDraft(state.orders[0], date, state.orders), id: "22222222-0000-4000-8000-000000000002", items: [{ productId: "BOXY-01", size: "S" as const, quantity: 1 }], returnedItems: [{ productId: "BOXY-01", size: "M" as const, quantity: 1 }] };
  const after = await repo.transact({ type: "save-order", draft: exchange, date });
  assert.deepEqual((created[0].prendasDevueltas as { talla: string; cantidad: number }[]).map((r) => [r.talla, r.cantidad]), [["M", 1]]);
  assert.deepEqual([after.products[0].stock.S, after.products[0].stock.M], [1, 1]);
});

test("apertura: sesión y datos se piden a la vez; sin sesión no se entrega nada", async () => {
  const { HttpApi } = await import("../src/admin/remote-api.ts");
  const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  const session = { accountId: "1", name: "Ana", email: "a@b.test", role: "propietario", permissions: [] };
  const snapshot = { sales: [{ id: "v1" }], expenses: [] };
  let started: string[] = [];
  let release: () => void = () => {};
  let signedIn = true;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    started.push(url.includes("snapshot") ? "datos" : "sesión");
    // The session answers only once both have been asked for.
    if (!url.includes("snapshot")) await new Promise<void>((r) => (release = r));
    if (url.includes("snapshot"))
      return new Response(JSON.stringify(signedIn ? snapshot : { error: "no" }), { status: signedIn ? 200 : 401 });
    return new Response(JSON.stringify(signedIn ? { authenticated: true, session } : { authenticated: false }), { status: 200 });
  }) as typeof fetch;
  try {
    const opening = new HttpApi(storage).open();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(started.sort(), ["datos", "sesión"]);
    release();
    assert.deepEqual(await opening, snapshot);
    signedIn = false;
    started = [];
    const closed = new HttpApi(storage).open();
    await new Promise((r) => setTimeout(r, 10));
    release();
    assert.equal(await closed, null);
  } finally {
    globalThis.fetch = real;
  }
});

test("numeración: desde el 1 de enero de 2027 empieza en HK-00001 y los pedidos anteriores no muestran número", async () => {
  const { shownNumber } = await import("../src/admin/model.ts");
  let s = save(createSeed(date));
  const old = s.orders.find((o) => o.id === "test-order")!;
  assert.equal(shownNumber(old), "");
  s = reduceAdmin(s, { type: "save-order", draft: draft("enero-1"), date: "2027-01-01" });
  s = reduceAdmin(s, { type: "save-order", draft: draft("enero-2"), date: "2027-01-02" });
  assert.equal(s.orders.find((o) => o.id === "enero-1")!.number, "HK-00001");
  assert.equal(s.orders.find((o) => o.id === "enero-2")!.number, "HK-00002");
  assert.equal(shownNumber(s.orders.find((o) => o.id === "enero-2")!), "HK-00002");
});

test("precio editado: la prenda se cobra al precio escrito y uno no válido no se guarda", () => {
  const s = createSeed(date);
  const typed = { ...draft(), prices: { "boxy-skull:M": "20" } };
  assert.equal(priceDraft(s, typed).subtotal, 4000);
  const saved = save(s, typed).orders.find((o) => o.id === "test-order")!;
  assert.equal(saved.items[0].unitPrice, 2000);
  assert.throws(() => save(s, { ...draft(), prices: { "boxy-skull:M": "veinte" } }), /precio/);
});
