// Todas las pruebas rápidas del catálogo (sin dependencias).
import { spawnSync } from 'node:child_process';
const steps = [
  'build-site.mjs', 'catalogo-estatico.mjs --revisar', 'publicar-panel.mjs --revisar', 'revisar-publico.mjs',
  'test-tienda-availability.mjs', 'test-catalog-loading.mjs', 'test-catalog-refresh.mjs', 'test-cover-loading.mjs', 'test-image-delivery.mjs', 'test-instagram-profile.mjs',
  'test-mobile-category-press.mjs', 'test-private-preview.mjs', 'test-quick-add-cart.mjs', 'verify-privacy-consent.mjs',
];
let failed = 0;
for (const step of steps) {
  const [file, ...args] = step.split(' ');
  const r = spawnSync(process.execPath, [`scripts/${file}`, ...args], { encoding: 'utf8' });
  console.log(`${r.status === 0 ? 'OK ' : 'MAL'} ${step}`);
  if (r.status !== 0) { failed++; console.log(`${r.stdout}${r.stderr}`.split('\n').slice(-15).join('\n')); }
}
process.exit(failed ? 1 : 0);

