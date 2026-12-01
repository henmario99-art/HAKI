// Crea la invitación del primer propietario SIN guardar nada en el repositorio.
// Uso (en tu computadora, con HAKI_MFA_KEY en el entorno):
//   node seguridad/primer-propietario.mjs
// Pide correo y nombre, imprime el SQL (solo lleva un hash) y, aparte, el código
// de invitación que se escribe en el panel. Vence en 24 horas.
import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { pathToFileURL } from 'node:url';

const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
export function crearInvitacion({ email, name, key }) {
  if (!key || Buffer.from(key, 'base64').length !== 32) throw new Error('HAKI_MFA_KEY debe ser de 32 bytes en base64.');
  const mail = String(email).trim().toLowerCase(), nombre = String(name).trim();
  if (!/^[^@\s']+@[^@\s']+\.[^@\s']+$/.test(mail) || !nombre) throw new Error('Revisa el correo y el nombre.');
  const chars = Array.from({ length: 20 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
  const hash = crypto.createHmac('sha256', key).update(`invite:${chars}`).digest('hex');
  return {
    codigo: chars.match(/.{4}/g).join('-'),
    sql: `insert into public.haki_accounts(email, name, role, permissions, invite_hash, invite_expires_at)
values ('${mail}', '${nombre.replaceAll("'", "''")}', 'propietario', public.haki_permission_list(), '${hash}', now() + interval '24 hours');`,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const email = await rl.question('Correo del propietario: ');
  const name = await rl.question('Nombre: ');
  rl.close();
  const { codigo, sql } = crearInvitacion({ email, name, key: process.env.HAKI_MFA_KEY });
  console.log(`\n1) Ejecuta este SQL en Supabase (SQL Editor):\n\n${sql}\n\n2) En HAKI Admin → "Tengo una invitación", escribe:\n\n   ${codigo}\n\nNo lo compartas: vence en 24 horas y sirve una sola vez.`);
}
