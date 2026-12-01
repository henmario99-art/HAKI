// Shared by every HAKI edge function: limits, timeouts, errors without internal
// detail, the server-to-server secret and the revocable session.
const env = (name: string) => Deno.env.get(name) || '';
export const SUPABASE_URL = env('SUPABASE_URL');
const LEGACY_SERVICE_ROLE = env('SUPABASE_SERVICE_ROLE_KEY');
let modern = '';
try { modern = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || ''; } catch { /* none */ }
const SERVICE_KEY = modern || LEGACY_SERVICE_ROLE;

export const serviceHeaders = (extra: Record<string, string> = {}) => ({
  apikey: SERVICE_KEY,
  ...(LEGACY_SERVICE_ROLE ? { authorization: `Bearer ${LEGACY_SERVICE_ROLE}` } : {}),
  ...extra,
});

/** An answer the client may read as is (never database or Storage detail). */
export class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const BASE_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
};
export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, ...headers } });

/** Reads at most `max` bytes: stops the moment it goes over, before parsing. */
export async function readText(source: Request | Response, max: number): Promise<string> {
  if (Number(source.headers.get('content-length') || 0) > max) throw new Fail(413, 'Los datos son demasiado grandes.');
  const reader = source.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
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
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(all);
}
export async function readJson(request: Request, max = 64 * 1024): Promise<any> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) throw new Fail(415, 'Formato no permitido.');
  const text = await readText(request, max);
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw 0;
    return value;
  } catch {
    throw new Fail(400, 'Los datos no son válidos.');
  }
}

const DB_TIMEOUT = 8000;
/** Messages raised by HAKI's own SQL functions are written for the person. */
function databaseError(status: number, data: any): Error {
  const code = String(data?.code || '');
  const message = String(data?.message || '');
  const known: Record<string, number> = { HK400: 400, HK401: 401, HK403: 403, HK404: 404, HK409: 409, HK428: 403 };
  if (known[code]) return new Fail(known[code], message, code === 'HK428' ? 'reauth' : '');
  if (code === 'P0001') return new Fail(/cambi[oó]/i.test(message) ? 409 : 400, message.slice(0, 300));
  return new Error(`database ${status} ${code.replace(/[^A-Z0-9]/gi, '').slice(0, 12)}`);
}
export async function db(path: string, options: RequestInit = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: { ...serviceHeaders({ 'content-type': 'application/json', prefer: 'return=representation' }), ...(options.headers as Record<string, string> || {}) },
    signal: AbortSignal.timeout(DB_TIMEOUT),
  });
  const body = await response.text();
  let data: any = null;
  try { data = body ? JSON.parse(body) : null; } catch { /* not JSON */ }
  if (!response.ok) throw databaseError(response.status, data);
  return data;
}
export const rpc = (name: string, args: Record<string, unknown>) => db(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2, '0')).join('');
export const sha256 = async (value: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
export async function hmac(secret: string, value: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}
/** Compares digests, so the time never depends on where they differ. */
export async function sameSecret(a: string, b: string) {
  const [x, y] = await Promise.all([sha256(`c:${a}`), sha256(`c:${b}`)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}
export function requiredSecret(name: string, min = 32) {
  const value = env(name);
  if (value.length < min) throw new Fail(503, 'El servicio aún no está configurado.');
  return value;
}

/** Only HAKI's own site (Netlify functions) may call the private modes. */
export async function requireProxy(request: Request) {
  const expected = requiredSecret('HAKI_PROXY_SECRET');
  if (!(await sameSecret(request.headers.get('x-haki-proxy') || '', expected))) throw new Fail(401, 'No autorizado.');
}
export const isProxy = async (request: Request) => {
  const expected = env('HAKI_PROXY_SECRET');
  return expected.length >= 32 && sameSecret(request.headers.get('x-haki-proxy') || '', expected);
};
/** The browser's address: the site's when it forwards it, else the gateway's. */
export async function clientIp(request: Request) {
  const direct = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return ((await isProxy(request)) && request.headers.get('x-haki-client-ip')) || direct || 'sin-ip';
}
/** Addresses are never stored: only a keyed digest, for the limits. */
export const ipKey = async (request: Request) => (await hmac(requiredSecret('HAKI_SESSION_SECRET'), `ip:${await clientIp(request)}`)).slice(0, 24);

export const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** What the database knows of a session. Changing HAKI_SESSION_SECRET changes
 * every digest: all the sessions of both backends stop at once. */
export const sessionHash = (token: string) => hmac(requiredSecret('HAKI_SESSION_SECRET'), `session:${token}`);
export async function requireSession(request: Request): Promise<string> {
  await requireProxy(request);
  const token = request.headers.get('x-haki-session') || '';
  if (!TOKEN.test(token)) throw new Fail(401, 'Tu sesión terminó. Vuelve a iniciar sesión.');
  return sessionHash(token);
}

/** Counted in the database (one counter for every instance). If it cannot be
 * counted, the request does not go on. */
export async function limit(key: string, max: number, seconds: number, message = 'Demasiados intentos. Espera unos minutos.') {
  let allowed = false;
  try {
    allowed = (await rpc('haki_rate_hit', { p_key: key, p_limit: max, p_seconds: seconds })) === true;
  } catch (error) {
    console.error('limit', (error as Error).message);
    throw new Fail(503, 'El servicio no está disponible. Inténtalo de nuevo.');
  }
  if (!allowed) throw new Fail(429, message);
}

/** Runs a function: every failure answers without internal detail. The log
 * keeps a reference, never the body, tokens or buyers' data. */
export function serve(name: string, handler: (request: Request) => Promise<Response>, headers: Record<string, string> = {}) {
  Deno.serve(async request => {
    try {
      const response = await handler(request);
      for (const [key, value] of Object.entries(headers)) if (!response.headers.has(key)) response.headers.set(key, value);
      return response;
    } catch (error) {
      if (error instanceof Fail)
        return json({ error: error.message, ...(error.code ? { code: error.code } : {}) }, error.status, { ...headers, ...(error.status === 429 ? { 'retry-after': '60' } : {}) });
      const ref = crypto.randomUUID().slice(0, 8);
      const kind = (error as Error)?.name === 'TimeoutError' ? 'timeout' : String((error as Error)?.message || 'error').startsWith('database ') ? (error as Error).message : (error as Error)?.name || 'error';
      console.error(JSON.stringify({ fn: name, ref, mode: new URL(request.url).searchParams.get('mode')?.slice(0, 40) || '', kind }));
      return json({ error: `No se pudo completar. Inténtalo de nuevo. (Ref. ${ref})` }, 500, headers);
    }
  });
}
