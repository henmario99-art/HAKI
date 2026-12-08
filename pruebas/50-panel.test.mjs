// HAKI Admin publicado (dist/) en un navegador real, con las funciones y la base
// de prueba: alta con MFA, cookie, cabeceras, acciones delicadas y cierre.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { levantar, totp, olvidarPaso, CLAVE_PRUEBA, SECRETO_PROXY } from './servidor.mjs';
import { navegador, sitioLocal, raiz } from './navegador.mjs';
import { crearInvitacion } from '../seguridad/primer-propietario.mjs';

const carpeta = path.join(raiz, 'dist');
let s, sitio, nav, page, codigo, secreto;
const correo = 'duena@ejemplo.test';
const violaciones = [], errores = [], dialogos = [];
before(async () => {
  assert.ok(fs.existsSync(path.join(carpeta, 'admin-nuevo/index.html')), 'ejecuta antes: node scripts/build-site.mjs');
  s = await levantar();
  const inv = crearInvitacion({ email: correo, name: 'Dueña Prueba', key: s.base.HAKI_MFA_KEY });
  await s.db.q(inv.sql);
  codigo = inv.codigo;
  process.env.HAKI_EDGE_URL = `http://127.0.0.1:${s.apiPort}/functions/v1`;
  process.env.HAKI_PROXY_SECRET = SECRETO_PROXY;
  const funciones = Object.fromEntries(await Promise.all(['auth', 'panel', 'discount-code', 'public-catalog', 'catalog-image'].map(async n => [n, (await import(`../netlify/functions/${n}.mjs`)).default])));
  sitio = await sitioLocal({ carpeta, funciones });
  nav = await navegador();
  page = await nav.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', e => errores.push(e.message));
  page.on('dialog', d => { dialogos.push(d.message()); d.dismiss(); });
  await page.exposeFunction('anotarViolacion', v => violaciones.push(v));
  await page.evaluateOnNewDocument(() => document.addEventListener('securitypolicyviolation', e => window.anotarViolacion(`${e.violatedDirective} ${e.blockedURI}`)));
});
after(async () => { await nav?.close(); sitio?.cerrar(); await s?.cerrar(); });

const espera = ms => new Promise(r => setTimeout(r, ms));
const texto = () => page.evaluate(() => document.body.innerText);
async function hasta(fn, que, ms = 15000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { if (await fn()) return; await espera(150); }
  assert.fail(`no llegó: ${que}\n${(await texto()).slice(0, 600)}\n${errores.join('\n')}`);
}
const ver = t => hasta(async () => (await texto()).includes(t), t);
const escribir = async (label, valor) => { const el = await page.waitForSelector(`[aria-label="${label}"]`, { timeout: 8000 }); await el.click({ clickCount: 3 }); await el.type(valor); };
const tocar = async label => {
  await page.waitForSelector(`[aria-label="${label}"]`, { timeout: 8000 });
  await page.evaluate(l => [...document.querySelectorAll(`[aria-label="${l}"]`)].at(-1).click(), label);
};
const ir = async ruta => { await page.goto(`${sitio.url}/admin-nuevo${ruta}`, { waitUntil: 'domcontentloaded' }); await espera(1800); };
const guardado = () => page.evaluate(async () => {
  const bases = (await indexedDB.databases?.()) ?? [];
  return JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie, w: Object.keys(window).filter(k => /token/i.test(k)), b: bases.map(b => b.name) });
});

