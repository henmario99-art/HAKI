// Navegador real (Edge o Chrome instalado) y un servidor local que sirve el sitio
// con las mismas cabeceras de netlify.toml.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

export const raiz = path.join(import.meta.dirname, '..');
const RUTAS = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
export const navegador = () => puppeteer.launch({ executablePath: RUTAS.find(p => p && fs.existsSync(p)), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webmanifest: 'application/manifest+json', ttf: 'font/ttf', woff2: 'font/woff2', ico: 'image/x-icon', mp4: 'video/mp4', txt: 'text/plain' };

/** Reglas [[headers]] de un netlify.toml (las que usamos: for + values). */
export function reglas(toml) {
  return toml.split('[[headers]]').slice(1).map(b => ({
    patron: /for\s*=\s*"([^"]+)"/.exec(b)[1],
    valores: [...(b.split('[headers.values]')[1] || '').split(/^\[/m)[0].matchAll(/^\s*([\w-]+)\s*=\s*"((?:[^"\\]|\\.)*)"/gm)].map(m => [m[1].toLowerCase(), m[2].replace(/\\"/g, '"')]),
  }));
}
const coincide = (patron, ruta) => (patron.endsWith('/*') ? ruta === patron.slice(0, -2) || ruta.startsWith(patron.slice(0, -1)) : patron === ruta);

export async function sitioLocal({ carpeta = raiz, toml = path.join(raiz, 'netlify.toml'), funciones = {} } = {}) {
  const lista = reglas(fs.readFileSync(toml, 'utf8'));
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let ruta = decodeURIComponent(url.pathname);
    for (const { patron, valores } of lista) if (coincide(patron, ruta)) for (const [k, v] of valores) res.setHeader(k, v);
    const fn = /^\/\.netlify\/functions\/([\w-]+)$/.exec(ruta)?.[1];
    if (fn) {
      if (!funciones[fn]) { res.writeHead(404); return res.end(); }
      const parts = []; for await (const c of req) parts.push(c);
      const r = await funciones[fn](new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: Object.entries(req.headers).filter(([, v]) => typeof v === 'string'), body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(parts) }), { ip: '203.0.113.77' });
      for (const [k, v] of r.headers) if (k !== 'set-cookie') res.setHeader(k, v);
      const cookies = r.headers.getSetCookie();
      if (cookies.length) res.setHeader('set-cookie', cookies);
      res.writeHead(r.status);
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    if (/^\/admin(\/|$)/.test(ruta)) { res.writeHead(302, { location: '/admin-nuevo/' }); return res.end(); }
    if (ruta.endsWith('/')) ruta += 'index.html';
    let file = path.join(carpeta, ruta);
    if (!file.startsWith(carpeta)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (fs.existsSync(`${file}.html`)) file += '.html';
      else if (ruta.startsWith('/admin-nuevo/')) file = path.join(carpeta, 'admin-nuevo/index.html');
      else { res.writeHead(404); return res.end('no'); }
    }
    res.writeHead(200, { 'content-type': TIPOS[path.extname(file).slice(1)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, 'localhost', r));
  return { url: `http://localhost:${server.address().port}`, cerrar: () => { server.closeAllConnections(); server.close(); } };
}
