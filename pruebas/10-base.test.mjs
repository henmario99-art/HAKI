import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { abrirBase, cuenta, sesion, venta, leer, uuid, sha, MIGRACIONES } from './entorno.mjs';

let db, dueno, vendedor, operaciones;
before(async () => {
  db = await abrirBase();
  dueno = await cuenta(db, 'propietario');
  vendedor = await cuenta(db, 'vendedor');
  operaciones = await cuenta(db, 'operaciones');
});
after(() => db?.cerrar());

const falla = async (promesa, codigo, texto) => {
  await assert.rejects(promesa, error => { assert.equal(error.code, codigo, `${error.code} ${error.message}`); if (texto) assert.match(error.message, texto); return true; });
};
const guardar = (s, sale, create = true, expected = null) => db.rpc('haki_sale_save', { p_session: s, p_sale: sale, p_create: create, p_expected: expected });
const stock = async (code, size) => (await db.q('select quantity from haki_inventory where product_code=$1 and size=$2', [code, size]))[0].quantity;
const bitacora = async accion => db.q('select * from haki_audit_log where action=$1 order by id desc', [accion]);
const UNO = { productId: 1, codigo: 'PRU-01', nombre: 'Prenda Uno', talla: 'M', cantidad: 1, precio: 20 };

test('permisos: anon, authenticated y service_role no tocan las tablas nuevas', async () => {
  for (const table of ['haki_accounts', 'haki_admin_sessions', 'haki_login_challenges', 'haki_rate_limits', 'haki_audit_log', 'haki_private_photos'])
    for (const role of ['anon', 'authenticated', 'service_role'])
      for (const priv of ['select', 'insert', 'update', 'delete'])
        assert.equal((await db.q(`select has_table_privilege($1,$2,$3) p`, [role, table, priv]))[0].p, false, `${role} ${priv} ${table}`);
  const abiertas = await db.q(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'haki%' and p.proname<>'haki_block_sale_delete' and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))`);
  assert.deepEqual(abiertas, []);
});

test('sesión: sin sesión, vencida, inactiva, revocada y cuenta desactivada → HK401', async () => {
  const info = s => db.rpc('haki_session_info', { p_session: s });
  await falla(info(sha('nadie')), 'HK401');
  assert.equal((await info(dueno.sesion)).role, 'propietario');
  const s1 = await sesion(db, vendedor.id);
  await db.q(`update haki_admin_sessions set last_used_at=now()-interval '61 minutes' where token_hash=$1`, [s1]);
  await falla(info(s1), 'HK401');
  const s2 = await sesion(db, vendedor.id);
  await db.q(`update haki_admin_sessions set expires_at=now()-interval '1 second' where token_hash=$1`, [s2]);
  await falla(info(s2), 'HK401');
  const s3 = await sesion(db, vendedor.id);
  assert.equal(await db.rpc('haki_session_close', { p_session: s3 }), true);
  await falla(info(s3), 'HK401');
  const otro = await cuenta(db, 'vendedor');
  const activar = p_active => db.rpc('haki_account_update', { p_session: dueno.sesion, p_id: otro.id, p_name: 'X', p_role: 'vendedor', p_permissions: [], p_active });
  await activar(false);
  await falla(info(otro.sesion), 'HK401');
  await falla(guardar(otro.sesion, venta()), 'HK401');
  await activar(true); // reactivarla NO revive la sesión anterior
  await falla(info(otro.sesion), 'HK401');
});

test('carrera: desactivar mientras se guarda bloquea la escritura', async () => {
  const otro = await cuenta(db, 'vendedor');
  const c = await db.pool.connect();
  await c.query('begin');
  await c.query(`select public.haki_account_update($1,$2,'X','vendedor','{}',false)`, [dueno.sesion, otro.id]);
  const intento = guardar(otro.sesion, venta()).then(() => 'guardó', e => e.code);
  await new Promise(r => setTimeout(r, 200));
  await c.query('commit');
  c.release();
  assert.equal(await intento, 'HK401');
});

test('cuentas: nadie escala permisos ni deja el sistema sin propietario', async () => {
  const gestor = await cuenta(db, 'personalizado', ['cuentas.gestionar', 'ventas.ver']);
  const crear = (s, rol, permisos = []) => db.rpc('haki_account_create', { p_session: s, p_email: `${uuid()}@ejemplo.test`, p_name: 'Nueva', p_role: rol, p_permissions: permisos, p_invite_hash: sha(uuid()) });
  await falla(crear(gestor.sesion, 'propietario'), 'HK403');
  await falla(crear(gestor.sesion, 'vendedor'), 'HK403');
  await falla(crear(gestor.sesion, 'personalizado', ['respaldo.exportar']), 'HK403');
  assert.ok((await crear(gestor.sesion, 'personalizado', ['ventas.ver'])).id);
  await falla(crear(vendedor.sesion, 'personalizado', ['ventas.ver']), 'HK403');
  await falla(db.rpc('haki_account_update', { p_session: gestor.sesion, p_id: dueno.id, p_name: 'X', p_role: 'propietario', p_permissions: [], p_active: false }), 'HK403');
  await falla(db.rpc('haki_account_update', { p_session: dueno.sesion, p_id: dueno.id, p_name: 'X', p_role: 'vendedor', p_permissions: [], p_active: true }), 'HK400');
  await falla(db.rpc('haki_account_invite', { p_session: gestor.sesion, p_id: dueno.id, p_invite_hash: sha(uuid()) }), 'HK403');
  // Acciones sensibles piden MFA reciente.
  await db.q(`update haki_admin_sessions set reauth_at=now()-interval '6 minutes' where token_hash=$1`, [dueno.sesion]);
  await falla(crear(dueno.sesion, 'vendedor'), 'HK428');
  await db.q(`update haki_admin_sessions set reauth_at=now() where token_hash=$1`, [dueno.sesion]);
});

test('límite de intentos: cuenta también en paralelo', async () => {
  const r = await Promise.all(Array.from({ length: 20 }, () => db.rpc('haki_rate_hit', { p_key: 'prueba', p_limit: 5, p_seconds: 900 })));
  assert.equal(r.filter(Boolean).length, 5);
});

test('reto MFA: cinco intentos, un solo uso y sin repetir el código', async () => {
  const abrir = id => db.rpc('haki_challenge_open', { p_id_hash: sha(id), p_account: vendedor.id, p_kind: 'mfa', p_secret: null });
  await abrir('reto1');
  const r = await Promise.all(Array.from({ length: 9 }, () => db.rpc('haki_challenge_try', { p_id_hash: sha('reto1'), p_kind: 'mfa' })));
  assert.equal(r.filter(Boolean).length, 5);
  await abrir('reto2');
  assert.equal(await db.rpc('haki_mfa_accept', { p_id_hash: sha('reto2'), p_step: 100, p_session: sha('s-a') }), true);
  assert.equal(await db.rpc('haki_mfa_accept', { p_id_hash: sha('reto2'), p_step: 101, p_session: sha('s-b') }), false);
  await abrir('reto3');
  assert.equal(await db.rpc('haki_mfa_accept', { p_id_hash: sha('reto3'), p_step: 100, p_session: sha('s-c') }), false, 'mismo código dos veces');
});

test('venta: registra, descuenta stock y anota a quién', async () => {
  const antes = await stock('PRU-01', 'M');
  const s = await guardar(vendedor.sesion, venta());
  assert.equal(s.total, 21);
  assert.equal(await stock('PRU-01', 'M'), antes - 1);
  const [h] = await db.q('select * from haki_sales_history where sale_id=$1', [s.id]);
  assert.equal(h.actor_id, vendedor.id);
  assert.equal((await bitacora('venta.crear'))[0].target, s.id);
});

test('venta: un precio manipulado se rechaza; el ajuste autorizado queda registrado', async () => {
  const barata = venta({ items: [{ ...UNO, precio: 0.01 }] });
  const antes = await stock('PRU-01', 'M');
  await falla(guardar(vendedor.sesion, barata), 'HK403', /precio/);
  assert.equal(await stock('PRU-01', 'M'), antes, 'no toca stock');
  const s = await guardar(dueno.sesion, barata);
  const [log] = await bitacora('venta.ajuste');
  assert.equal(log.target, s.id);
  assert.deepEqual(log.detail.ajustes[0], { tipo: 'precio', codigo: 'PRU-01', esperado: 20, cobrado: 0.01 });
});

test('venta: descuento propio y general de la tienda', async () => {
  const con = (precio, item = {}) => venta({ items: [{ productId: 2, codigo: 'PRU-02', nombre: 'Prenda Dos', talla: 'S', cantidad: 1, precio, ...item }] });
  await db.q(`update haki_inventory set quantity=9 where product_code='PRU-02'`);
  await falla(guardar(vendedor.sesion, con(25.5)), 'HK403');
  assert.equal((await guardar(vendedor.sesion, con(22.95))).subtotal, 22.95);
  await db.q(`update haki_meta set value=jsonb_set(value,'{config,descuentoGeneral}','15') where key='catalog_v1'`);
  await falla(guardar(vendedor.sesion, venta()), 'HK403');
  assert.equal((await guardar(vendedor.sesion, venta({ items: [{ ...UNO, precio: 17 }] }))).subtotal, 17);
  await db.q(`update haki_meta set value=jsonb_set(value,'{config,descuentoGeneral}','0') where key='catalog_v1'`);
});

test('venta: envíos según las reglas vigentes', async () => {
  await db.q(`update haki_inventory set quantity=50 where product_code='PRU-01'`);
  const con = (entrega, envio, extra = {}) => guardar(vendedor.sesion, venta({ entrega, envio, ...extra }));
  await con('Pedido Express', 1);
  await falla(con('Pedido Express', 0), 'HK403', /envío/);
  await con('C807', 4.5);
  await falla(con('C807', 1), 'HK403');
  await con('Delivery', 2.25);
  await con('Otro', 0);
  await falla(con('Delivery', 60), 'HK403');
  await con('Pedido Express', 0, { codigoDescuento: 'CREADOR10' });
  await falla(con('Pedido Express', 0, { codigoDescuento: 'VIEJO' }), 'HK400', /código/);
  await falla(con('Pedido Express', 0, { codigoDescuento: 'NOEXISTE' }), 'HK400', /código/);
  await con('Pedido Express', 0, { items: [{ ...UNO, cantidad: 5 }] }); // supera envioMeta
  await con('Pedido Express', 3, { items: [{ ...UNO, cantidad: 3 }] }); // por prenda
  await guardar(dueno.sesion, venta({ envio: 3.6 })); // ajuste legítimo autorizado
  assert.equal((await bitacora('venta.ajuste'))[0].detail.ajustes[0].tipo, 'envio');
});

test('C807: conserva la comisión vigente', async () => {
  const c = await guardar(vendedor.sesion, venta({ entrega: 'C807', envio: 4.5, items: [{ ...UNO, cantidad: 2 }], reglaC807: 'v2' }));
  assert.equal(c.total, 44.5);
  assert.equal(c.comisionC807, 1.78);
  assert.equal(c.costoGuiaC807, 4.15);
  assert.equal(c.reglaC807, undefined);
  assert.equal((await guardar(vendedor.sesion, venta({ entrega: 'C807', envio: 4.5 }))).comisionC807, 1);
  const pagada = await guardar(dueno.sesion, { ...c, dinero: 'En caja', fechaCobro: '2026-11-21' }, false, c.updatedAt);
  assert.equal(pagada.comisionC807, 1.78, 'al cobrar se conserva');
});

test('venta: stock insuficiente, prenda inexistente y entradas absurdas', async () => {
  const con = item => guardar(dueno.sesion, venta({ items: [{ ...UNO, ...item }] }));
  await falla(con({ cantidad: 90 }), 'P0001', /Stock insuficiente/);
  for (const item of [{ cantidad: -1 }, { cantidad: 1.5 }, { cantidad: 1e9 }, { precio: -5 }, { precio: 'NaN' }, { precio: 1e30 }, { talla: 'XXL' }, { codigo: '' }, { productId: 0 }, { nombre: '' }]) await falla(con(item), 'HK400');
  await falla(con({ codigo: 'NADA-9', productId: 99 }), 'HK400', /catálogo/);
  await falla(con({ productId: 2 }), 'HK400');
  await falla(guardar(dueno.sesion, venta({ items: [] })), 'HK400');
  await falla(guardar(dueno.sesion, venta({ notas: 'x'.repeat(800) })), 'HK400');
  await falla(guardar(dueno.sesion, venta({ envio: -1 })), 'HK400');
  await falla(guardar(dueno.sesion, venta({ numero: '<b>' })), 'HK400');
  const s = await guardar(dueno.sesion, venta({ campoRaro: '<script>', archivedAt: '2020-01-01' }));
  assert.equal(s.campoRaro, undefined);
  assert.equal(s.archivedAt, undefined);
});

test('concurrencia: la última unidad se vende una sola vez', async () => {
  await db.q(`update haki_inventory set quantity=1 where product_code='PRU-01' and size='L'`);
  const r = await Promise.allSettled(Array.from({ length: 12 }, (_, i) => guardar(i % 2 ? vendedor.sesion : dueno.sesion, venta({ items: [{ ...UNO, talla: 'L' }] }))));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(await stock('PRU-01', 'L'), 0);
});

test('concurrencia: dos ediciones con la misma versión → una gana y las demás reciben conflicto', async () => {
  const s = await guardar(dueno.sesion, venta());
  const r = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => guardar(dueno.sesion, { ...s, notas: `n${i}` }, false, s.updatedAt)));
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  for (const x of r.filter(x => x.status === 'rejected')) {
    assert.equal(x.reason.code, 'HK409');
    assert.match(x.reason.message, /cambió/);
  }
  await falla(guardar(dueno.sesion, s, false, null), 'HK409');
  await falla(guardar(dueno.sesion, s, true), 'HK409', /cambió/);
});

test('concurrencia: pedidos cruzados (A,B) y (B,A) no se bloquean entre sí', async () => {
  await db.q(`update haki_inventory set quantity=90 where product_code in ('PRU-01','PRU-02')`);
  const B = { productId: 2, codigo: 'PRU-02', nombre: 'Prenda Dos', talla: 'M', cantidad: 1, precio: 22.95 };
  const r = await Promise.allSettled(Array.from({ length: 30 }, (_, i) => guardar(vendedor.sesion, venta({ envio: 2, items: i % 2 ? [UNO, B] : [B, UNO] }))));
  assert.deepEqual(r.filter(x => x.status === 'rejected').map(x => x.reason.message), []);
});

test('permisos por función: estado, cobro y edición', async () => {
  const s = await guardar(vendedor.sesion, venta());
  await falla(guardar(vendedor.sesion, { ...s, dinero: 'En caja', fechaCobro: '2026-11-21' }, false, s.updatedAt), 'HK403', /cobros/);
  const e = await guardar(operaciones.sesion, { ...s, etapaEnvio: 'Empacado' }, false, s.updatedAt);
  assert.equal(e.etapaEnvio, 'Empacado');
  await falla(guardar(operaciones.sesion, { ...e, cliente: 'Otro' }, false, e.updatedAt), 'HK403');
  await falla(guardar(operaciones.sesion, venta()), 'HK403');
  const c = await guardar(operaciones.sesion, { ...e, dinero: 'En caja', fechaCobro: '2026-11-21' }, false, e.updatedAt);
  assert.equal(c.dinero, 'En caja');
  // El vendedor marca "No retirado" un pedido cobrado y lo deshace: el cobro vuelve igual.
  const n = await guardar(vendedor.sesion, { ...c, estado: 'No retirado', dinero: 'Pendiente', cobroRetenido: '1999-01-01' }, false, c.updatedAt);
  assert.equal(n.dinero, 'Pendiente');
  assert.equal(n.cobroRetenido, '2026-11-21');
  assert.equal(n.fechaCobro, undefined);
  const v = await guardar(vendedor.sesion, { ...n, estado: 'Retirado', dinero: 'En caja', fechaCobro: '2030-01-01' }, false, n.updatedAt);
  assert.equal(v.dinero, 'En caja');
  assert.equal(v.fechaCobro, '2026-11-21');
  assert.equal(v.cobroRetenido, undefined);
  const solo = await cuenta(db, 'personalizado', ['ventas.ver']);
  await falla(guardar(solo.sesion, { ...v, etapaEnvio: 'Enviado', estado: 'Pendiente' }, false, v.updatedAt), 'HK403');
});

test('edición: conserva los datos y borra solo lo que el panel quita', async () => {
  const s = await guardar(dueno.sesion, venta({ destinoDriveId: 'abc', dinero: 'En caja', fechaCobro: '2026-11-20', weekStart: '2026-11-16' }));
  const { fechaCobro: _f, destinoDriveId: _d, ...resto } = s;
  const e = await guardar(dueno.sesion, { ...resto, dinero: 'Pendiente' }, false, s.updatedAt);
  assert.equal(e.destinoDriveId, 'abc');
  assert.equal(e.weekStart, '2026-11-16');
  assert.equal(e.fechaCobro, undefined);
  assert.equal(e.createdAt, s.createdAt);
  await db.q(`update haki_meta set value=jsonb_set(value,'{products,0,precio}','35') where key='catalog_v1'`);
  const p = await guardar(vendedor.sesion, { ...e, notas: 'igual precio' }, false, e.updatedAt); // conserva el precio que ya tenía
  assert.equal(p.items[0].precio, 20);
  await falla(guardar(vendedor.sesion, venta()), 'HK403');
  await db.q(`update haki_meta set value=jsonb_set(value,'{products,0,precio}','20') where key='catalog_v1'`);
});

test('cambio: precio 0, devuelve stock en la misma operación y no más de lo que llevó', async () => {
  const o = await guardar(vendedor.sesion, venta());
  const back = [{ productId: 'PRU-01', codigo: 'PRU-01', nombre: 'Prenda Uno', talla: 'M', cantidad: 1 }];
  const cambio = () => venta({ cambioDe: o.id, envio: 2, items: [{ ...UNO, talla: 'S', precio: 0 }], prendasDevueltas: back });
  const m = await stock('PRU-01', 'M'), s = await stock('PRU-01', 'S');
  const r = await Promise.allSettled([guardar(vendedor.sesion, cambio()), guardar(vendedor.sesion, cambio())]);
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1, 'no se devuelve dos veces');
  assert.equal(await stock('PRU-01', 'M'), m + 1);
  assert.equal(await stock('PRU-01', 'S'), s - 1);
  await falla(guardar(vendedor.sesion, venta({ items: [{ ...UNO, precio: 0 }] })), 'HK403');
  await falla(guardar(vendedor.sesion, { ...cambio(), cambioDe: uuid() }), 'HK400');
});

test('archivar, restaurar y borrar definitivo: versión, permiso, MFA y registro', async () => {
  const s = await guardar(vendedor.sesion, venta());
  const base = await stock('PRU-01', 'M');
  const archivar = v => db.rpc('haki_sale_archive', { p_session: vendedor.sesion, p_id: s.id, p_expected: v });
  await falla(archivar('otra'), 'HK409');
  const a = await archivar(s.updatedAt);
  assert.equal(await stock('PRU-01', 'M'), base + 1);
  const r = await db.rpc('haki_sale_restore', { p_session: vendedor.sesion, p_id: s.id, p_archived_at: a.archivedAt });
  assert.equal((await db.q('select payload from haki_sales where id=$1', [s.id]))[0].payload.updatedAt, r.updatedAt, 'la versión devuelta es la guardada');
  const a2 = await archivar(r.updatedAt);
  const borrar = (ses, at = a2.archivedAt) => db.rpc('haki_sale_purge', { p_session: ses, p_id: s.id, p_archived_at: at });
  await falla(borrar(vendedor.sesion), 'HK403');
  await db.q(`update haki_admin_sessions set reauth_at=now()-interval '6 minutes' where token_hash=$1`, [dueno.sesion]);
  await falla(borrar(dueno.sesion), 'HK428');
  await db.q(`update haki_admin_sessions set reauth_at=now() where token_hash=$1`, [dueno.sesion]);
  await falla(borrar(dueno.sesion, '2020-01-01'), 'HK409');
  await borrar(dueno.sesion);
  assert.equal((await db.q('select 1 from haki_sales where id=$1', [s.id])).length, 0);
  const [log] = await bitacora('venta.borrar');
  assert.equal(log.target, s.id);
  assert.equal(log.account_id, dueno.id);
  await assert.rejects(db.comoServicio('delete from haki_sales where id=$1', ['11111111-1111-4111-8111-111111111111']));
});

test('fotos: ligadas al pedido; no se abren ni se toman las ajenas', async () => {
  const abrir = (s, path, sale) => db.rpc('haki_photo_authorize', { p_session: s, p_path: path, p_sale: sale });
  const subir = (s, path) => db.rpc('haki_photo_register', { p_session: s, p_path: path });
  const vieja = 'paquetes/migrado-1-foto.jpeg', pedidoViejo = '11111111-1111-4111-8111-111111111111';
  assert.equal(await abrir(vendedor.sesion, vieja, pedidoViejo), true);
  const s = await guardar(vendedor.sesion, venta());
  assert.equal(await abrir(vendedor.sesion, vieja, s.id), false);
  assert.equal(await abrir(vendedor.sesion, vieja, null), false);
  assert.equal(await abrir(vendedor.sesion, 'paquetes/no-existe.jpg', s.id), false);
  const sin = await cuenta(db, 'personalizado', ['ventas.ver']);
  await falla(abrir(sin.sesion, vieja, pedidoViejo), 'HK403');
  await falla(subir(sin.sesion, 'paquetes/z.jpg'), 'HK403');
  for (const ref of ['private:' + vieja, 'private:../x.jpg', 'private:paquetes/../x.jpg', 'https://malo.test/x.jpg', 'javascript:1'])
    await falla(guardar(vendedor.sesion, { ...s, fotoPaquete: ref }, false, s.updatedAt), 'HK400', /foto/);
  await subir(vendedor.sesion, 'paquetes/nueva.jpg');
  const otro = await cuenta(db, 'vendedor');
  await falla(guardar(otro.sesion, { ...s, fotoPaquete: 'private:paquetes/nueva.jpg' }, false, s.updatedAt), 'HK400');
  assert.equal(await abrir(otro.sesion, 'paquetes/nueva.jpg', null), false);
  assert.equal(await abrir(vendedor.sesion, 'paquetes/nueva.jpg', null), true, 'quien la subió puede revisarla');
  const f = await guardar(vendedor.sesion, { ...s, fotoPaquete: 'private:paquetes/nueva.jpg' }, false, s.updatedAt);
  assert.equal(await abrir(otro.sesion, 'paquetes/nueva.jpg', f.id), true);
  assert.ok((await bitacora('foto.ver')).length >= 2);
  const { fotoPaquete: _p, ...sinFoto } = f;
  const q = await guardar(vendedor.sesion, sinFoto, false, f.updatedAt);
  assert.equal(q.fotoPaquete, undefined);
  assert.equal(await abrir(otro.sesion, 'paquetes/nueva.jpg', f.id), false, 'quitada del pedido: ya no se abre');
});

test('gastos: versión obligatoria, permiso y registro del borrado', async () => {
  const save = (s, g, crear, exp = null) => db.rpc('haki_expense_save', { p_session: s, p_expense: g, p_create: crear, p_expected: exp });
  const g = { id: uuid(), fecha: '2026-11-20', monto: 12.345, categoria: 'Otros', descripcion: 'prueba', metodo: '', notas: '' };
  await falla(save(vendedor.sesion, g, true), 'HK403');
  const e = await save(dueno.sesion, g, true);
  assert.equal(e.monto, 12.35);
  await falla(save(dueno.sesion, e, false, 'x'), 'HK409');
  const e2 = await save(dueno.sesion, { ...e, monto: 5 }, false, e.updatedAt);
  await falla(db.rpc('haki_expense_delete', { p_session: dueno.sesion, p_id: e.id, p_expected: e.updatedAt }), 'HK409');
  await db.rpc('haki_expense_delete', { p_session: dueno.sesion, p_id: e.id, p_expected: e2.updatedAt });
  assert.equal((await bitacora('gasto.borrar'))[0].target, e.id);
});

test('catálogo: versión, permiso, sin perder prendas y prendas nuevas con inventario', async () => {
  const cat = async () => (await db.q(`select value from haki_meta where key='catalog_v1'`))[0].value;
  const c = await cat();
  const save = (s, products, v) => db.rpc('haki_catalog_save', { p_session: s, p_products: JSON.stringify(products), p_expected: v });
  await falla(save(vendedor.sesion, c.products, c.versionToken), 'HK403');
  await falla(save(dueno.sesion, c.products, 'vieja'), 'HK409');
  await falla(save(dueno.sesion, c.products, ''), 'HK409');
  await falla(save(dueno.sesion, c.products.slice(1), c.versionToken), 'HK400', /todas/);
  await falla(save(dueno.sesion, c.products.map(p => ({ ...p, codigo: 'IGUAL' })), c.versionToken), 'HK400');
  await falla(save(dueno.sesion, c.products.map(p => ({ ...p, precio: -1 })), c.versionToken), 'HK400');
  await falla(save(dueno.sesion, c.products.map(p => ({ ...p, codigo: p.codigo + '"><img>' })), c.versionToken), 'HK400');
  const r = await save(operaciones.sesion, [{ id: 9, codigo: 'NUE-09', nombre: 'Nueva', precio: 10, borrador: true }, ...c.products], c.versionToken);
  assert.notEqual(r.versionToken, c.versionToken);
  assert.equal(await stock('NUE-09', 'M'), 0);
  assert.deepEqual((await cat()).config, c.config);
  const par = await Promise.allSettled([1, 2, 3].map(() => save(dueno.sesion, r.products, r.versionToken)));
  assert.equal(par.filter(x => x.status === 'fulfilled').length, 1);
});

test('tienda: permiso por tipo de ajuste y versión', async () => {
  const v = (await db.q(`select value->>'versionToken' v from haki_meta where key='catalog_v1'`))[0].v;
  const save = (s, patch, ver = v) => db.rpc('haki_store_config_save', { p_session: s, p_patch: patch, p_expected: ver });
  await falla(save(vendedor.sesion, { frase: 'x' }), 'HK403');
  await falla(save(dueno.sesion, { descuentoGeneral: 95 }), 'HK400');
  await falla(save(dueno.sesion, { frase: 'x' }, 'otra'), 'HK409');
  const solo = await cuenta(db, 'personalizado', ['tienda.editar']);
  await falla(save(solo.sesion, { descuentoGeneral: 5, frase: 'x' }), 'HK403');
  const r = await save(solo.sesion, { frase: 'Nueva frase' });
  assert.equal(r.config.frase, 'Nueva frase');
  assert.equal(r.config.marca, 'HAKI');
});

test('inventario y datos compartidos', async () => {
  const inv = (s, nuevo, exp) => db.rpc('haki_inventory_save', { p_session: s, p_code: 'PRU-03', p_product_id: 3, p_stock: nuevo, p_expected: exp });
  const exp = { S: 0, M: 7, L: 0, XL: 0 };
  await falla(inv(vendedor.sesion, exp, exp), 'HK403');
  await falla(inv(operaciones.sesion, { ...exp, M: -1 }, exp), 'HK400');
  await falla(inv(operaciones.sesion, { ...exp, M: 8 }, { ...exp, M: 6 }), 'P0001', /cambió/);
  await inv(operaciones.sesion, { ...exp, M: 8 }, exp);
  const ex = async () => (await db.q(`select value, updated_at::text u from haki_meta where key='admin_extras_v1'`))[0];
  const a = await ex();
  const save = (s, value, u) => db.rpc('haki_extras_save', { p_session: s, p_value: value, p_expected: u });
  await falla(save(vendedor.sesion, { ...a.value, discountCodes: [] }, a.u), 'HK403');
  await falla(save(dueno.sesion, a.value, '2020-01-01'), 'HK409');
  await save(vendedor.sesion, { ...a.value, theme: 'Oscuro', members: [{ id: 'x' }] }, a.u);
  const b = await ex();
  assert.equal(b.value.theme, 'Oscuro');
  assert.deepEqual(b.value.members, []);
  assert.equal(b.value.discountCodes.length, 2);
});

test('retención: limpia sesiones viejas y conserva las vigentes', async () => {
  await db.q('select haki_security_cleanup()');
  assert.deepEqual((await db.q('select left(token_hash,1) t from haki_sessions')).map(r => r.t), ['a']);
});

test('cierre: sin sesión no queda ninguna escritura y el panel nuevo sigue funcionando', async () => {
  await db.q(leer('supabase/pendientes/cierre_acceso_anterior.sql'));
  assert.equal((await db.q('select 1 from haki_sessions where expires_at > now()')).length, 0);
  await assert.rejects(db.comoServicio(`select haki_create_sale($1)`, [JSON.stringify(venta())]), /permission denied/);
  await assert.rejects(db.comoServicio(`update haki_meta set value='{}'`), /permission denied/);
  const s = await guardar(vendedor.sesion, venta());
  const a = await db.rpc('haki_sale_archive', { p_session: vendedor.sesion, p_id: s.id, p_expected: s.updatedAt });
  await db.rpc('haki_sale_purge', { p_session: dueno.sesion, p_id: s.id, p_archived_at: a.archivedAt });
  await db.q(leer('supabase/rollback/cierre_acceso_anterior.sql'));
  await db.comoServicio(`select haki_create_sale($1)`, [JSON.stringify(venta())]);
});

test('reversa: vuelve a las funciones anteriores sin perder ventas, y se puede reaplicar', async () => {
  const antes = (await db.q('select count(*) n from haki_sales'))[0].n;
  await db.q(leer('supabase/rollback/20261208000000.sql'));
  await db.q(leer('supabase/rollback/20261202001405.sql'));
  await db.q(leer('supabase/rollback/20261202001048.sql'));
  assert.equal((await db.q('select count(*) n from haki_sales'))[0].n, antes);
  const quedan = await db.q(`select proname from pg_proc p join pg_namespace n on n.oid=pronamespace where nspname='public' and proname like 'haki%'`);
  assert.equal(quedan.length, 12);
  await db.comoServicio(`select haki_create_sale($1)`, [JSON.stringify(venta())]);
  for (const file of MIGRACIONES) await db.q(leer(file));
});
