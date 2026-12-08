import { clearSession, edge, Fail, handle, json, readJson, requirePanel, sessionToken, setSession } from './_shared.mjs';

// Acceso de HAKI Admin. El token de sesión vive solo en la cookie HttpOnly:
// nunca llega al JavaScript de la página.
// 'mfa' queda mientras haya un haki-auth anterior que todavía pida el código al entrar.
const PUBLIC = new Set(['login', 'mfa', 'alta', 'alta-confirmar']);
const PRIVATE = new Set(['reauth', 'password', 'accounts', 'account-create', 'account-update', 'account-invite', 'sessions-close', 'audit', 'export']);

export default handle('auth', async (request, context) => {
  const call = (mode, options = {}) => edge('haki-auth', mode, { request, context, max: 500_000, ...options });
  const session = sessionToken(request);

  if (request.method === 'GET') {
    // La vista previa de la tienda pregunta solo si hay sesión.
    const panel = request.headers.get('x-haki-panel') === '1';
    if (!session) return json({ authenticated: false });
    const { status, data } = await call('session', { session });
    // Al abrir el panel la cookie se renueva otros 90 días.
    if (status === 200) return json({ authenticated: true, ...(panel ? { session: data.session } : {}) }, 200, panel ? { 'set-cookie': setSession(session) } : {});
    if (status === 401) return json({ authenticated: false }, 200, { 'set-cookie': clearSession() });
    throw new Fail(503, 'No se pudo revisar la sesión.');
  }
  if (request.method !== 'POST') throw new Fail(405, 'Método no permitido.');
  requirePanel(request);
  const mode = new URL(request.url).searchParams.get('mode') || '';
  const body = await readJson(request, 8 * 1024);

  if (mode === 'logout') {
    // Se cierra en el servidor. Si este no responde, la cookie se conserva para
    // poder repetirlo: no se da por cerrada una sesión que sigue viva.
    const closed = !session || (await call('logout', { method: 'POST', body: {}, session }).then(r => r.status === 200, () => false));
    if (!closed) throw new Fail(503, 'No se pudo cerrar la sesión en el servidor. Inténtalo otra vez.');
    return json({ ok: true }, 200, { 'set-cookie': clearSession() });
  }
  if (PUBLIC.has(mode)) {
    const { status, data } = await call(mode, { method: 'POST', body });
    if (status >= 400) return json({ error: data.error || 'No se pudo iniciar sesión.', ...(data.code ? { code: data.code } : {}) }, status);
    const { token, ...rest } = data;
    return json(rest, 200, token ? { 'set-cookie': setSession(token) } : {});
  }
  if (!PRIVATE.has(mode)) throw new Fail(404, 'Acción no reconocida.');
  if (!session) throw new Fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  const { status, data } = await call(mode, { method: 'POST', body, session });
  return json(data, status, status === 401 ? { 'set-cookie': clearSession() } : {});
});
