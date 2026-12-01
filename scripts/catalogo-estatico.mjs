// Respaldo estático del catálogo (productos.js): solo prendas publicadas y solo
// los campos que necesita la tienda, con el MISMO filtro que la API pública.
//   node scripts/catalogo-estatico.mjs            actualiza desde el catálogo público
//   node scripts/catalogo-estatico.mjs a.json     actualiza desde un archivo
//   node scripts/catalogo-estatico.mjs --revisar  falla si hay algo que no es público
import fs from 'node:fs';
import vm from 'node:vm';
import { publicCatalog } from '../supabase/functions/_shared/catalogo.ts';

const file = new URL('../productos.js', import.meta.url);
const API = 'https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-operations?mode=public-catalog';
const head = `// ============================================================
// HAKI — RESPALDO PÚBLICO DEL CATÁLOGO (generado, no editar a mano)
// node scripts/catalogo-estatico.mjs
// true = disponible | false = agotada
// ============================================================
`;
const render = ({ config, products }) => `${head}
window.HAKI_CONFIG = ${JSON.stringify(config, null, 2)};

window.HAKI_PRODUCTOS = ${JSON.stringify(products, null, 2)};
`;
export function leer(source) {
  const window = {};
  vm.runInNewContext(source, { window });
  return JSON.parse(JSON.stringify({ config: window.HAKI_CONFIG, products: window.HAKI_PRODUCTOS }));
}

const arg = process.argv[2];
if (arg === '--revisar') {
  const now = leer(fs.readFileSync(file, 'utf8'));
  const clean = publicCatalog(now, {});
  const drafts = now.products.filter(p => p.borrador).map(p => p.id);
  if (drafts.length) throw new Error(`productos.js tiene borradores: ${drafts.join(', ')}`);
  if (JSON.stringify(now.products) !== JSON.stringify(clean.products) || JSON.stringify(now.config) !== JSON.stringify(clean.config)) throw new Error('productos.js tiene datos que no son públicos. Ejecuta: node scripts/catalogo-estatico.mjs');
  console.log(`PASS respaldo: ${now.products.length} prendas publicadas, 0 borradores, solo campos públicos`);
} else {
  const data = arg ? JSON.parse(fs.readFileSync(arg, 'utf8')) : await (await fetch(API, { signal: AbortSignal.timeout(15000) })).json();
  if (!Array.isArray(data.products) || data.products.length < 10) throw new Error('El catálogo público no respondió completo; no se cambia nada.');
  const clean = publicCatalog({ config: data.config, products: data.products }, {});
  fs.writeFileSync(file, render(clean));
  console.log(`productos.js: ${clean.products.length} prendas publicadas`);
}
