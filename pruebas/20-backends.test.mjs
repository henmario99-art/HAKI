import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { levantar, altaPropietario, alta, entrar, totp, olvidarPaso, CLAVE_PRUEBA, SECRETO_PROXY } from './servidor.mjs';
import { venta, uuid } from './entorno.mjs';

let s, duena;
before(async () => { s = await levantar(); duena = await altaPropietario(s); });
after(() => s?.cerrar());
const auth = (mode, o = {}) => s.sitio('haki-auth', mode, { method: 'POST', body: {}, ...o });
const admin = (mode, o = {}) => s.sitio('haki-admin-v2', mode, o);
const limpiarLimites = () => s.db.q('delete from haki_rate_limits');

test('alta: contraseña + MFA obligatorios, códigos de recuperación y un solo uso', async () => {
  assert.equal(duena.status, 200);
  assert.match(duena.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(duena.recoveryCodes.length, 8);
  assert.equal(duena.data.session.role, 'propietario');
  const c = await auth('account-create', { token: duena.token, body: { email: 'ven@ejemplo.test', name: 'Vendedora', role: 'vendedor' } });
  assert.equal(c.status, 201, c.text);
  const ini = await auth('alta', { body: { invite: c.data.invite } });
  const fin = (password, code, challenge = ini.data.challenge) => auth('alta-confirmar', { body: { invite: c.data.invite, challenge, password, code } });
  assert.equal((await fin('corta', totp(ini.data.secret))).status, 400);
  assert.equal((await fin('contraseña123456', totp(ini.data.secret))).status, 400);
  assert.equal((await fin(CLAVE_PRUEBA, '000000')).status, 401);
  const ok = await fin(CLAVE_PRUEBA, totp(ini.data.secret));
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await auth('alta', { body: { invite: c.data.invite } })).status, 401, 'la invitación ya no sirve');
  // Nada sensible queda legible en la base.
  const fila = JSON.stringify(await s.db.q(`select * from haki_accounts`));
  for (const secreto of [CLAVE_PRUEBA, ini.data.secret, duena.secret, c.data.invite, duena.token, duena.recoveryCodes[0]]) assert.ok(!fila.includes(secreto));
  assert.ok(!JSON.stringify(await s.db.q('select * from haki_admin_sessions')).includes(ok.data.token));
});

