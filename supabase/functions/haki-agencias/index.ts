// Pedidos Express agencies and fixed points, copied once a day from the
// carrier's public coverage page.
//   GET  -> the saved list (public information, no login).
//   POST -> asks for a refresh; only the daily scheduler (pg_cron), which brings
//           HAKI_CRON_SECRET. The page is also read at most every 20 hours.
// If the page is down or changes shape, the last good list is kept.
import { db as request, Fail, json, readText, requiredSecret, sameSecret, serve } from '../_shared/core.ts';

const SITE = 'https://pedidosexpress.com.sv';
const ROW = 'haki_agencies?carrier=eq.pedidos-express';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type',
  'access-control-allow-methods': 'GET,OPTIONS',
  'cross-origin-resource-policy': 'cross-origin',
};
const db = (path: string, options: RequestInit = {}) => request(path, options);

// The site writes some names in capitals or without accents.
const RENAME: Record<string, string> = {
  COLON: 'Santa Ana Colón', MEJICANOS: 'Mejicanos', 'SAN MIGUEL CENTRO': 'San Miguel Centro',
};
const ACCENTS: Record<string, string> = {
  Turin: 'Turín', Metapan: 'Metapán', Galan: 'Galán', Metalio: 'Metalío', Juayua: 'Juayúa',
  Salcoatitan: 'Salcoatitán', Julian: 'Julián', Cuscatlan: 'Cuscatlán', Via: 'Vía', Matias: 'Matías',
  Martin: 'Martín', Tomas: 'Tomás', Bartolome: 'Bartolomé', Perulapia: 'Perulapía',
  Perulapan: 'Perulapán', Sebastian: 'Sebastián', Berlin: 'Berlín', Maria: 'María', Alegria: 'Alegría',
  Concepcion: 'Concepción', Ereguayquin: 'Ereguayquín', Jucuaran: 'Jucuarán', Ozatlan: 'Ozatlán',
  Tecapan: 'Tecapán', Comacaran: 'Comacarán', Eden: 'Edén', Simon: 'Simón', Perquin: 'Perquín',
  Anamoros: 'Anamorós', Bolivar: 'Bolívar', Intipuca: 'Intipucá', Poloros: 'Polorós', Desvio: 'Desvío',
};
function cleanName(raw: unknown) {
  const name = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return RENAME[name] ?? name.split(' ').map(word => ACCENTS[word] ?? word).join(' ');
}

function parse(html: string) {
  const match = html.match(/<script id="covData" type="application\/json">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('La página cambió: no trae la lista.');
  const items: { name: string; department: string; kind: 'agencia' | 'punto'; image: string }[] = [];
  for (const group of Object.values(JSON.parse(match[1])) as any[]) {
    const department = String(group?.name ?? '').trim().slice(0, 40);
    // Each department's main agency comes apart, as its "capital".
    const entries = [group?.capital && { ...group.capital, type: 'sede' }, ...(Array.isArray(group?.items) ? group.items : [])];
    for (const entry of entries) {
      const name = cleanName(entry?.name);
      const image = String(entry?.image ?? '');
      if (!name || !department || items.some(i => i.name === name && i.department === department)) continue;
      items.push({
        name, department,
        kind: entry.type === 'sede' ? 'agencia' : 'punto',
        image: /^uploads\/[\w./-]+(\?v=\d+)?$/.test(image) ? `${SITE}/${image}` : '',
      });
    }
  }
  return items;
}

async function refresh() {
  const now = new Date();
  const limit = new Date(now.getTime() - 20 * 3600_000).toISOString();
  // Atomic claim: only one caller per window gets the row back.
  const claimed = await db(`${ROW}&attempted_at=lt.${encodeURIComponent(limit)}`, {
    method: 'PATCH', body: JSON.stringify({ attempted_at: now.toISOString() }),
  });
  if (!claimed.length) return { refreshed: false };
  try {
    const response = await fetch(`${SITE}/cobertura.php`, {
      headers: { 'user-agent': 'agency-list-sync/1.0 (once a day)' },
      signal: AbortSignal.timeout(20_000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`El sitio respondió ${response.status}.`);
    const items = parse(await readText(response, 5_000_000));
    const before = (claimed[0].items ?? []).length;
    // A list suddenly much shorter means the page broke, not that they closed.
    if (items.length < Math.max(100, before * 0.7)) throw new Error(`Solo llegaron ${items.length} puntos; se conserva la lista anterior.`);
    await db(ROW, { method: 'PATCH', body: JSON.stringify({ items, refreshed_at: now.toISOString(), last_error: null }) });
    return { refreshed: true, count: items.length };
  } catch (error) {
    await db(ROW, { method: 'PATCH', body: JSON.stringify({ last_error: String((error as Error)?.message ?? error).slice(0, 300) }) });
    return { refreshed: false };
  }
}

serve('haki-agencias', async req => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method === 'POST') {
    if (!(await sameSecret(req.headers.get('x-haki-cron-secret') || '', requiredSecret('HAKI_CRON_SECRET')))) throw new Fail(401, 'No autorizado.');
    return json(await refresh());
  }
  if (req.method !== 'GET') throw new Fail(405, 'Método no permitido.');
  const [row] = await db(`${ROW}&select=items,refreshed_at`);
  return json({ items: row?.items ?? [], refreshedAt: row?.refreshed_at ?? null }, 200, { ...CORS, 'cache-control': 'public, max-age=3600' });
}, { 'access-control-allow-origin': '*' });