test('HALLAZGO 6: cabeceras efectivas del panel y de la redirección', async () => {
  for (const ruta of ['/admin-nuevo/', '/admin-nuevo/pedido/x']) {
    const r = await fetch(sitio.url + ruta);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self';/);
    assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.doesNotMatch(r.headers.get('content-security-policy'), /script-src[^;]*unsafe/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.match(r.headers.get('x-robots-tag'), /noindex/);
  }
  const red = await fetch(`${sitio.url}/admin/`, { redirect: 'manual' });
  assert.equal(red.status, 302);
  assert.equal(red.headers.get('x-frame-options'), 'DENY');
  const marco = await nav.newPage();
  await marco.goto(`${sitio.url}/info.css`);
  await marco.setContent(`<iframe src="${sitio.url}/admin-nuevo/"></iframe>`);
  await espera(1200);
  assert.ok(!marco.frames()[1] || !(await marco.frames()[1].evaluate(() => Boolean(document.getElementById('root'))).catch(() => false)), 'no se puede meter en un marco');
  await marco.close();
});

test('HALLAZGO 3: alta con invitación, contraseña propia y verificación', async () => {
  await page.evaluateOnNewDocument(() => { try { if (!sessionStorage.x) { localStorage.setItem('@haki/admin/session/v1', 'token-viejo'); sessionStorage.x = 1; } } catch {} });
  await ir('/');
  await ver('Bienvenido de nuevo');
  await hasta(async () => !(await guardado()).includes('token-viejo'), 'borrado del token viejo');
  await tocar('Tengo una invitación');
  await escribir('Código de invitación', codigo);
  await tocar('Continuar');
  await ver('Contraseñas de Apple');
  secreto = (await texto()).match(/(?:[A-Z2-7]{4} ){7}[A-Z2-7]{4}/)[0].replaceAll(' ', '');
  await escribir('Contraseña nueva', CLAVE_PRUEBA);
  await escribir('Código de 6 números', totp(secreto));
  await tocar('Crear mi cuenta');
  await ver('Códigos de recuperación');
  await tocar('Ya los guardé');
  await ver('PRU-01').catch(async () => ver('Ventas'));
});

test('HALLAZGO 1: el navegador no guarda ningún token y el JavaScript no ve la cookie', async () => {
  const cookies = await page.cookies();
  const c = cookies.find(x => x.name === '__Host-haki_admin');
  assert.ok(c, 'hay cookie de sesión');
  assert.deepEqual([c.httpOnly, c.secure, c.sameSite, c.path], [true, true, 'Strict', '/']);
  const g = await guardado();
  assert.ok(!g.includes(c.value));
  assert.ok(!/session\/v1|operations/i.test(g), g);
  assert.ok(!JSON.parse(g).c.includes('haki_admin'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await ver('Ventas');
});

test('el panel funciona con la CSP: ventas, inventario, perfil, equipo, actividad, sin violaciones', async () => {
  for (const [ruta, t] of [['/', 'Ventas'], ['/inventario', 'Inventario'], ['/perfil', 'Perfil'], ['/equipo', 'Dueña Prueba'], ['/actividad', 'Dueña Prueba'], ['/perfil/acceso', correo], ['/respaldo', 'Descargar hoja de cálculo'], ['/tienda', 'Tienda'], ['/gastos', 'Gastos']]) {
    await ir(ruta);
    await ver(t);
  }
  assert.deepEqual([...new Set(violaciones)].filter(v => !/pedidosexpress|supabase/.test(v)), []);
  assert.deepEqual(errores, []);
});

test('invitar a una persona pide verificación reciente y muestra el código una vez', async () => {
  await s.db.q(`update haki_admin_sessions set reauth_at=now()-interval '10 minutes'`);
  await ir('/equipo/nuevo');
  await escribir('Nombre del integrante', 'Persona Nueva');
  await escribir('Correo', 'nueva@ejemplo.test');
  await tocar('Crear invitación');
  await ver('Confirma que eres tú');
  await olvidarPaso(s, correo);
  await escribir('Código de verificación', totp(secreto));
  await tocar('Confirmar');
  await ver('Código de invitación');
  assert.match(await texto(), /(?:[A-Z0-9]{4}-){4}[A-Z0-9]{4}/);
  const [fila] = await s.db.q(`select role, status from haki_accounts where email='nueva@ejemplo.test'`);
  assert.deepEqual(fila, { role: 'vendedor', status: 'invitada' });
});

test('descargar ventas pide verificación y queda registrado; cancelar no descarga', async () => {
  await s.db.q(`update haki_admin_sessions set reauth_at=now()-interval '10 minutes'`);
  await s.db.q(`update haki_sales set payload = payload || jsonb_build_object('fecha', to_char(now() at time zone 'America/El_Salvador','YYYY-MM-DD')) where id='11111111-1111-4111-8111-111111111111'`);
  await ir('/respaldo');
  await tocar('Descargar hoja de cálculo');
  await espera(800);
  await ver('Confirma que eres tú');
  await tocar('Cancelar');
  await ver('Se canceló');
  assert.equal((await s.db.q(`select count(*)::int n from haki_audit_log where action='respaldo.exportar'`))[0].n, 0);
});

test('HALLAZGO 1: cerrar sesión vuelve al acceso y la cookie copiada ya no sirve', async () => {
  const c = (await page.cookies()).find(x => x.name === '__Host-haki_admin');
  await ir('/perfil/acceso');
  await tocar('Cerrar sesión');
  await ver('Bienvenido de nuevo');
  assert.ok(!(await page.cookies()).some(x => x.name === '__Host-haki_admin'));
  const r = await fetch(`${sitio.url}/.netlify/functions/panel?mode=snapshot`, { headers: { cookie: `__Host-haki_admin=${c.value}`, 'x-haki-panel': '1', 'sec-fetch-site': 'same-origin' } });
  assert.equal(r.status, 401);
  assert.deepEqual(dialogos, []);
});

test('volver a entrar: correo y contraseña, en un formulario que el navegador puede guardar', async () => {
  const form = await page.evaluate(() => {
    const f = document.querySelector('form');
    return f && [...f.querySelectorAll('input')].map(i => i.autocomplete);
  });
  assert.deepEqual(form, ['username', 'current-password']);
  await escribir('Correo', correo);
  await escribir('Contraseña', 'contraseña-equivocada');
  await tocar('Entrar');
  await ver('Correo o contraseña incorrectos.');
  await escribir('Contraseña', CLAVE_PRUEBA);
  await page.keyboard.press('Enter');
  await ver('Ventas');
});

test('cuenta desactivada con el panel abierto: se cierra en la siguiente acción', async () => {
  await s.db.q(`update haki_accounts set status='desactivada' where email=$1`, [correo]);
  await ir('/equipo');
  await ver('Bienvenido de nuevo');
});
