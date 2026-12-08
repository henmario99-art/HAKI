// Las funciones de Netlify REALES contra las de Supabase REALES, todo local.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { levantar, altaPropietario, totp, olvidarPaso, CLAVE_PRUEBA, SECRETO_PROXY } from './servidor.mjs';
import { venta } from './entorno.mjs';

let s, duena, fn;
const O = 'https://panel.test';
before(async () => {
  s = await levantar();
  duena = await altaPropietario(s);
  process.env.HAKI_EDGE_URL = `http://127.0.0.1:${s.apiPort}/functions/v1`;
  process.env.HAKI_PROXY_SECRET = SECRETO_PROXY;
  fn = Object.fromEntries(await Promise.all(['auth', 'panel', 'discount-code', 'public-catalog', 'catalog-image'].map(async n => [n, (await import(`../netlify/functions/${n}.mjs`)).default])));
});
after(() => s?.cerrar());
const llamar = async (name, query, { method = 'POST', body, cookie, headers = {}, raw } = {}) => {
  const r = await fn[name](new Request(`${O}/.netlify/functions/${name}${query}`, {
    method, headers: { 'x-haki-panel': '1', origin: O, 'sec-fetch-site': 'same-origin', ...(method === 'GET' ? {} : { 'content-type': 'application/json' }), ...(cookie ? { cookie } : {}), ...headers },
    body: method === 'GET' ? undefined : raw ?? JSON.stringify(body ?? {}),
  }), { ip: '203.0.113.9' });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, text, headers: r.headers, cookies: r.headers.getSetCookie() };
};
const entrar = async () => {
  await s.db.q('delete from haki_rate_limits');
  await olvidarPaso(s, duena.email);
  return llamar('auth', '?mode=login', { body: { email: duena.email, password: CLAVE_PRUEBA } });
};

test('HALLAZGO 1: el token vive solo en una cookie __Host- HttpOnly Secure SameSite=Strict', async () => {
  const r = await entrar();
  assert.equal(r.status, 200, r.text);
  assert.equal(r.cookies.length, 1);
  assert.match(r.cookies[0], /^__Host-haki_admin=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=7776000$/);
  const token = r.cookies[0].split(/[=;]/)[1];
  assert.ok(!r.text.includes(token) && !/"token"/.test(r.text), 'nunca en el cuerpo');
  const cookie = `__Host-haki_admin=${token}`;
  const abierta = await llamar('auth', '', { method: 'GET', cookie });
  assert.equal(abierta.data.session.role, 'propietario');
  assert.deepEqual(abierta.cookies, [r.cookies[0]], 'abrir el panel renueva la cookie 90 días');
  assert.equal((await llamar('panel', '?mode=snapshot', { method: 'GET', cookie })).status, 200);
  const sal = await llamar('auth', '?mode=logout', { cookie });
  assert.equal(sal.status, 200);
  assert.ok(sal.cookies.every(c => /Max-Age=0/.test(c)));
  const otra = await llamar('panel', '?mode=snapshot', { method: 'GET', cookie });
  assert.equal(otra.status, 401, 'la cookie copiada ya no sirve');
  assert.ok(otra.cookies.length, 'y se borra del navegador');
});

test('si el servidor no responde, "Cerrar sesión" no miente', async () => {
  const cookie = (await entrar()).cookies[0].split(';')[0];
  s.registro.fallarBase = true;
  const r = await llamar('auth', '?mode=logout', { cookie });
  s.registro.fallarBase = false;
  assert.equal(r.status, 503);
  assert.equal(r.cookies.length, 0, 'la cookie se conserva para reintentar');
  assert.equal((await llamar('auth', '?mode=logout', { cookie })).status, 200);
});

test('otro sitio no puede usar la cookie (CSRF) y la ruta es solo del panel', async () => {
  const cookie = (await entrar()).cookies[0].split(';')[0];
  for (const headers of [{ origin: 'https://malo.test' }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'x-haki-panel': '' }]) {
    assert.equal((await llamar('panel', '?mode=sale', { cookie, headers, body: { sale: venta() } })).status, 403, JSON.stringify(headers));
    assert.equal((await llamar('panel', '?mode=snapshot', { method: 'GET', cookie, headers })).status, 403);
    assert.equal((await llamar('auth', '?mode=logout', { cookie, headers })).status, 403);
  }
  assert.equal((await llamar('panel', '?mode=sale', { cookie, headers: { 'content-type': 'text/plain' }, raw: '{}' })).status, 415);
  // Cuando el panel tenga su propio dominio, la tienda deja de aceptar el panel.
  process.env.HAKI_PANEL_ORIGIN = 'https://haki-panel.test';
  assert.equal((await llamar('panel', '?mode=snapshot', { method: 'GET', cookie })).status, 403);
  assert.equal((await llamar('auth', '?mode=login', { body: { email: 'a@b.test', password: 'x' } })).status, 403);
  delete process.env.HAKI_PANEL_ORIGIN;
});