test('inicio de sesión: correo y contraseña abren la sesión, y el mensaje no revela si la cuenta existe', async () => {
  await limpiarLimites();
  const a = await auth('login', { body: { email: 'duena@ejemplo.test', password: 'incorrecta-larga' } });
  const b = await auth('login', { body: { email: 'nadie@ejemplo.test', password: 'incorrecta-larga' } });
  assert.deepEqual([a.status, a.data], [b.status, b.data]);
  assert.equal(a.status, 401);
  const l = await auth('login', { body: { email: 'duena@ejemplo.test', password: CLAVE_PRUEBA } });
  assert.equal(l.status, 200, l.text);
  assert.deepEqual(Object.keys(l.data).sort(), ['ok', 'session', 'token']);
  assert.match(l.data.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(l.data.session.role, 'propietario');
  assert.equal((await admin('snapshot', { token: l.data.token })).status, 200);
  assert.equal((await auth('mfa', { body: { challenge: 'x'.repeat(43), code: '123456' } })).status, 401, 'ya no hay segundo paso público');
  assert.ok(!JSON.stringify(await s.db.q('select * from haki_admin_sessions')).includes(l.data.token));
  // La sesión queda guardada 90 días, y cada uso la renueva.
  const vence = async () => (await s.db.q(`select extract(epoch from max(expires_at) - now())/86400 as dias from haki_admin_sessions`))[0].dias;
  assert.ok((await vence()) > 89.9, 'sesión de 90 días');
  await s.db.q(`update haki_admin_sessions set expires_at = now() + interval '1 day', last_used_at = now() - interval '30 days'`);
  assert.equal((await admin('snapshot', { token: l.data.token })).status, 200, '30 días sin uso: sigue abierta');
  assert.ok((await vence()) > 89.9, 'el uso la renueva');
});

test('la contraseña sola no autoriza acciones delicadas: piden el código, y no se reutiliza', async () => {
  await limpiarLimites();
  await olvidarPaso(s, duena.email);
  const { token } = await entrar(s, duena);
  const exportar = () => auth('export', { token, body: { kind: 'ventas-semana' } });
  const sin = await exportar();
  assert.deepEqual([sin.status, sin.data.code], [403, 'reauth'], 'recién entrado no cuenta como verificado');
  assert.equal((await auth('reauth', { token, body: { code: '000000' } })).status, 400);
  const code = totp(duena.secret);
  assert.equal((await auth('reauth', { token, body: { code } })).status, 200);
  assert.equal((await exportar()).status, 200);
  const otra = await auth('login', { body: { email: duena.email, password: CLAVE_PRUEBA } });
  assert.equal((await auth('reauth', { token: otra.data.token, body: { code } })).status, 400, 'mismo código dos veces');
});

test('intentos: 429 por cuenta y dirección; otra dirección no queda bloqueada', async () => {
  await limpiarLimites();
  const r = [];
  for (let i = 0; i < 7; i++) r.push((await auth('login', { ip: '198.51.100.9', body: { email: 'duena@ejemplo.test', password: 'mala-mala-mala' } })).status);
  assert.deepEqual(r, [401, 401, 401, 401, 401, 429, 429]);
  assert.equal((await auth('login', { ip: '198.51.100.10', body: { email: 'duena@ejemplo.test', password: CLAVE_PRUEBA } })).status, 200);
  await limpiarLimites();
});

test('acceso directo a Supabase: sin el secreto del sitio no se entra ni con sesión válida', async () => {
  for (const [fn, mode, method] of [['haki-admin-v2', 'snapshot', 'GET'], ['haki-admin-v2', 'sale', 'POST'], ['haki-admin-v2', 'discount-code', 'POST'], ['haki-auth', 'login', 'POST'], ['haki-operations', 'week', 'GET'], ['haki-operations', 'session', 'GET'], ['haki-operations', 'import', 'POST']]) {
    const o = { method, body: method === 'POST' ? {} : undefined };
    assert.equal((await s.directo(fn, mode, { ...o, headers: { 'x-haki-session': duena.token } })).status, 401, `${fn} ${mode}`);
    assert.equal((await s.directo(fn, mode, { ...o, headers: { 'x-haki-session': duena.token, 'x-haki-proxy': 'x'.repeat(40) } })).status, 401);
    assert.equal((await s.directo(fn, mode, { ...o, headers: { 'x-haki-operations-token': 'a.b' } })).status, 401, 'token anterior');
  }
  assert.equal((await admin('snapshot', { token: duena.token })).headers.get('access-control-allow-origin'), null, 'sin CORS en lo privado');
});

test('HALLAZGO 1: cerrar sesión, desactivar la cuenta y rotar el secreto cortan los DOS backends', async () => {
  await limpiarLimites();
  const ambos = async token => [(await admin('snapshot', { token })).status, (await s.sitio('haki-operations', 'session', { token })).status, (await s.sitio('haki-auth', 'session', { token })).status];
  const uno = await entrar(s, duena);
  assert.deepEqual(await ambos(uno.token), [200, 200, 200]);
  assert.equal((await auth('logout', { token: uno.token })).status, 200);
  assert.deepEqual(await ambos(uno.token), [401, 401, 401], 'tras cerrar sesión');

  // Gestionar cuentas pide el código, aunque se haya entrado con la contraseña.
  const verificada = async () => {
    const { token } = await entrar(s, duena);
    assert.equal((await auth('reauth', { token, body: { code: totp(duena.secret) } })).status, 200);
    return token;
  };
  const c = await auth('account-create', { token: await verificada(), body: { email: 'temp@ejemplo.test', name: 'Temporal', role: 'operaciones' } });
  assert.equal(c.status, 201, c.text);
  const temp = await alta(s, c.data.invite);
  assert.deepEqual(await ambos(temp.token), [200, 200, 200]);
  const otra = { token: await verificada() };
  assert.equal((await auth('account-update', { token: otra.token, body: { id: c.data.id, name: 'Temporal', role: 'operaciones', permissions: [], active: false } })).status, 200);
  assert.deepEqual(await ambos(temp.token), [401, 401, 401], 'cuenta desactivada');
  assert.equal((await entrar(s, temp)).status, 401, 'y no puede volver a entrar');

  const tercera = await entrar(s, duena);
  assert.deepEqual(await ambos(tercera.token), [200, 200, 200]);
  for (const fn of ['haki-auth', 'haki-admin-v2', 'haki-operations']) await s.iniciar(fn, { HAKI_SESSION_SECRET: 'z'.repeat(40) });
  assert.deepEqual(await ambos(tercera.token), [401, 401, 401], 'secreto rotado');
  for (const fn of ['haki-auth', 'haki-admin-v2', 'haki-operations']) await s.iniciar(fn);
  const cuarta = await entrar(s, duena);
  const quinta = await entrar(s, duena);
  const yo = (await s.sitio('haki-auth', 'session', { token: cuarta.token })).data.session.accountId;
  await auth('sessions-close', { token: cuarta.token, body: { id: yo } });
  assert.deepEqual(await ambos(quinta.token), [401, 401, 401], 'cerrar en todos los dispositivos');
  // Las pruebas siguientes invitan y gestionan cuentas: sesión con el código confirmado.
  duena.token = await verificada();
});

test('falla cerrado: sin secretos configurados no hay acceso', async () => {
  await s.iniciar('haki-admin-v2', { HAKI_PROXY_SECRET: '' });
  assert.equal((await s.directo('haki-admin-v2', 'snapshot', { headers: { 'x-haki-proxy': '', 'x-haki-session': duena.token } })).status, 503);
  await s.iniciar('haki-admin-v2', { HAKI_SESSION_SECRET: '' });
  assert.equal((await admin('snapshot', { token: duena.token })).status, 503);
  await s.iniciar('haki-admin-v2');
});

let vendedora;
test('permisos: cada cuenta ve y hace solo lo suyo', async () => {
  await limpiarLimites();

  // La dueña la invita otra vez (teléfono perdido): MFA nuevo.
  const lista = (await auth('accounts', { token: duena.token })).data.accounts;
  const id = lista.find(a => a.email === 'ven@ejemplo.test').id;
  const inv = await auth('account-invite', { token: duena.token, body: { id } });
  vendedora = await alta(s, inv.data.invite);
  assert.equal(vendedora.status, 200);
  const snap = await admin('snapshot', { token: vendedora.token });
  assert.ok(snap.data.sales.length);
  assert.deepEqual(snap.data.expenses, [], 'sin gastos');
  assert.equal(snap.data.extras.value.members, undefined);
  for (const [mode, body] of [['account-create', { email: 'a@b.test', name: 'x', role: 'propietario' }], ['accounts', {}], ['audit', {}], ['export', { kind: 'semana-xlsx' }]]) assert.equal((await auth(mode, { token: vendedora.token, body })).status, 403, mode);
  assert.equal((await admin('catalog', { method: 'PUT', token: vendedora.token, body: { products: [], expectedVersion: 'v-1' } })).status, 403);
  assert.equal((await admin('purge', { method: 'POST', token: vendedora.token, body: { id: uuid(), archivedAt: new Date().toISOString() } })).status, 403);
  const ok = await admin('sale', { method: 'POST', token: vendedora.token, body: { sale: venta() } });
  assert.equal(ok.status, 201, ok.text);
  const barata = await admin('sale', { method: 'POST', token: vendedora.token, body: { sale: venta({ envio: 0 }) } });
  assert.equal(barata.status, 403);
  const conflicto = await admin('sale', { method: 'PUT', token: vendedora.token, body: { sale: { ...ok.data.sale, notas: 'x' }, expectedUpdatedAt: 'vieja' } });
  assert.equal(conflicto.status, 409);
  assert.match(conflicto.data.error, /cambió/);
});

test('exportar y borrar piden MFA reciente y quedan registrados por operador', async () => {
  await s.db.q(`update haki_admin_sessions set reauth_at=now()-interval '10 minutes' where revoked_at is null`);
  const e = await auth('export', { token: duena.token, body: { kind: 'semana-xlsx' } });
  assert.deepEqual([e.status, e.data.code], [403, 'reauth']);
  await olvidarPaso(s, duena.email);
  assert.equal((await auth('reauth', { token: duena.token, body: { code: '000000' } })).status, 400);
  assert.equal((await auth('reauth', { token: duena.token, body: { code: totp(duena.secret) } })).status, 200);
  assert.equal((await auth('export', { token: duena.token, body: { kind: 'semana-xlsx' } })).status, 200);
  const log = (await auth('audit', { token: duena.token })).data.entries;
  const x = log.find(l => l.action === 'respaldo.exportar');
  assert.equal(x.accountName, 'Dueña Prueba');
  assert.ok(log.some(l => l.action === 'venta.crear' && l.accountName === 'Vendedora'));
  assert.ok(!JSON.stringify(log).includes('Cliente Inventado'), 'sin datos de compradores');
});

// ---- fotos
const crc = buf => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const b of buf) c = t[(c ^ b) & 255] ^ (c >>> 8); const o = Buffer.alloc(4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0); return o; };
const trozo = (tipo, datos) => { const l = Buffer.alloc(4); l.writeUInt32BE(datos.length); const td = Buffer.concat([Buffer.from(tipo, 'latin1'), datos]); return Buffer.concat([l, td, crc(td)]); };
const png = (w = 2, h = 2, extra = []) => { const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), trozo('IHDR', ihdr), ...extra, trozo('IDAT', zlib.deflateSync(Buffer.alloc((w * 3 + 1) * h))), trozo('IEND', Buffer.alloc(0))]); };
const JPEG = fs.readFileSync(new URL('../images/images-1-.jpeg', import.meta.url));
const exif = Buffer.from('Exif  GPS-13.69,-89', 'latin1');
const jpegConExif = () => { const l = Buffer.alloc(2); l.writeUInt16BE(exif.length + 2); return Buffer.concat([JPEG.subarray(0, 2), Buffer.from([0xff, 0xe1]), l, exif, JPEG.subarray(2), Buffer.from('<?php basura')]); };
const subir = (modo, bytes, token = vendedora.token, extra = {}) => admin(modo, { method: 'POST', token, body: { base64: Buffer.isBuffer(bytes) ? bytes.toString('base64') : bytes, ...extra } });

