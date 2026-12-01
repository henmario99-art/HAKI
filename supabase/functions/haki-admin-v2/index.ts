// HAKI Admin API. Only HAKI's site calls it (x-haki-proxy), with the session of
// one operator. Every write checks session, permission, version and amounts in
// the same database transaction that saves it.
import { db, Fail, isProxy, json, ipKey, limit, readJson, requireSession, rpc, serve, serviceHeaders, SUPABASE_URL } from '../_shared/core.ts';
import { cleanPatch, SIZES } from '../_shared/catalogo.ts';
import { cleanImage, decodeBase64 } from '../_shared/imagen.ts';

const PRIVATE_BUCKET = 'haki-private';
const PUBLIC_BUCKET = 'haki-public';
const STORAGE_TIMEOUT = 15000;
const txt = (value: unknown, max = 300) => String(value ?? '').trim().slice(0, max);
const uuid = (value: unknown, what = 'La venta') => {
  const id = txt(value, 36);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new Fail(400, `${what} no es válida.`);
  return id.toLowerCase();
};
const instant = (value: unknown) => {
  const at = txt(value, 40);
  if (!Number.isFinite(Date.parse(at))) throw new Fail(400, 'Actualiza la lista antes de continuar.');
  return at;
};

async function inventoryMap() {
  const rows = await db('haki_inventory?select=product_code,size,quantity');
  const out: Record<string, Record<string, number>> = {};
  for (const row of rows || []) {
    const code = String(row.product_code || '').toUpperCase();
    if (!code) continue;
    out[code] ??= { S: 0, M: 0, L: 0, XL: 0 };
    out[code][row.size] = Number(row.quantity) || 0;
  }
  return out;
}
async function meta(key: string) {
  const rows = await db(`haki_meta?key=eq.${encodeURIComponent(key)}&select=value,updated_at`);
  return rows?.[0] || null;
}

/** Each operator receives only what their account may see. */
async function snapshot(session: string) {
  const { permissions } = await rpc('haki_session_info', { p_session: session });
  const can = (p: string) => permissions.includes(p);
  const [sales, expenses, inventory, catalog, extras] = await Promise.all([
    can('ventas.ver') ? db('haki_sales?select=id,payload,archived_at&order=created_at.asc') : [],
    can('gastos.ver') ? db('haki_expenses?select=payload&order=expense_date.desc') : [],
    inventoryMap(),
    meta('catalog_v1'),
    meta('admin_extras_v1'),
  ]);
  const shared = { ...(extras?.value || {}) };
  delete shared.members; // the old pretended team
  if (!can('ventas.ver')) { delete shared.blacklist; delete shared.discountCodes; }
  return {
    sales: (sales || []).map((r: any) => ({ ...(r.payload || {}), id: r.id, archivedAt: r.archived_at || null })),
    expenses: (expenses || []).map((r: any) => r.payload),
    inventory,
    catalog: { config: catalog?.value?.config || {}, products: catalog?.value?.products || [], version: catalog?.value?.versionToken || '' },
    extras: { value: shared, updatedAt: extras?.updated_at || '' },
  };
}

