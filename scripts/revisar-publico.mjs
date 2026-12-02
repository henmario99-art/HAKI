// Lo que se publica no puede traer código del servidor, secretos ni borradores.
import fs from 'node:fs';
import path from 'node:path';
const out = path.join(import.meta.dirname, '..', 'dist');
const files = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(out, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
const bad = files.filter(f => /^(?:netlify|supabase|scripts|panel|pruebas|seguridad|docs|sites|node_modules)\/|\.(?:ts|tsx|mts|mjs|sql|toml|md|map)$|(?:^|\/)package(?:-lock)?\.json$|\.env/.test(f));
if (bad.length) throw new Error(`No debe publicarse: ${bad.join(', ')}`);
for (const f of files.filter(f => /\.(?:js|html|json|css)$/.test(f))) {
  const text = fs.readFileSync(path.join(out, f), 'utf8');
  if (/service_role|sb_secret_[A-Za-z0-9]|SUPABASE_SERVICE|HAKI_(?:PROXY|SESSION|MFA|CRON)_(?:SECRET|KEY)|ghp_[A-Za-z0-9]{20}|eyJ[A-Za-z0-9_-]{20,}\.eyJ/.test(text)) throw new Error(`Posible secreto en ${f}`);
  if (f.startsWith('admin-nuevo/') && /x-haki-operations-token|operationsToken/.test(text)) throw new Error(`Acceso anterior en ${f}`);
}
if (!files.includes('index.html') || !files.includes('app/index.html') || !files.includes('_headers')) throw new Error('Falta parte de la tienda.');
console.log(`PASS publico: ${files.length} archivos, sin código del servidor ni secretos`);
