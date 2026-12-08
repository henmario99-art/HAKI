// Entorno aislado: un Postgres 17 local, con el esquema y las funciones vigentes
// de producción y datos INVENTADOS. Nada de aquí sale de esta máquina. Cada
// corrida usa una base nueva dentro de pruebas/.pg (fuera de git).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

pg.types.setTypeParser(20, Number);
const root = path.join(import.meta.dirname, '..');
export const leer = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
export const MIGRACIONES = ['supabase/migrations/20261202001048_haki_cuentas_sesiones.sql', 'supabase/migrations/20261202001405_haki_operaciones_seguras.sql', 'supabase/migrations/20261208000000_haki_acceso_sin_codigo.sql'];
export const sha = value => crypto.createHash('sha256').update(value).digest('hex');
export const uuid = () => crypto.randomUUID();

export async function abrirBase({ migrar = true } = {}) {
  const dir = path.join(import.meta.dirname, '.pg');
  const port = 54000 + Math.floor(Math.random() * 1000);
  const user = 'postgres', password = 'solo-pruebas';
  const server = new EmbeddedPostgres({ databaseDir: dir, user, password, port, persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  if (!fs.existsSync(path.join(dir, 'PG_VERSION'))) await server.initialise();
  await server.start();
  const base = `haki_${Date.now()}`;
  const first = new pg.Client({ host: '127.0.0.1', port, user, password, database: 'postgres' });
  await first.connect();
  await first.query(`create database ${base}`);
  await first.end();
  const pool = new pg.Pool({ host: '127.0.0.1', port, user, password, database: base, max: 20 });
  pool.on('error', () => {});
  for (const file of ['base-tablas.sql', 'base-funciones.sql', 'base-disparadores.sql', 'base-datos.sql']) await pool.query(leer(`pruebas/${file}`));
  if (migrar) for (const file of MIGRACIONES) await pool.query(leer(file));
  /** Ejecuta como lo hace la API: con el rol service_role, en una transacción. */
  async function comoServicio(sql, params = []) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query('set local role service_role');
      const result = await client.query(sql, params);
      await client.query('commit');
      return result.rows;
    } catch (error) {
      await client.query('rollback').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  const rpc = async (name, args) => {
    const keys = Object.keys(args);
    const rows = await comoServicio(`select public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`,
      keys.map(k => (args[k] !== null && typeof args[k] === 'object' && !Array.isArray(args[k]) ? JSON.stringify(args[k]) : args[k])));
    return rows[0].r;
  };
  return { pool, port, comoServicio, rpc, q: async (sql, p) => (await pool.query(sql, p)).rows,
    cerrar: async () => { await pool.end(); await server.stop(); } };
}

/** Cuenta activa con sesión abierta (datos inventados). `sesion` es el hash. */
export async function cuenta(db, rol, permisos = []) {
  const [{ id }] = await db.q(`insert into haki_accounts(email,name,role,permissions,status,password_hash,totp_secret)
    values ($1,$2,$3,$4,'activa','x','x') returning id`, [`${rol}-${uuid().slice(0, 8)}@ejemplo.test`, `Prueba ${rol}`, rol, permisos]);
  return { id, sesion: await sesion(db, id) };
}
export async function sesion(db, accountId) {
  const hash = sha(uuid());
  await db.q(`insert into haki_admin_sessions(token_hash,account_id,expires_at) values ($1,$2,now()+interval '12 hours')`, [hash, accountId]);
  return hash;
}
export function venta(extra = {}) {
  return { id: uuid(), numero: 'HK-0900', fecha: '2026-11-20', canal: 'Instagram', cliente: 'Cliente Inventado', lugarHorario: 'Punto de prueba',
    entrega: 'Pedido Express', estado: 'Pendiente', etapaEnvio: 'Pedido tomado', dinero: 'Pendiente', fechaRetiro: '2026-11-22',
    envio: 1, items: [{ productId: 1, codigo: 'PRU-01', nombre: 'Prenda Uno', talla: 'M', cantidad: 1, precio: 20 }], notas: '', ...extra };
}
