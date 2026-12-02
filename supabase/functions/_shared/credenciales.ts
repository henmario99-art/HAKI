// Passwords (PBKDF2), the second factor (TOTP, RFC 6238) and its encrypted secret.
import { hmac, requiredSecret, sameSecret } from './core.ts';

const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

const ITERATIONS = 600_000;
async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}
export async function hashPassword(password: string) {
  const salt = random(16);
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}
/** Always does the same work, also when the account does not exist. */
export async function checkPassword(password: string, stored: string | null | undefined) {
  const match = /^pbkdf2\$(\d{6,7})\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(stored || '');
  const iterations = match ? Number(match[1]) : ITERATIONS;
  const result = b64(await derive(password, match ? unb64(match[2]) : new Uint8Array(16), iterations));
  return (await sameSecret(result, match ? match[3] : 'none')) && !!match;
}
const COMMON = /^(.)\1+$|contrase|password|qwerty|123456|haki/i;
export function passwordProblem(password: unknown, email = '') {
  if (typeof password !== 'string' || password.length < 12) return 'La contraseña debe tener al menos 12 caracteres.';
  if (password.length > 200) return 'La contraseña es demasiado larga.';
  if (COMMON.test(password) || (email && password.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length > 3)) return 'Elige una contraseña menos fácil de adivinar.';
  return '';
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = random(20);
  let bits = '', out = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function fromBase32(text: string) {
  let bits = '';
  for (const c of text) bits += BASE32.indexOf(c).toString(2).padStart(5, '0');
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}
export async function totpAt(secret: string, step: number) {
  const key = await crypto.subtle.importKey('raw', fromBase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter));
  const at = mac[19] & 0xf;
  const value = ((mac[at] & 0x7f) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(value % 1_000_000).padStart(6, '0');
}
/** The time step the code belongs to (±30 s of drift), or 0. */
export async function totpStep(secret: string, code: string) {
  if (!/^\d{6}$/.test(code)) return 0;
  const now = Math.floor(Date.now() / 30000);
  let found = 0;
  for (const step of [now, now - 1, now + 1]) if (await sameSecret(await totpAt(secret, step), code)) found ||= step;
  return found;
}

async function mfaKey() {
  const raw = unb64(requiredSecret('HAKI_MFA_KEY', 44));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(secret: string, accountId: string) {
  const iv = random(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(accountId) }, await mfaKey(), encoder.encode(secret));
  return `v1.${b64(iv)}.${b64(new Uint8Array(data))}`;
}
export async function unseal(sealed: string, accountId: string) {
  const [version, iv, data] = String(sealed).split('.');
  if (version !== 'v1') throw new Error('sealed');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: encoder.encode(accountId) }, await mfaKey(), unb64(data)));
}

/** Codes a person types once: 50 bits for recovery, 80 for invitations. */
export function newCode(groups: number) {
  const alphabet = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const out: string[] = [];
  while (out.length < groups * 4) for (const byte of random(8)) if (byte < 240 && out.length < groups * 4) out.push(alphabet[byte % 30]);
  return Array.from({ length: groups }, (_, i) => out.slice(i * 4, i * 4 + 4).join('')).join('-');
}
export const normalCode = (value: unknown) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
export const recoveryHash = (code: string, accountId: string) => hmac(requiredSecret('HAKI_SESSION_SECRET'), `recovery:${accountId}:${normalCode(code)}`);
export const inviteHash = (code: string) => hmac(requiredSecret('HAKI_MFA_KEY', 44), `invite:${normalCode(code)}`);
