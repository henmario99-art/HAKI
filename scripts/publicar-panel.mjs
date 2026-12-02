// Pasa el panel ya exportado (panel/dist) a admin-nuevo/ sin dejar archivos viejos.
//   node scripts/publicar-panel.mjs            reemplaza admin-nuevo/
//   node scripts/publicar-panel.mjs --revisar  falla si no corresponde al codigo de panel/ o sobran archivos
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const out = path.join(root, 'admin-nuevo');
const mark = path.join(root, 'panel', 'publicado.json');
const list = dir => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(dir, path.join(e.parentPath, e.name)).replaceAll(path.sep, '/')).sort();
// Text (no NUL byte) is compared without CRLF, so Windows and Linux agree.
const digest = (dir, files) => {
  const h = crypto.createHash('sha256');
  for (const f of files) {
    const bytes = fs.readFileSync(path.join(dir, f));
    h.update(f).update('\0').update(bytes.includes(0) ? bytes : bytes.toString('utf8').replaceAll('\r\n', '\n')).update('\0');
  }
  return h.digest('hex');
};
const panel = path.join(root, 'panel');
const sources = () => [...['app.config.js', 'app.json', 'package.json', 'package-lock.json', 'tsconfig.json'], ...['src', 'public', 'assets'].flatMap(d => list(path.join(panel, d)).map(f => `${d}/${f}`))];
const entries = () => list(path.join(out, '_expo')).filter(f => f.endsWith('.js'));

if (process.argv[2] === '--revisar') {
  const saved = JSON.parse(fs.readFileSync(mark, 'utf8'));
  if (saved.fuente !== digest(panel, sources())) throw new Error('El panel cambió y admin-nuevo/ no se volvió a exportar.');
  if (saved.publicado !== digest(out, list(out))) throw new Error('admin-nuevo/ no es la exportación registrada.');
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const extra = entries().filter(f => !html.includes(`/_expo/${f}`));
  if (extra.length) throw new Error(`Archivos compilados viejos: ${extra.join(', ')}`);
  console.log('PASS panel: admin-nuevo corresponde al código de panel/ y no hay compilados viejos');
} else {
  const dist = path.join(panel, 'dist');
  const files = list(dist);
  if (!files.includes('index.html')) throw new Error('Falta panel/dist: exporta primero.');
  const keep = new Set(files);
  for (const f of list(out)) if (!keep.has(f)) execFileSync('git', ['rm', '-q', '--cached', '--ignore-unmatch', `admin-nuevo/${f}`], { cwd: root }), fs.unlinkSync(path.join(out, f));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
    fs.copyFileSync(path.join(dist, f), path.join(out, f));
  }
  fs.writeFileSync(mark, `${JSON.stringify({ fuente: digest(panel, sources()), publicado: digest(out, list(out)), archivos: files.length }, null, 2)}\n`);
  console.log(`admin-nuevo: ${files.length} archivos`);
}
