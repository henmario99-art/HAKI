// Imita lo mínimo de Supabase (API REST y Storage) sobre el Postgres de pruebas y
// levanta las funciones REALES con Deno. Todo en 127.0.0.1.
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { abrirBase } from './entorno.mjs';

const root = path.join(import.meta.dirname, '..');
export const SECRETO_PROXY = 'p'.repeat(40);
const CLAVE = 'clave-de-servicio-de-prueba';
const leerCuerpo = async req => { const parts = []; for await (const c of req) parts.push(c); return Buffer.concat(parts); };
const puerto = () => new Promise(resolve => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });

export async function levantar({ funciones = ['haki-auth', 'haki-admin-v2', 'haki-operations', 'haki-agencias'], env = {} } = {}) {
  const db = await abrirBase();
  const registro = { consultas: 0, archivos: new Map(), firmas: [], pedidos: [], fallarBase: false, demora: 0 };
  const puertos = {};
  const api = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (status, data, type = 'application/json') => { res.writeHead(status, { 'content-type': type }); res.end(typeof data === 'string' ? data : JSON.stringify(data)); };
    try {
      const body = await leerCuerpo(req);
      if (url.pathname.startsWith('/functions/v1/')) { // para las funciones del sitio
        const name = url.pathname.split('/')[3];
        const r = await fetch(`http://127.0.0.1:${puertos[name]}/${name}${url.search}`, { method: req.method, headers: Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'connection', 'content-length', 'transfer-encoding'].includes(k))), body: body.length ? body : undefined });
        return send(r.status, await r.text());
      }
      registro.pedidos.push(`${req.method} ${url.pathname}`);
      if (req.headers.apikey !== CLAVE) return send(401, { message: 'sin clave' });
      if (registro.demora) await new Promise(r => setTimeout(r, registro.demora));
      if (url.pathname.startsWith('/storage/v1/object/sign/')) {
        const { expiresIn } = JSON.parse(body.toString());
        registro.firmas.push({ path: url.pathname.slice('/storage/v1/object/sign/'.length), expiresIn });
        return send(200, { signedURL: `/object/sign/${url.pathname.slice('/storage/v1/object/sign/'.length)}?token=falso` });
      }
      if (url.pathname.startsWith('/storage/v1/object/')) {
        registro.archivos.set(url.pathname.slice('/storage/v1/object/'.length), { mime: req.headers['content-type'], bytes: body });
        return send(200, { Key: 'ok' });
      }
      registro.consultas++;
      if (registro.fallarBase) return send(500, { message: 'relation "haki_secreta" does not exist', code: '42P01', details: 'DETALLE INTERNO' });
      const target = url.pathname.replace('/rest/v1/', '');
      if (target.startsWith('rpc/')) {
        const name = target.slice(4);
        if (!/^haki_\w+$/.test(name)) return send(404, {});
        const args = JSON.parse(body.toString());
        const [info] = await db.q('select proargnames n, array(select format_type(t,null) from unnest(proargtypes) t) t, prorettype::regtype::text r from pg_proc p join pg_namespace s on s.oid=pronamespace where proname=$1 and nspname=$2', [name, 'public']);
        if (!info) return send(404, { code: 'PGRST202', message: 'sin función' });
        const keys = Object.keys(args);
        const values = keys.map(k => { const type = info.t[info.n.indexOf(k)]; return type === 'jsonb' && args[k] !== null ? JSON.stringify(args[k]) : args[k]; });
        const rows = await db.comoServicio(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(',')}) r`, values);
        return send(200, JSON.stringify(rows[0].r === '' ? null : rows[0].r));
      }
      if (!/^haki_\w+$/.test(target)) return send(404, {});
      const where = [], params = [];
      for (const [k, v] of url.searchParams) {
        if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
        const [, op, value] = /^(eq|lt|gt|is)\.(.*)$/.exec(v);
        if (op === 'is') where.push(`${k} is null`);
        else { params.push(value); where.push(`${k} ${{ eq: '=', lt: '<', gt: '>' }[op]} $${params.length}`); }
      }
      const cond = where.length ? ` where ${where.join(' and ')}` : '';
      if (req.method === 'GET') {
        const order = (url.searchParams.get('order') || '').replace('.', ' ');
        return send(200, await db.comoServicio(`select ${url.searchParams.get('select') || '*'} from ${target}${cond}${order ? ` order by ${order}` : ''}`, params));
      }
      if (req.method === 'PATCH') {
        const data = JSON.parse(body.toString());
        const sets = Object.keys(data).map(k => { params.push(data[k] && typeof data[k] === 'object' ? JSON.stringify(data[k]) : data[k]); return `${k}=$${params.length}`; });
        return send(200, await db.comoServicio(`update ${target} set ${sets.join(',')}${cond} returning *`, params));
      }
      return send(405, {});
    } catch (error) {
      send(400, { code: error.code || '', message: error.message, details: error.detail || null });
    }
  });
  const apiPort = await puerto();
  await new Promise(r => api.listen(apiPort, '127.0.0.1', r));
  const base = {
    SUPABASE_URL: `http://127.0.0.1:${apiPort}`, SUPABASE_SERVICE_ROLE_KEY: CLAVE, HAKI_PROXY_SECRET: SECRETO_PROXY, HAKI_SESSION_SECRET: 's'.repeat(40),
    HAKI_MFA_KEY: Buffer.alloc(32, 7).toString('base64'), HAKI_CRON_SECRET: 'c'.repeat(40), ...env,
  };
  const procesos = {};
  const salida = [];
  async function iniciar(name, extra = {}) {
    if (procesos[name]) { procesos[name].kill(); await new Promise(r => procesos[name].once('exit', r)); }
    const port = await puerto();
    puertos[name] = port;
    const bin = path.join(root, 'pruebas', 'node_modules', 'deno', process.platform === 'win32' ? 'deno.exe' : 'deno');
    const child = spawn(bin, ['run', '--no-prompt', '--allow-env', '--allow-net=127.0.0.1', '--config', path.join(root, 'supabase/functions/deno.json'), path.join(root, 'supabase/functions', name, 'index.ts')],
      { env: { ...process.env, ...base, ...extra, DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${port}`, NO_COLOR: '1' } });
    procesos[name] = child;
    child.stdout.on('data', d => salida.push(String(d)));
    child.stderr.on('data', d => salida.push(String(d)));
    for (let i = 0; i < 100; i++) {
      try { await fetch(`http://127.0.0.1:${port}/`, { method: 'OPTIONS' }); return; } catch { await new Promise(r => setTimeout(r, 100)); }
    }
    throw new Error(`no arrancó ${name}: ${salida.join('')}`);
  }
  for (const name of funciones) await iniciar(name);

  /** Llama directo a una función, como lo haría cualquiera en internet. */
  async function directo(fn, mode, { method = 'GET', body, headers = {}, raw } = {}) {
    const r = await fetch(`http://127.0.0.1:${puertos[fn]}/${fn}?mode=${mode}`, { method, headers: { ...(body !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await r.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers, text };
  }
  /** Como el sitio de HAKI: con el secreto entre servidores. */
  const sitio = (fn, mode, o = {}) => directo(fn, mode, { ...o, headers: { 'x-haki-proxy': SECRETO_PROXY, 'x-haki-client-ip': o.ip || '203.0.113.7', ...(o.token ? { 'x-haki-session': o.token } : {}), ...(o.headers || {}) } });
  return { db, registro, salida, directo, sitio, iniciar, apiPort, base,
    cerrar: async () => { for (const p of Object.values(procesos)) p.kill(); api.closeAllConnections(); api.close(); await db.cerrar(); } };
}

// --- lo que hace una persona con su teléfono
export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map(c => A.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', key).update(counter).digest();
  const at = mac[19] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1e6).padStart(6, '0');
}
export const CLAVE_PRUEBA = 'una frase larga de prueba 2026';
/** Crea la invitación del primer propietario como lo hace el script real. */
export async function altaPropietario(s, email = 'duena@ejemplo.test') {
  const { codigo, sql } = (await import('../seguridad/primer-propietario.mjs')).crearInvitacion({ email, name: 'Dueña Prueba', key: s.base.HAKI_MFA_KEY });
  await s.db.q(sql);
  return alta(s, codigo);
}
export async function alta(s, invite) {
  const inicio = await s.sitio('haki-auth', 'alta', { method: 'POST', body: { invite } });
  if (inicio.status !== 200) return inicio;
  const { challenge, secret, email } = inicio.data;
  const fin = await s.sitio('haki-auth', 'alta-confirmar', { method: 'POST', body: { invite, challenge, password: CLAVE_PRUEBA, code: totp(secret) } });
  return { ...fin, secret, email, token: fin.data.token, recoveryCodes: fin.data.recoveryCodes };
}
/** Permite usar otra vez el código de este medio minuto (solo en pruebas). */
export const olvidarPaso = (s, email) => s.db.q('update haki_accounts set totp_last_step=0 where email=$1', [email]);
export async function entrar(s, persona) {
  await s.db.q('delete from haki_rate_limits');
  await olvidarPaso(s, persona.email);
  const l = await s.sitio('haki-auth', 'login', { method: 'POST', body: { email: persona.email, password: CLAVE_PRUEBA } });
  if (l.status !== 200) return l;
  const m = await s.sitio('haki-auth', 'mfa', { method: 'POST', body: { challenge: l.data.challenge, code: totp(persona.secret) } });
  return { ...m, token: m.data.token };
}
