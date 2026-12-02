import { clearSession, edge, Fail, handle, json, readBody, requirePanel, sessionToken } from './_shared.mjs';

// Puerta única de HAKI Admin hacia sus datos: mismo origen, cookie HttpOnly y
// solo estas acciones. La sesión y los permisos los decide Supabase.
const SMALL = 64 * 1024;
const ACTIONS = {
  'GET snapshot': 0, 'POST sale': SMALL, 'PUT sale': SMALL, 'POST archive': SMALL, 'POST restore': SMALL, 'POST purge': SMALL,
  'POST expense': SMALL, 'PUT expense': SMALL, 'DELETE expense': SMALL, 'PUT inventory': SMALL, 'POST photo': SMALL,
  'PUT catalog': 1_500_000, 'PUT store-config': 250_000, 'PUT extras': 600_000,
  'POST upload-package': 5_900_000, 'POST upload-catalog': 5_900_000,
};

export default handle('panel', async (request, context) => {
  const mode = new URL(request.url).searchParams.get('mode') || '';
  const action = `${request.method} ${mode}`;
  if (!Object.hasOwn(ACTIONS, action)) throw new Fail(404, 'Acción no reconocida.');
  requirePanel(request);
  const session = sessionToken(request);
  if (!session) throw new Fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  let body;
  if (request.method !== 'GET') {
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) throw new Fail(415, 'Formato no permitido.');
    body = await readBody(request, ACTIONS[action]);
  }
  const { status, data } = await edge('haki-admin-v2', mode, { method: request.method, body, request, context, session, timeout: mode.startsWith('upload') ? 25000 : 9500 });
  return json(data, status, status === 401 ? { 'set-cookie': clearSession() } : {});
});
