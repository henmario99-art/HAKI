import { edge, Fail, handle, json, readJson } from './_shared.mjs';

// Checks ONE "Código de descuento" for the cart (a valid code makes the
// encomienda shipping free). The list of codes never reaches the store: the
// server answers only for the code typed, and limits how many are tried.
export default handle('discount-code', async (request, context) => {
  if (request.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  const body = await readJson(request, 1024);
  const code = String(body.code ?? '').slice(0, 60).normalize('NFKC').replace(/\s+/g, '').toUpperCase().slice(0, 30);
  if (!/^[A-Z0-9_-]{2,30}$/.test(code)) return json({ valid: false });
  const { status, data } = await edge('haki-admin-v2', 'discount-code', { method: 'POST', body: { code }, request, context, timeout: 7000, max: 4096 });
  if (status === 429) return json({ error: 'Espera un momento antes de probar otro código.' }, 429, { 'retry-after': '60' });
  if (status !== 200) return json({ error: 'No se pudo revisar el código.' }, 503);
  return data?.valid === true ? json({ valid: true, code }) : json({ valid: false });
});
