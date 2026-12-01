// Public store API: the visible catalog and its availability per size. Every
// private mode of the previous panel (retired on 14/11/2026) is closed: it asks
// for the same central session as haki-admin-v2 and then answers 410.
import { db, Fail, json, requireSession, rpc, serve } from '../_shared/core.ts';
import { publicAvailability, publicCatalog } from '../_shared/catalogo.ts';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,OPTIONS',
  'cross-origin-resource-policy': 'cross-origin',
};
const FRESH = 5000; // sizes change within seconds: a short memory, never a long one

async function load() {
  const [rows, inventoryRows] = await Promise.all([
    db('haki_meta?key=eq.catalog_v1&select=value'),
    db('haki_inventory?select=product_code,size,quantity'),
  ]);
  const inventory: Record<string, Record<string, number>> = {};
  for (const row of inventoryRows || []) {
    const code = String(row.product_code || '').toUpperCase();
    if (code) (inventory[code] ??= { S: 0, M: 0, L: 0, XL: 0 })[row.size] = Number(row.quantity) || 0;
  }
  const record = rows?.[0]?.value || null;
  return {
    catalog: JSON.stringify(publicCatalog(record, inventory)),
    availability: JSON.stringify({ migrated: true, inventory: publicAvailability(record, inventory) }),
  };
}
let memory: { at: number; data: Promise<Awaited<ReturnType<typeof load>>> } | null = null;
/** However many requests arrive, one read of the database every few seconds. */
function current() {
  if (!memory || Date.now() - memory.at > FRESH) {
    const data = load();
    const entry = { at: Date.now(), data };
    memory = entry;
    data.catch(() => { if (memory === entry) memory = null; });
  }
  return memory.data;
}

const PER_MINUTE = 240; // per address and instance: whole offices share one
const seen = new Map<string, { start: number; hits: number }>();
function throttle(request: Request) {
  const ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'sin-ip';
  const now = Date.now();
  if (seen.size > 5000) for (const [key, value] of seen) if (now - value.start > 60000) seen.delete(key);
  if (seen.size > 20000) seen.clear();
  const entry = seen.get(ip);
  if (!entry || now - entry.start > 60000) seen.set(ip, { start: now, hits: 1 });
  else if (++entry.hits > PER_MINUTE) throw new Fail(429, 'Espera un momento y vuelve a intentarlo.');
}

serve('haki-operations', async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const mode = new URL(request.url).searchParams.get('mode') || '';
  if ((request.method === 'GET' || request.method === 'HEAD') && (mode === 'availability' || mode === 'public-catalog')) {
    throttle(request);
    const data = await current();
    const response = json(null, 200, CORS);
    return new Response(request.method === 'HEAD' ? null : mode === 'availability' ? data.availability : data.catalog, { headers: response.headers });
  }
  const session = await requireSession(request);
  const info = await rpc('haki_session_info', { p_session: session });
  if (request.method === 'GET' && mode === 'session') return json({ session: { accountId: info.accountId, role: info.role } });
  throw new Fail(410, 'Esta función se retiró. Usa HAKI Admin.');
}, { 'access-control-allow-origin': '*' });
