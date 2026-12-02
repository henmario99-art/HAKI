import { execFileSync } from 'node:child_process';

// Netlify no publica de nuevo si solo cambió algo que no sale a internet.
// Ojo: una variable nueva o cambiada en Netlify solo llega a las funciones con una
// publicación nueva; si el commit es solo interno, hay que reconstruir a mano
// (Netlify → Deploys → Trigger deploy).
const base = process.env.CACHED_COMMIT_REF;
const head = process.env.COMMIT_REF;
if (!base || !head || base === head) process.exit(1);
let changed = [];
try {
  changed = execFileSync('git', ['diff', '--name-only', base, head], { encoding: 'utf8' }).split('\n').map(v => v.trim()).filter(Boolean);
} catch {
  process.exit(1);
}
const internal = /^(?:pruebas|seguridad|supabase|\.github|panel)\/|^README\.md$|^\.gitignore$/;
process.exit(changed.length && changed.every(path => internal.test(path)) ? 0 : 1);
