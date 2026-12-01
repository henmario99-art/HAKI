import { edge, Fail, handle, json } from './_shared.mjs';

export default handle('public-catalog', async (request, context) => {
  if (request.method !== 'GET') throw new Fail(405, 'Método no permitido.');
  // Datos públicos: no necesita el secreto entre servidores.
  const { status, data } = await edge('haki-operations', 'public-catalog', { request, context, secret: false, timeout: 7000, max: 2_000_000 });
  if (status !== 200 || !Array.isArray(data.products)) return json({ error: 'Catálogo no disponible.' }, 503);
  return json(
    { config: data.config || {}, products: data.products, version: data.version || '' },
    200,
    {
      'cache-control': 'no-store, max-age=0',
      'netlify-cdn-cache-control': 'public, durable, max-age=15, stale-while-revalidate=30',
      'x-haki-catalog-source': 'supabase-live',
    },
  );
});