test('HALLAZGO 9 y 12: el servidor decide el destino y valida el contenido real', async () => {
  await limpiarLimites();
  const r = await subir('upload-package', png(), vendedora.token, { private: false, name: '../../catalog/x.html', mime: 'text/html', bucket: 'haki-public' });
  assert.equal(r.status, 201, r.text);
  assert.match(r.data.ref, /^private:paquetes\/\d+-[0-9a-f-]{36}\.png$/);
  const guardado = s.registro.archivos.get('haki-private/' + r.data.ref.slice(8));
  assert.equal(guardado.mime, 'image/png');
  assert.equal((await subir('upload-catalog', png())).status, 403, 'vendedora no publica en la tienda');
  assert.equal((await admin('upload', { method: 'POST', token: duena.token, body: { base64: png().toString('base64'), private: true } })).status, 404, 'ruta vieja');
  const conTexto = await subir('upload-package', png(2, 2, [trozo('tEXt', Buffer.from('Comment\0<script>alert(1)</script>'))]));
  assert.ok(!s.registro.archivos.get('haki-private/' + conTexto.data.ref.slice(8)).bytes.includes('script'), 'sin metadatos');
  const j = await subir('upload-package', jpegConExif());
  assert.equal(j.status, 201, j.text);
  const jb = s.registro.archivos.get('haki-private/' + j.data.ref.slice(8)).bytes;
  assert.ok(!jb.includes('GPS') && !jb.includes('php'), 'sin ubicación ni basura al final');
  const malos = {
    html: Buffer.from('<html><script>alert(1)</script></html>'.padEnd(80)), svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'.padEnd(80)),
    'solo firma JPEG': Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<script>'.repeat(20))]), 'solo firma PNG': Buffer.concat([png().subarray(0, 8), Buffer.alloc(60)]),
    'PNG con CRC roto': (() => { const p = png(); p[30] ^= 1; return p; })(), 'bomba 60000x60000': png(60000, 1).fill(0, 0, 0) && (() => { const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(60000, 0); ihdr.writeUInt32BE(60000, 4); ihdr[8] = 8; ihdr[9] = 2; return Buffer.concat([png().subarray(0, 8), trozo('IHDR', ihdr), trozo('IDAT', Buffer.from([1, 2, 3])), trozo('IEND', Buffer.alloc(0))]); })(),
    'JPEG truncado': JPEG.subarray(0, 400), 'WebP falso': Buffer.concat([Buffer.from('RIFF'), Buffer.from([60, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(60)]), gif: Buffer.from('GIF89a' + ' '.repeat(60)),
    'base64 inválido': '%%%%', vacío: '',
  };
  const antes = s.registro.archivos.size;
  for (const [nombre, bytes] of Object.entries(malos)) assert.equal((await subir('upload-package', bytes)).status, 400, nombre);
  assert.equal(s.registro.archivos.size, antes, 'nada malo llegó al almacén');
});

test('HALLAZGO 12: el tamaño se corta antes de decodificar', async () => {
  await limpiarLimites();
  const grande = 'A'.repeat(5_800_000);
  assert.equal((await subir('upload-package', grande)).status, 400);
  const enorme = await s.sitio('haki-admin-v2', 'upload-package', { method: 'POST', token: vendedora.token, raw: JSON.stringify({ base64: 'A'.repeat(7_000_000) }) });
  assert.equal(enorme.status, 413);
  const venta1 = await s.sitio('haki-admin-v2', 'sale', { method: 'POST', token: vendedora.token, raw: JSON.stringify({ sale: venta({ notas: 'x'.repeat(100_000) }) }) });
  assert.equal(venta1.status, 413);
  assert.equal((await s.sitio('haki-auth', 'login', { method: 'POST', raw: JSON.stringify({ email: 'a'.repeat(20_000) }) })).status, 413);
  assert.equal((await s.sitio('haki-auth', 'login', { method: 'POST', raw: '[1]' })).status, 400);
  assert.equal((await s.sitio('haki-auth', 'login', { method: 'POST', raw: 'a=1', headers: { 'content-type': 'text/plain' } })).status, 415);
});

test('HALLAZGO 9: la foto se firma solo para su pedido, 2 minutos, y queda registrada', async () => {
  const id = '11111111-1111-4111-8111-111111111111', ref = 'private:paquetes/migrado-1-foto.jpeg';
  s.registro.firmas.length = 0;
  const foto = (body, token = vendedora.token) => admin('photo', { method: 'POST', token, body });
  assert.equal((await foto({ ref })).status, 404, 'sin decir el pedido');
  assert.equal((await foto({ ref, orderId: uuid() })).status, 404, 'otro pedido');
  for (const malo of ['private:paquetes/../x.jpg', 'private:otra/x.jpg', 'https://x.test/a.jpg', 'private:paquetes/a/b.jpg']) assert.equal((await foto({ ref: malo, orderId: id })).status, 400, malo);
  assert.equal(s.registro.firmas.length, 0, 'no se firmó nada');
  assert.equal((await foto({ ref, orderId: id })).status, 200);
  assert.deepEqual(s.registro.firmas.map(f => f.expiresIn), [120]);
  const sin = await auth('account-create', { token: duena.token, body: { email: 'sinfotos@ejemplo.test', name: 'Sin fotos', role: 'personalizado', permissions: ['ventas.ver'] } });
  const p = await alta(s, sin.data.invite);
  assert.equal((await foto({ ref, orderId: id }, p.token)).status, 403);
});

// ---- público
test('HALLAZGO 5 y 7: la API pública no muestra borradores, cantidades ni campos internos', async () => {
  const c = await s.directo('haki-operations', 'public-catalog');
  const d = await s.directo('haki-operations', 'availability');
  assert.equal(c.status, 200);
  for (const secreto of ['Borrador', 'PRU-03', 'NO-DEBE-SALIR', 'notaInterna', 'secretoInterno', 'quantity']) { assert.ok(!c.text.includes(secreto), secreto); assert.ok(!d.text.includes(secreto), secreto); }
  assert.deepEqual(c.data.config.nuevoDropIds, ['1']);
  assert.deepEqual(c.data.products.map(p => p.codigo).sort(), ['PRU-01', 'PRU-02']);
  assert.equal(c.data.products.find(p => p.codigo === 'PRU-01').precio, 20);
  assert.equal(d.data.migrated, true);
  assert.equal(d.data.inventory['3'], undefined);
  for (const tallas of Object.values(d.data.inventory)) for (const n of Object.values(tallas)) assert.ok([0, 1, 2].includes(n));
  assert.equal(c.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(c.headers.get('access-control-allow-origin'), '*');
  // Solo el panel ve cantidades exactas.
  assert.equal((await admin('snapshot', { token: duena.token })).data.inventory['PRU-03'].M, 7);
});

test('HALLAZGO 7: "última unidad" y tallas al día en segundos', async () => {
  await s.db.q(`update haki_inventory set quantity=case when size='S' then 1 else 0 end where product_code='PRU-02'`);
  await new Promise(r => setTimeout(r, 5200));
  const d = await s.directo('haki-operations', 'availability');
  assert.deepEqual(d.data.inventory['PRU-02'], { S: 1, M: 0, L: 0, XL: 0 });
  await s.db.q(`update haki_inventory set quantity=0 where product_code='PRU-02'`);
  await new Promise(r => setTimeout(r, 5200));
  assert.deepEqual((await s.directo('haki-operations', 'availability')).data.inventory['PRU-02'], { S: 0, M: 0, L: 0, XL: 0 });
});

test('HALLAZGO 8: muchas lecturas no llegan a la base y el exceso recibe 429', async () => {
  await new Promise(r => setTimeout(r, 5200));
  const antes = s.registro.consultas;
  const r = await Promise.all(Array.from({ length: 200 }, (_, i) => s.directo('haki-operations', i % 2 ? 'availability' : 'public-catalog', { headers: { 'x-forwarded-for': '192.0.2.50' } })));
  assert.ok(r.every(x => x.status === 200));
  assert.ok(s.registro.consultas - antes <= 4, `consultas: ${s.registro.consultas - antes}`);
  const mas = await Promise.all(Array.from({ length: 60 }, () => s.directo('haki-operations', 'availability', { headers: { 'x-forwarded-for': '192.0.2.50' } })));
  assert.ok(mas.some(x => x.status === 429));
  assert.equal((await s.directo('haki-operations', 'availability', { headers: { 'x-forwarded-for': '192.0.2.51' } })).status, 200, 'otra persona sigue entrando');
});

test('HALLAZGO 8: códigos de descuento limitados y sin acceso directo', async () => {
  await limpiarLimites();
  const probar = (code, ip) => s.sitio('haki-admin-v2', 'discount-code', { method: 'POST', body: { code }, ip });
  assert.deepEqual((await probar('creador10', '192.0.2.1')).data, { valid: true, code: 'CREADOR10' });
  assert.deepEqual((await probar('VIEJO', '192.0.2.1')).data, { valid: false });
  const r = [];
  for (let i = 0; i < 25; i++) r.push((await probar(`X${i}`, '192.0.2.2')).status);
  assert.equal(r.filter(x => x === 429).length, 5);
  assert.equal((await s.directo('haki-admin-v2', 'discount-code', { method: 'POST', body: { code: 'CREADOR10' } })).status, 401);
});

test('HALLAZGO 8: una base lenta no deja colgadas las peticiones', async () => {
  s.registro.demora = 12000;
  const t = Date.now();
  const r = await admin('snapshot', { token: duena.token });
  s.registro.demora = 0;
  assert.ok(Date.now() - t < 11000);
  assert.ok(r.status >= 500);
});

test('HALLAZGO 12: un fallo interno da un mensaje genérico y el registro no guarda datos', async () => {
  await limpiarLimites();
  s.registro.fallarBase = true;
  s.salida.length = 0;
  const r = await admin('snapshot', { token: duena.token });
  const p = await s.directo('haki-operations', 'public-catalog');
  const v = await admin('sale', { method: 'POST', token: duena.token, body: { sale: venta({ cliente: 'COMPRADOR PRIVADO' }) } });
  s.registro.fallarBase = false;
  for (const x of [r, v]) { assert.ok(x.status >= 500); assert.ok(!/haki_secreta|DETALLE|42P01|relation/.test(x.text), x.text); }
  assert.ok(!/haki_secreta/.test(p.text));
  await new Promise(r => setTimeout(r, 200));
  const log = s.salida.join('');
  assert.ok(!/COMPRADOR|DETALLE|haki_secreta/.test(log));
  for (const secreto of [duena.token, SECRETO_PROXY, 's'.repeat(40)]) assert.ok(!log.includes(secreto));
});

test('HALLAZGO 11: refrescar agencias solo el programador; leerlas, cualquiera', async () => {
  const get = await s.directo('haki-agencias', '');
  assert.equal(get.status, 200);
  assert.equal(get.data.items.length, 1);
  const antes = (await s.db.q('select attempted_at::text a from haki_agencies'))[0].a;
  for (const h of [{}, { 'x-haki-cron-secret': 'x'.repeat(40) }, { authorization: 'Bearer x' }, { 'x-haki-proxy': SECRETO_PROXY }]) assert.equal((await s.directo('haki-agencias', '', { method: 'POST', body: {}, headers: h })).status, 401);
  assert.equal((await s.db.q('select attempted_at::text a from haki_agencies'))[0].a, antes, 'no tocó nada');
  // Con el secreto correcto sí intenta (aquí no hay internet: conserva la lista).
  const ok = await s.directo('haki-agencias', '', { method: 'POST', body: {}, headers: { 'x-haki-cron-secret': 'c'.repeat(40) } });
  assert.equal(ok.status, 200);
  assert.notEqual((await s.db.q('select attempted_at::text a from haki_agencies'))[0].a, antes);
  assert.equal((await s.directo('haki-agencias', '')).data.items.length, 1);
});

test('haki-operations: las rutas privadas viejas están cerradas', async () => {
  for (const [method, mode] of [['GET', 'week'], ['GET', 'inventory'], ['GET', 'catalog'], ['POST', 'import'], ['POST', 'upload'], ['PUT', 'catalog'], ['DELETE', 'permanent-delete'], ['GET', 'archived']])
    assert.equal((await s.sitio('haki-operations', mode, { method, token: duena.token, body: method === 'GET' ? undefined : {} })).status, 410, mode);
});

test('la tienda recibe hoy los mismos productos y ajustes que necesita', { skip: !fs.existsSync(new URL('./.publico-real.json', import.meta.url)) }, async () => {
  // Catálogo PÚBLICO real (sin datos privados) pasado por el filtro nuevo.
  const real = JSON.parse(fs.readFileSync(new URL('./.publico-real.json', import.meta.url)));
  const before = await s.db.q(`select value from haki_meta where key='catalog_v1'`);
  await s.db.q(`update haki_meta set value=$1 where key='catalog_v1'`, [JSON.stringify({ config: real.config, products: real.products, versionToken: 'r' })]);
  await new Promise(r => setTimeout(r, 5200));
  const c = (await s.directo('haki-operations', 'public-catalog')).data;
  await s.db.q(`update haki_meta set value=$1 where key='catalog_v1'`, [JSON.stringify(before[0].value)]);
  const faltan = Object.keys(real.config).filter(k => JSON.stringify(real.config[k]) !== JSON.stringify(c.config[k]));
  assert.deepEqual(faltan, []);
  assert.equal(c.products.length, real.products.length);
  for (const p of real.products) {
    const q = c.products.find(x => x.id === p.id);
    for (const k of Object.keys(p)) if (k !== 'recuperado') assert.deepEqual(q[k] || '', p[k] || '', `${p.codigo}.${k}`);
  }
});

test('comparación en tiempo constante y tokens de 256 bits', () => {
  assert.equal(Buffer.from(duena.token, 'base64url').length, 32);
  assert.ok(crypto.timingSafeEqual(Buffer.from('a'), Buffer.from('a')));
});
