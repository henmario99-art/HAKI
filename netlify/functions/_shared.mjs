// Lo común de las funciones del sitio: cabeceras, límites, la cookie de sesión y
// la llamada servidor a servidor a Supabase. Aquí no hay contraseñas ni usuarios.
const EDGE = 'https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1';
export const COOKIE = '__Host-haki_admin';

const SECURITY = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};
export function json(data, status = 200, headers = {}) {
  const response = new Response(JSON.stringify(data), { status, headers: { ...SECURITY } });
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) value.forEach(v => response.headers.append(key, v));
    else response.headers.set(key, value);
  }
  return response;
}
export class Fail extends Error {
  constructor(status, message, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export function handle(name, handler) {
  return async (request, context) => {
    try {
      return await handler(request, context);
    } catch (error) {
      if (error instanceof Fail) return json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, error.status);
      const ref = crypto.randomUUID().slice(0, 8);
      // Solo el tipo de error: ni cuerpos, ni tokens, ni datos de compradores.
      console.error(JSON.stringify({ fn: name, ref, kind: error?.name || 'error' }));
      return json({ error: `No se pudo completar. Inténtalo de nuevo. (Ref. ${ref})` }, 503);
    }
  };
}

/** Lee como máximo `max` bytes y corta en cuanto se pasa, antes de interpretar. */
export async function readBody(source, max) {
  if (Number(source.headers.get('content-length') || 0) > max) throw new Fail(413, 'Los datos son demasiado grandes.');
  const reader = source.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      throw new Fail(413, 'Los datos son demasiado grandes.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
export async function readJson(request, max) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) throw new Fail(415, 'Formato no permitido.');
  const text = await readBody(request, max);
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw 0;
    return value;
  } catch {
    throw new Fail(400, 'Los datos no son válidos.');
  }
}

/** El panel se abre solo desde su propio origen. Vacío = el mismo sitio.
 * HAKI_PANEL_ORIGIN lo fija cuando el panel viva en su propio dominio. */
export function requirePanel(request) {
  const url = new URL(request.url);
  const allowed = process.env.HAKI_PANEL_ORIGIN || url.origin;
  if (url.origin !== allowed) throw new Fail(403, 'No autorizado.');
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (request.headers.get('x-haki-panel') !== '1' || (origin && origin !== allowed) || (site && site !== 'same-origin')) throw new Fail(403, 'No autorizado.');
}

export function sessionToken(request) {
  for (const pair of (request.headers.get('cookie') || '').split(';')) {
    const at = pair.indexOf('=');
    if (at > 0 && pair.slice(0, at).trim() === COOKIE) {
      const value = pair.slice(at + 1).trim();
      return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : '';
    }
  }
  return '';
}
const ATTRIBUTES = 'Path=/; HttpOnly; Secure; SameSite=Strict';
/** 90 días, renovada cada vez que se abre el panel (como la sesión en el servidor). */
export const setSession = token => `${COOKIE}=${token}; ${ATTRIBUTES}; Max-Age=7776000`;
/** Borra también la cookie del acceso anterior. */
export const clearSession = () => [`${COOKIE}=; ${ATTRIBUTES}; Max-Age=0`, `haki_admin=; ${ATTRIBUTES}; Max-Age=0`];

/** Llama a Supabase con el secreto entre servidores. Falla cerrado sin él. */
export async function edge(fn, mode, { method = 'GET', body, request, context, session = '', timeout = 9000, max = 6_000_000, secret = true } = {}) {
  const proxy = process.env.HAKI_PROXY_SECRET || '';
  if (secret && proxy.length < 32) throw new Fail(503, 'El servicio aún no está configurado.');
  const ip = context?.ip || request?.headers.get('x-nf-client-connection-ip') || '';
  const response = await fetch(`${process.env.HAKI_EDGE_URL || EDGE}/${fn}?mode=${encodeURIComponent(mode)}`, {
    method,
    headers: {
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(secret ? { 'x-haki-proxy': proxy, 'x-haki-client-ip': String(ip).slice(0, 64) } : {}),
      ...(session ? { 'x-haki-session': session } : {}),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    redirect: 'error',
  });
  let data = {};
  try {
    data = JSON.parse(await readBody(response, max));
  } catch (error) {
    if (error instanceof Fail) throw error;
  }
  return { status: response.status, data };
}