/** The server decides bucket, folder and name; the request only brings the image. */
async function upload(session: string, body: any, kind: 'paquete' | 'catalogo') {
  await limit(`subir:${session.slice(0, 32)}`, 40, 600, 'Espera unos minutos antes de subir más fotos.');
  const { permissions } = await rpc('haki_session_info', { p_session: session });
  const needed = kind === 'paquete' ? ['ventas.editar', 'ventas.estado'] : ['catalogo.editar', 'tienda.editar'];
  if (!needed.some(p => permissions.includes(p))) throw new Fail(403, 'Tu cuenta no tiene permiso para subir esta foto.');
  const bytes = decodeBase64(body?.base64);
  if (!bytes) throw new Fail(400, 'La imagen no es válida o supera 4 MB.');
  const image = cleanImage(bytes);
  if (!image) throw new Fail(400, 'El archivo no es una imagen válida (JPG, PNG o WebP).');
  const name = `${Date.now()}-${crypto.randomUUID()}.${image.ext}`;
  const path = kind === 'paquete' ? `paquetes/${name}` : `catalog/${name}`;
  if (kind === 'paquete') await rpc('haki_photo_register', { p_session: session, p_path: path });
  else await rpc('haki_authorize_action', { p_session: session, p_permission: null, p_reauth: false, p_action: 'imagen.subir', p_target: path });
  const bucket = kind === 'paquete' ? PRIVATE_BUCKET : PUBLIC_BUCKET;
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`, {
    method: 'POST',
    headers: serviceHeaders({ 'content-type': image.mime, 'x-upsert': 'false' }),
    body: image.bytes as BodyInit,
    signal: AbortSignal.timeout(STORAGE_TIMEOUT),
  });
  if (!response.ok) throw new Error(`storage ${response.status}`);
  return { ok: true, ref: kind === 'paquete' ? `private:${path}` : `${SUPABASE_URL}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}` };
}

/** A two-minute link, only after checking the photo belongs to that order. */
async function photoUrl(session: string, body: any) {
  await limit(`fotos:${session.slice(0, 32)}`, 200, 600, 'Espera unos minutos antes de abrir más fotos.');
  const path = txt(body?.ref, 220).replace(/^private:/, '');
  if (!/^paquetes\/[A-Za-z0-9._-]{1,200}$/.test(path) || path.includes('..')) throw new Fail(400, 'Foto no válida.');
  const sale = body?.orderId ? uuid(body.orderId) : null;
  if ((await rpc('haki_photo_authorize', { p_session: session, p_path: path, p_sale: sale })) !== true) throw new Fail(404, 'No se encontró la foto de ese pedido.');
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${PRIVATE_BUCKET}/${path}`, {
    method: 'POST',
    headers: serviceHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ expiresIn: 120 }),
    signal: AbortSignal.timeout(STORAGE_TIMEOUT),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !/^\/object\/sign\//.test(String(data?.signedURL))) throw new Error(`storage ${response.status}`);
  return { url: `${SUPABASE_URL}/storage/v1${data.signedURL}` };
}

const codeKey = (value: unknown) => txt(value, 60).normalize('NFKC').replace(/\s+/g, '').toUpperCase();
/** For the store: one code, yes or no. Only through HAKI's site and limited. */
async function checkDiscountCode(request: Request, body: any) {
  if (!(await isProxy(request))) throw new Fail(401, 'No autorizado.');
  await limit(`codigo-ip:${await ipKey(request)}`, 20, 60, 'Espera un momento antes de probar otro código.');
  await limit('codigo-total', 600, 60, 'Espera un momento antes de probar otro código.');
  const wanted = codeKey(body?.code);
  if (!/^[A-Z0-9_-]{2,30}$/.test(wanted)) return { valid: false };
  const extras = await meta('admin_extras_v1');
  const list = Array.isArray(extras?.value?.discountCodes) ? extras.value.discountCodes : [];
  return list.some((c: any) => c?.active === true && codeKey(c?.code) === wanted) ? { valid: true, code: wanted } : { valid: false };
}

const MAX_BODY: Record<string, number> = { upload: 5_900_000, 'upload-package': 5_900_000, 'upload-catalog': 5_900_000, catalog: 1_500_000, 'store-config': 250_000, extras: 600_000 };