test('solo acciones conocidas, con sesión y con límite de tamaño', async () => {
  const cookie = (await entrar()).cookies[0].split(';')[0];
  for (const [q, o] of [['?mode=discount-code', {}], ['?mode=__proto__', {}], ['?mode=photo-x', {}], ['?mode=sale', { method: 'GET' }]]) assert.equal((await llamar('panel', q, { cookie, ...o })).status, 404, q);
  assert.equal((await llamar('panel', '?mode=snapshot', { method: 'GET' })).status, 401);
  assert.equal((await llamar('panel', '?mode=sale', { cookie, raw: JSON.stringify({ x: 'x'.repeat(70_000) }) })).status, 413);
  assert.equal((await llamar('panel', '?mode=upload-package', { cookie, raw: 'x'.repeat(6_000_000) })).status, 413);
  assert.equal((await llamar('auth', '?mode=login', { raw: 'x'.repeat(9000) })).status, 413);
  assert.equal((await llamar('discount-code', '', { raw: 'x'.repeat(2000) })).status, 413);
  const g = await fn.panel(new Request(`${O}/.netlify/functions/panel?mode=sale`, { method: 'POST', headers: { 'x-haki-panel': '1', origin: O, 'content-type': 'application/json', cookie }, duplex: 'half', body: new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(16384)); } }) }), {});
  assert.equal(g.status, 413, 'sin content-length también se corta');
});

test('intentos de acceso limitados a través del sitio', async () => {
  await s.db.q('delete from haki_rate_limits');
  const r = [];
  for (let i = 0; i < 7; i++) r.push((await llamar('auth', '?mode=login', { body: { email: duena.email, password: 'mala-mala-mala' } })).status);
  assert.deepEqual(r, [401, 401, 401, 401, 401, 429, 429]);
  await s.db.q('delete from haki_rate_limits');
});

test('cabeceras de las funciones', async () => {
  for (const r of [await llamar('auth', '', { method: 'GET' }), await llamar('panel', '?mode=snapshot', { method: 'GET' }), await llamar('public-catalog', '', { method: 'GET' }), await llamar('discount-code', '', { body: { code: 'CREADOR10' } })]) {
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex');
  }
  assert.match((await llamar('auth', '', { method: 'GET' })).headers.get('cache-control'), /no-store/);
});

test('sin secretos o con Supabase caído: error genérico, nunca acceso', async () => {
  const guardado = process.env.HAKI_PROXY_SECRET;
  process.env.HAKI_PROXY_SECRET = '';
  assert.equal((await llamar('auth', '?mode=login', { body: { email: 'a@b.test', password: 'x' } })).status, 503);
  process.env.HAKI_PROXY_SECRET = guardado;
  const url = process.env.HAKI_EDGE_URL;
  process.env.HAKI_EDGE_URL = 'http://127.0.0.1:9';
  const r = await llamar('public-catalog', '', { method: 'GET' });
  assert.equal(r.status, 503);
  assert.ok(!/127\.0\.0\.1|ECONN|fetch/.test(r.text));
  process.env.HAKI_EDGE_URL = url;
});

test('catálogo público y descuento siguen funcionando para la tienda', async () => {
  const c = await llamar('public-catalog', '', { method: 'GET', headers: { 'x-haki-panel': '' } });
  assert.equal(c.status, 200);
  assert.deepEqual(Object.keys(c.data).sort(), ['config', 'products', 'version']);
  assert.ok(!/NO-DEBE-SALIR|Borrador|PRU-03/.test(c.text));
  assert.match(c.headers.get('netlify-cdn-cache-control'), /max-age=15/);
  assert.deepEqual((await llamar('discount-code', '', { headers: { 'x-haki-panel': '' }, body: { code: 'creador10' } })).data, { valid: true, code: 'CREADOR10' });
  assert.equal((await llamar('catalog-image', '?path=../../x', { method: 'GET' })).status, 404);
});
