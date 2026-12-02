// La tienda web y la instalable en un navegador real, con un catálogo malicioso
// (como si alguien guardara HTML en los ajustes) y con uno normal.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { navegador, sitioLocal, raiz } from './navegador.mjs';

const MALO = `"><img src=x onerror="window.__xss=(window.__xss||0)+1"><script>window.__xss=99</script>'`;
const w = {};
vm.runInNewContext(fs.readFileSync(`${raiz}/productos.js`, 'utf8'), { window: w });
const base = JSON.parse(JSON.stringify({ config: w.HAKI_CONFIG, products: w.HAKI_PRODUCTOS }));
const envenenar = v => (typeof v === 'string' ? (/^(#|\/|images|https?:|\.)/.test(v) ? v : v + MALO) : Array.isArray(v) ? v.map(envenenar) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, envenenar(x)])) : v);
const malo = () => {
  const c = envenenar(base.config);
  for (const k of ['tema', 'tipoPortada', 'estiloBotonPortada', 'estiloBotonPortada2', 'fuenteTexto', 'fuenteTitulos']) c[k] = base.config[k];
  c.moneda = '<img src=x onerror="window.__xss=1">';
  c.facebook = 'javascript:window.__xss=1'; c.tiktok = 'javascript:window.__xss=1'; c.enlacePortada = 'javascript:window.__xss=1'; c.whatsapp = '50370000000/?x="><b>';
  return { config: c, version: 'x', products: base.products.map((p, i) => ({ ...envenenar(p), id: p.id, codigo: i === 1 ? p.codigo : p.codigo + (i % 3 ? '' : MALO), colecciones: p.colecciones, tallas: { S: true, M: true, L: true, XL: true }, masVendido: i < 4, descuento: i % 2 ? 10 : 0, imagen: 'images/producto.svg" onerror="window.__xss=1' })) };
};
let sitio, nav;
before(async () => { sitio = await sitioLocal({ carpeta: process.env.HAKI_SITIO || raiz }); nav = await navegador(); });
after(async () => { await nav?.close(); sitio?.cerrar(); });

async function abrir(ruta, datos, { movil = false, carrito } = {}) {
  const ctx = await nav.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(movil ? { width: 390, height: 844, isMobile: true, hasTouch: true } : { width: 1280, height: 800 });
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => {
    const u = r.url();
    const cors = { 'access-control-allow-origin': '*' };
    if (u.includes('mode=availability')) return r.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ migrated: true, inventory: Object.fromEntries(datos.products.map(p => [String(p.codigo).toUpperCase(), { S: 2, M: 2, L: 2, XL: 0 }])) }) });
    if (u.includes('public-catalog')) return r.respond({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ exists: true, ...datos }) });
    if (u.startsWith(sitio.url) || u.startsWith('data:') || u.startsWith('blob:')) return r.continue();
    return r.abort();
  });
  if (carrito) await page.evaluateOnNewDocument(c => localStorage.setItem('haki_cart_v1', JSON.stringify(c)), carrito);
  await page.goto(sitio.url + ruta, { waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 2500));
  return { page, errores, cerrar: () => ctx.close() };
}
const limpio = async page => page.evaluate(() => ({ xss: window.__xss, on: [...document.querySelectorAll('[onerror]')].map(e => e.outerHTML.slice(0, 200)), js: [...document.querySelectorAll('a[href^="javascript:" i]')].length }));

const codigos = base.products.slice(0, 3).map(p => p.codigo);
for (const [ruta, nombre] of [['/', 'web'], ['/app/', 'instalable']]) {
  for (const movil of [false, true]) {
    test(`HALLAZGO 2: ${nombre} ${movil ? 'móvil' : 'escritorio'} no ejecuta HTML de los ajustes ni de las prendas`, async () => {
      const datos = malo();
      const { page, cerrar } = await abrir(ruta, datos, { movil, carrito: datos.products.slice(0, 3).map(p => ({ codigo: p.codigo, talla: 'M', cantidad: 2 })) });
      const vistas = ['#catalogo', ...datos.products.slice(0, 3).map(p => `#producto/${encodeURIComponent(p.codigo)}`), '#nuevo-drop', '#coleccion/collection-1', '#novedades', '#inicio'];
      for (const v of vistas) {
        await page.evaluate(h => { location.hash = h; }, v);
        await new Promise(r => setTimeout(r, 900));
        const l = await limpio(page);
        assert.equal(l.xss, undefined, `${v}: ${JSON.stringify(l)}`);
        assert.deepEqual(l.on, [], v);
        assert.equal(l.js, 0, v);
      }
      for (const id of ['#openCart', '#cartButton', '#heroButton2', '#openGlobalSizeGuide']) await page.evaluate(s => document.querySelector(s)?.click(), id);
      await new Promise(r => setTimeout(r, 1200));
      const l = await limpio(page);
      assert.equal(l.xss, undefined, JSON.stringify(l));
      assert.deepEqual(l.on, []);
      const texto = await page.evaluate(() => document.body.innerText);
      assert.match(texto, /\$\d+\.\d\d/, 'los precios se ven con $');
      await cerrar();
    });
  }
  test(`${nombre}: con los datos normales se ve igual que antes (precios, prendas, sin errores)`, async () => {
    const { page, errores, cerrar } = await abrir(ruta, { config: base.config, products: base.products, version: 'n' });
    await page.evaluate(() => { location.hash = '#catalogo'; });
    await new Promise(r => setTimeout(r, 1500));
    const texto = await page.evaluate(() => document.body.innerText);
    assert.match(texto, /\$\d+\.\d\d/);
    await page.evaluate(c => { location.hash = `#producto/${c}`; }, codigos[0]);
    await new Promise(r => setTimeout(r, 1500));
    const ficha = await page.evaluate(() => document.querySelector('#productDetail')?.innerText || '');
    assert.ok(ficha.includes(base.products[0].nombre) || ficha.toUpperCase().includes(base.products[0].nombre.toUpperCase()), ficha.slice(0, 200));
    assert.deepEqual(errores, []);
    await cerrar();
  });
  test(`HALLAZGO 5: ${nombre} sin conexión usa el respaldo y no muestra borradores`, async () => {
    const { page, cerrar } = await abrir(ruta, { config: {}, products: [] });
    const ids = await page.evaluate(() => (window.HAKI_PRODUCTOS || []).map(p => p.borrador === true));
    assert.ok(!ids.includes(true));
    await cerrar();
  });
}
test('HALLAZGO 5: el respaldo estático no tiene borradores ni campos internos', () => {
  assert.equal(base.products.filter(p => p.borrador).length, 0);
  assert.ok(!/costo|nota|proveedor|quantity|margen/i.test(Object.keys(Object.assign({}, ...base.products)).join()));
});
