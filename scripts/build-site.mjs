// Arma la carpeta que se publica. Solo lo que está en esta lista sale a internet:
// el código del servidor, las migraciones, las pruebas y el panel fuente no.
//   node scripts/build-site.mjs           tienda + panel (como hoy)
//   HAKI_SITE=panel node scripts/…        solo el panel (su propio dominio)
//   HAKI_SITE=tienda HAKI_PANEL_URL=https://… solo la tienda; /admin lleva allá
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const site = process.env.HAKI_SITE || 'todo';
if (!['todo', 'tienda', 'panel'].includes(site)) throw new Error('HAKI_SITE debe ser todo, tienda o panel.');
const out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);

const DIRS = { todo: ['admin-nuevo', 'app', 'fonts', 'images', 'videos'], tienda: ['app', 'fonts', 'images', 'videos'], panel: ['admin-nuevo'] }[site];
const FILE = /^[a-z0-9][a-z0-9._-]*\.(?:html|js|css|svg|png|ico|txt|webmanifest)$/;
const files = site === 'panel' ? ['robots.txt', 'favicon.svg'] : [...fs.readdirSync(root).filter(f => FILE.test(f)), '_headers', '_redirects'];
let count = 0;
const copy = (from, to) => {
  const stat = fs.lstatSync(from);
  if (stat.isSymbolicLink()) throw new Error(`Enlace simbólico no permitido: ${from}`);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const f of fs.readdirSync(from)) if (!f.startsWith('.')) copy(path.join(from, f), path.join(to, f));
  } else if (!from.endsWith('.md')) {
    fs.copyFileSync(from, to);
    count++;
  }
};
for (const f of [...files, ...DIRS]) if (fs.existsSync(path.join(root, f))) copy(path.join(root, f), path.join(out, f));

// Tienda nueva (diciembre 2026): tienda/ va a la raíz y su index.html reemplaza
// al anterior. Las páginas de información (términos, privacidad, cookies,
// envíos, cambios, reclamos, encomiendas, domicilios) siguen siendo las de antes.
const tienda = path.join(root, 'tienda');
if (site !== 'panel' && fs.existsSync(tienda))
  for (const f of fs.readdirSync(tienda)) if (!f.startsWith('.')) copy(path.join(tienda, f), path.join(out, f));

if (site === 'panel')
  fs.writeFileSync(path.join(out, '_redirects'), '/  /admin-nuevo/  302!\n/admin  /admin-nuevo/  302!\n/admin/*  /admin-nuevo/  302!\n/admin-nuevo/*  /admin-nuevo/index.html  200\n');
if (site === 'tienda') {
  const url = process.env.HAKI_PANEL_URL || '';
  if (!/^https:\/\/[a-z0-9.-]+$/.test(url)) throw new Error('Falta HAKI_PANEL_URL (https://…, sin barra final).');
  const rules = fs.readFileSync(path.join(root, '_redirects'), 'utf8').split(/\r?\n/).filter(l => !/^\/admin/.test(l));
  fs.writeFileSync(path.join(out, '_redirects'), `${rules.join('\n')}\n${['/admin', '/admin/*', '/admin-nuevo', '/admin-nuevo/*'].map(p => `${p}  ${url}/admin-nuevo/  302!`).join('\n')}\n`);
}
// Netlify añade a cada página el anuncio «Powered by Netlify» (un iframe
// #nl-badge-frame). Mario (14/12/2026) lo quiere fuera de todas: se oculta en
// cada .html publicado, también en las páginas legales y en el admin.
const ANUNCIO = '<style>#nl-badge-frame{display:none!important}</style>';
const conAnuncioOculto = (dir) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) conAnuncioOculto(p);
    else if (f.name.endsWith('.html')) {
      const html = fs.readFileSync(p, 'utf8');
      if (!html.includes('#nl-badge-frame') && /<\/head>/i.test(html))
        fs.writeFileSync(p, html.replace(/<\/head>/i, `${ANUNCIO}</head>`));
    }
  }
};
conAnuncioOculto(out);
console.log(`dist (${site}): ${count} archivos`);