serve('haki-admin-v2', async request => {
  const mode = new URL(request.url).searchParams.get('mode') || '';
  const method = request.method;
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new Fail(405, 'Método no permitido.');
  if (method === 'POST' && mode === 'discount-code') {
    if (!(await isProxy(request))) throw new Fail(401, 'No autorizado.');
    return json(await checkDiscountCode(request, await readJson(request, 1024)));
  }
  const session = await requireSession(request);
  if (method === 'GET') {
    if (mode !== 'snapshot') throw new Fail(404, 'Acción no reconocida.');
    await limit(`leer:${session.slice(0, 32)}`, 120, 60, 'Espera un momento y vuelve a intentarlo.');
    return json(await snapshot(session));
  }
  await limit(`guardar:${session.slice(0, 32)}`, 240, 60, 'Espera un momento y vuelve a intentarlo.');
  const body = await readJson(request, MAX_BODY[mode] ?? 64 * 1024);

  if (mode === 'sale' && (method === 'POST' || method === 'PUT')) {
    const sale = await rpc('haki_sale_save', {
      p_session: session, p_sale: body.sale ?? {}, p_create: method === 'POST', p_expected: method === 'PUT' ? txt(body.expectedUpdatedAt, 40) : null,
    });
    return json({ ok: true, sale, inventory: await inventoryMap() }, method === 'POST' ? 201 : 200);
  }
  if (method === 'POST' && mode === 'archive') {
    const sale = await rpc('haki_sale_archive', { p_session: session, p_id: uuid(body.id), p_expected: txt(body.expectedUpdatedAt, 40) });
    return json({ ok: true, archivedAt: sale?.archivedAt, inventory: await inventoryMap() });
  }
  if (method === 'POST' && mode === 'restore') {
    const sale = await rpc('haki_sale_restore', { p_session: session, p_id: uuid(body.id), p_archived_at: instant(body.archivedAt) });
    return json({ ok: true, sale, inventory: await inventoryMap() });
  }
  if (method === 'POST' && mode === 'purge') {
    await rpc('haki_sale_purge', { p_session: session, p_id: uuid(body.id), p_archived_at: instant(body.archivedAt) });
    return json({ ok: true });
  }
  if (mode === 'expense' && (method === 'POST' || method === 'PUT')) {
    const expense = await rpc('haki_expense_save', {
      p_session: session, p_expense: body.expense ?? {}, p_create: method === 'POST', p_expected: method === 'PUT' ? txt(body.expectedUpdatedAt, 40) : null,
    });
    return json({ ok: true, expense }, method === 'POST' ? 201 : 200);
  }
  if (mode === 'expense' && method === 'DELETE') {
    await rpc('haki_expense_delete', { p_session: session, p_id: uuid(body.id, 'El gasto'), p_expected: txt(body.expectedUpdatedAt, 40) });
    return json({ ok: true });
  }
  if (method === 'PUT' && mode === 'catalog') {
    const saved = await rpc('haki_catalog_save', { p_session: session, p_products: Array.isArray(body.products) ? body.products : [], p_expected: txt(body.expectedVersion, 120) });
    return json({ ok: true, products: saved?.products || [], version: saved?.versionToken || '', inventory: await inventoryMap() });
  }
  if (method === 'PUT' && mode === 'store-config') {
    const patch = body.config;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Fail(400, 'No hay cambios para guardar.');
    const { config, bad } = cleanPatch(patch);
    if (bad) throw new Fail(400, `El ajuste "${bad.replace(/[^\w-]/g, '')}" no es válido.`);
    const saved = await rpc('haki_store_config_save', { p_session: session, p_patch: config, p_expected: txt(body.expectedVersion, 120) });
    return json({ ok: true, config: saved?.config || {}, version: saved?.versionToken || '' });
  }
  if (method === 'PUT' && mode === 'inventory') {
    const stock: Record<string, number> = {}, expected: Record<string, number> = {};
    for (const size of SIZES) {
      stock[size] = Number(body.stock?.[size]);
      expected[size] = Number(body.expectedStock?.[size] ?? NaN);
      if (!Number.isInteger(stock[size]) || stock[size] < 0 || stock[size] > 99999) throw new Fail(400, 'Las cantidades deben ser números enteros de cero o más.');
      if (!Number.isInteger(expected[size])) throw new Fail(400, 'Recarga el inventario antes de guardar.');
    }
    await rpc('haki_inventory_save', { p_session: session, p_code: txt(body.productCode, 80), p_product_id: Number.isSafeInteger(body.productId) ? body.productId : null, p_stock: stock, p_expected: expected });
    return json({ ok: true, inventory: await inventoryMap() });
  }
  if (method === 'POST' && mode === 'upload-package') return json(await upload(session, body, 'paquete'), 201);
  if (method === 'POST' && mode === 'upload-catalog') return json(await upload(session, body, 'catalogo'), 201);
  if (method === 'POST' && mode === 'photo') return json(await photoUrl(session, body));
  if (method === 'PUT' && mode === 'extras') {
    const saved = await rpc('haki_extras_save', { p_session: session, p_value: body.value ?? {}, p_expected: instant(body.expectedUpdatedAt) });
    return json({ ok: true, updatedAt: saved?.updatedAt || '' });
  }
  throw new Fail(404, 'Acción no reconocida.');
});
