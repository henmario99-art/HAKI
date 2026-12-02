-- HAKI · Seguridad 1/4: cuentas individuales, sesiones revocables, límites de
-- intentos y registro de acciones. Solo AÑADE objetos: el panel actual sigue
-- funcionando sin cambios mientras esta migración está aplicada.
-- Reversa: supabase/rollback/20261202001048.sql

create table public.haki_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and length(email) <= 160),
  name text not null check (length(trim(name)) between 1 and 80),
  role text not null check (role in ('propietario','vendedor','operaciones','personalizado')),
  permissions text[] not null default '{}',
  status text not null default 'invitada' check (status in ('invitada','activa','desactivada')),
  password_hash text,
  totp_secret text,
  totp_last_step bigint not null default 0,
  recovery_hashes text[] not null default '{}',
  invite_hash text unique,
  invite_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz,
  constraint haki_accounts_active check (status <> 'activa' or (password_hash is not null and totp_secret is not null))
);

-- Solo se guarda HMAC-SHA256(secreto, token): rotar el secreto invalida todas.
create table public.haki_admin_sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  account_id uuid not null references public.haki_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null,
  reauth_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_reason text
);
create index haki_admin_sessions_account_idx on public.haki_admin_sessions(account_id);
create index haki_admin_sessions_expires_idx on public.haki_admin_sessions(expires_at);

create table public.haki_login_challenges (
  id_hash text primary key check (id_hash ~ '^[0-9a-f]{64}$'),
  account_id uuid not null references public.haki_accounts(id) on delete cascade,
  kind text not null check (kind in ('mfa','alta')),
  pending_secret text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index haki_login_challenges_account_idx on public.haki_login_challenges(account_id);

create unlogged table public.haki_rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (key, window_start)
);
create index haki_rate_limits_window_idx on public.haki_rate_limits(window_start);

create table public.haki_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  account_id uuid,
  account_name text not null default '',
  action text not null,
  target text not null default '',
  detail jsonb not null default '{}'::jsonb
);
create index haki_audit_log_at_idx on public.haki_audit_log(at desc);

do $$ declare t text; begin
  foreach t in array array['haki_accounts','haki_admin_sessions','haki_login_challenges','haki_rate_limits','haki_audit_log'] loop
    execute format('alter table public.%I enable row level security', t);
    -- Ni siquiera service_role los toca directo: solo las funciones de abajo.
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

create or replace function public.haki_permission_list() returns text[]
language sql immutable set search_path = '' as $$
  select array['ventas.ver','ventas.editar','ventas.estado','ventas.ajustar','ventas.archivar','ventas.borrar',
    'cobros.editar','inventario.editar','catalogo.editar','tienda.editar','descuentos.editar',
    'gastos.ver','gastos.editar','ajustes.editar','fotos.ver','respaldo.exportar','cuentas.gestionar','registro.ver']
$$;

create or replace function public.haki_role_permissions(p_role text, p_custom text[]) returns text[]
language sql immutable set search_path = '' as $$
  select case p_role
    when 'propietario' then public.haki_permission_list()
    when 'vendedor' then array['ventas.ver','ventas.editar','ventas.estado','ventas.archivar','fotos.ver']
    when 'operaciones' then array['ventas.ver','ventas.estado','cobros.editar','inventario.editar','catalogo.editar','fotos.ver']
    else coalesce((select array_agg(distinct p order by p) from unnest(coalesce(p_custom,'{}'::text[])) p where p = any(public.haki_permission_list())), '{}'::text[])
  end
$$;

-- ---------------------------------------------------------------- límites
create or replace function public.haki_rate_hit(p_key text, p_limit integer, p_seconds integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from clock_timestamp()) / p_seconds) * p_seconds);
  v_hits integer;
begin
  insert into public.haki_rate_limits as r (key, window_start) values (left(p_key,200), v_window)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

-- ------------------------------------------------------ registro de acciones
create or replace function public.haki_audit_write(p_account uuid, p_name text, p_action text, p_target text, p_detail jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.haki_audit_log(account_id, account_name, action, target, detail)
  values (p_account, coalesce(p_name,''), left(p_action,60), left(coalesce(p_target,''),120), coalesce(p_detail,'{}'::jsonb));
$$;

-- --------------------------------------------------------------- sesiones
-- 60 min sin uso, 12 h como máximo. La cuenta debe seguir activa.
create or replace function public.haki_session_row(p_session text) returns public.haki_admin_sessions
language sql volatile security definer set search_path = '' as $$
  select s.* from public.haki_admin_sessions s
  join public.haki_accounts a on a.id = s.account_id
  where s.token_hash = p_session and s.revoked_at is null and s.expires_at > clock_timestamp()
    and s.last_used_at > clock_timestamp() - interval '60 minutes' and a.status = 'activa'
$$;

create or replace function public.haki_require(p_session text, p_permission text default null, p_reauth boolean default false)
returns public.haki_accounts
language plpgsql security definer set search_path = '' as $$
declare
  s public.haki_admin_sessions;
  a public.haki_accounts;
begin
  s := public.haki_session_row(p_session);
  if s.token_hash is null then
    raise exception 'Tu sesión terminó. Vuelve a iniciar sesión.' using errcode = 'HK401';
  end if;
  -- Espera a quien esté desactivando la cuenta y vuelve a mirarla.
  select * into a from public.haki_accounts where id = s.account_id for share;
  s := public.haki_session_row(p_session);
  if s.token_hash is null or a.status is distinct from 'activa' then
    raise exception 'Tu sesión terminó. Vuelve a iniciar sesión.' using errcode = 'HK401';
  end if;
  a.permissions := public.haki_role_permissions(a.role, a.permissions);
  if p_permission is not null and not (p_permission = any(a.permissions)) then
    raise exception 'Tu cuenta no tiene permiso para esta acción.' using errcode = 'HK403';
  end if;
  if p_reauth and s.reauth_at < clock_timestamp() - interval '5 minutes' then
    raise exception 'Confirma tu código de verificación para continuar.' using errcode = 'HK428';
  end if;
  if s.last_used_at < clock_timestamp() - interval '1 minute' then
    update public.haki_admin_sessions set last_used_at = clock_timestamp() where token_hash = p_session and revoked_at is null;
  end if;
  -- El historial de ventas guarda quién hizo el cambio.
  perform set_config('haki.actor_id', a.id::text, true);
  perform set_config('haki.actor_name', a.name, true);
  return a;
end $$;

create or replace function public.haki_session_info(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; s public.haki_admin_sessions;
begin
  a := public.haki_require(p_session);
  s := public.haki_session_row(p_session);
  return jsonb_build_object('accountId', a.id, 'name', a.name, 'email', a.email, 'role', a.role,
    'permissions', to_jsonb(a.permissions), 'expiresAt', s.expires_at,
    'reauthUntil', s.reauth_at + interval '5 minutes', 'recoveryLeft', cardinality(a.recovery_hashes));
end $$;

create or replace function public.haki_session_close(p_session text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  update public.haki_admin_sessions set revoked_at = clock_timestamp(), revoked_reason = 'cierre'
  where token_hash = p_session and revoked_at is null returning account_id into v;
  if v is not null then
    perform public.haki_audit_write(v, (select name from public.haki_accounts where id = v), 'sesion.cerrar', '', null);
  end if;
  return v is not null;
end $$;

create or replace function public.haki_close_account_sessions(p_account uuid, p_reason text) returns integer
language sql security definer set search_path = '' as $$
  with c as (update public.haki_admin_sessions set revoked_at = clock_timestamp(), revoked_reason = p_reason
    where account_id = p_account and revoked_at is null returning 1)
  select count(*)::integer from c
$$;

create or replace function public.haki_session_open(p_account uuid, p_session text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.haki_admin_sessions(token_hash, account_id, expires_at)
  values (p_session, p_account, clock_timestamp() + interval '12 hours');
  update public.haki_accounts set last_login_at = clock_timestamp() where id = p_account;
  perform public.haki_audit_write(p_account, (select name from public.haki_accounts where id = p_account), 'sesion.abrir', '', null);
end $$;

-- ------------------------------------------------------------ inicio de sesión
create or replace function public.haki_login_lookup(p_email text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'passwordHash', password_hash) from public.haki_accounts
  where email = lower(trim(p_email)) and status = 'activa'
$$;

create or replace function public.haki_challenge_open(p_id_hash text, p_account uuid, p_kind text, p_secret text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.haki_login_challenges where account_id = p_account and (expires_at < clock_timestamp() or kind = p_kind);
  insert into public.haki_login_challenges(id_hash, account_id, kind, pending_secret, expires_at)
  values (p_id_hash, p_account, p_kind, p_secret,
    clock_timestamp() + case p_kind when 'mfa' then interval '5 minutes' else interval '20 minutes' end);
end $$;

-- Cada consulta cuenta como intento; al quinto el reto deja de servir.
create or replace function public.haki_challenge_try(p_id_hash text, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.haki_login_challenges; a public.haki_accounts;
begin
  update public.haki_login_challenges set attempts = attempts + 1
  where id_hash = p_id_hash and kind = p_kind and expires_at > clock_timestamp() and attempts < 5
  returning * into c;
  if c.id_hash is null then return null; end if;
  select * into a from public.haki_accounts where id = c.account_id;
  if (p_kind = 'mfa' and a.status <> 'activa') or (p_kind = 'alta' and a.status <> 'invitada') then return null; end if;
  return jsonb_build_object('accountId', a.id, 'email', a.email, 'secret', coalesce(c.pending_secret, a.totp_secret), 'recovery', to_jsonb(a.recovery_hashes));
end $$;

create or replace function public.haki_mfa_accept(p_id_hash text, p_step bigint, p_session text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  delete from public.haki_login_challenges where id_hash = p_id_hash and kind = 'mfa' and expires_at > clock_timestamp() returning account_id into v;
  if v is null then return false; end if;
  -- Un código no se puede usar dos veces.
  update public.haki_accounts set totp_last_step = p_step where id = v and status = 'activa' and totp_last_step < p_step;
  if not found then return false; end if;
  perform public.haki_session_open(v, p_session);
  return true;
end $$;

create or replace function public.haki_recovery_accept(p_id_hash text, p_code_hash text, p_session text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  delete from public.haki_login_challenges where id_hash = p_id_hash and kind = 'mfa' and expires_at > clock_timestamp() returning account_id into v;
  if v is null then return false; end if;
  update public.haki_accounts set recovery_hashes = array_remove(recovery_hashes, p_code_hash)
  where id = v and status = 'activa' and p_code_hash = any(recovery_hashes);
  if not found then return false; end if;
  perform public.haki_session_open(v, p_session);
  perform public.haki_audit_write(v, (select name from public.haki_accounts where id = v), 'sesion.recuperacion', '', null);
  return true;
end $$;

create or replace function public.haki_reauth_lookup(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts;
begin
  a := public.haki_require(p_session);
  return jsonb_build_object('accountId', a.id, 'secret', a.totp_secret);
end $$;

create or replace function public.haki_reauth_accept(p_session text, p_step bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts;
begin
  a := public.haki_require(p_session);
  update public.haki_accounts set totp_last_step = p_step where id = a.id and totp_last_step < p_step;
  if not found then return false; end if;
  update public.haki_admin_sessions set reauth_at = clock_timestamp() where token_hash = p_session;
  return true;
end $$;

-- ------------------------------------------------------------ invitaciones
create or replace function public.haki_invite_lookup(p_invite_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('accountId', id, 'email', email, 'name', name) from public.haki_accounts
  where invite_hash = p_invite_hash and invite_expires_at > clock_timestamp() and status = 'invitada'
$$;

create or replace function public.haki_enroll_confirm(p_id_hash text, p_password_hash text, p_secret text, p_step bigint, p_recovery text[], p_session text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  delete from public.haki_login_challenges where id_hash = p_id_hash and kind = 'alta' and expires_at > clock_timestamp() returning account_id into v;
  if v is null then return false; end if;
  update public.haki_accounts set password_hash = p_password_hash, totp_secret = p_secret, totp_last_step = p_step,
    recovery_hashes = p_recovery, status = 'activa', invite_hash = null, invite_expires_at = null, updated_at = clock_timestamp()
  where id = v and status = 'invitada' and invite_expires_at > clock_timestamp();
  if not found then return false; end if;
  perform public.haki_close_account_sessions(v, 'alta');
  perform public.haki_audit_write(v, (select name from public.haki_accounts where id = v), 'cuenta.alta', v::text, null);
  perform public.haki_session_open(v, p_session);
  return true;
end $$;

create or replace function public.haki_password_change(p_session text, p_password_hash text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts;
begin
  a := public.haki_require(p_session, null, true);
  update public.haki_accounts set password_hash = p_password_hash, updated_at = clock_timestamp() where id = a.id;
  update public.haki_admin_sessions set revoked_at = clock_timestamp(), revoked_reason = 'contraseña'
    where account_id = a.id and token_hash <> p_session and revoked_at is null;
  perform public.haki_audit_write(a.id, a.name, 'cuenta.contraseña', a.id::text, null);
end $$;

-- ------------------------------------------------------- gestión de cuentas
create or replace function public.haki_accounts_list(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.haki_require(p_session, 'cuentas.gestionar');
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'email', a.email, 'name', a.name, 'role', a.role,
    'permissions', to_jsonb(public.haki_role_permissions(a.role, a.permissions)), 'status', a.status,
    'createdAt', a.created_at, 'lastLoginAt', a.last_login_at,
    'inviteExpiresAt', case when a.status = 'invitada' then a.invite_expires_at end,
    'sessions', (select count(*) from public.haki_admin_sessions s where s.account_id = a.id and s.revoked_at is null
      and s.expires_at > clock_timestamp() and s.last_used_at > clock_timestamp() - interval '60 minutes'))
    order by a.created_at) from public.haki_accounts a), '[]'::jsonb);
end $$;

-- Nadie da permisos que no tiene; solo un propietario toca a otro propietario.
create or replace function public.haki_account_guard(p_actor public.haki_accounts, p_role text, p_permissions text[]) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_role is null or p_role not in ('propietario','vendedor','operaciones','personalizado') then
    raise exception 'Elige un rol válido.' using errcode = 'HK400';
  end if;
  if p_actor.role <> 'propietario' and (p_role = 'propietario'
     or not (public.haki_role_permissions(p_role, p_permissions) <@ p_actor.permissions)) then
    raise exception 'No puedes dar permisos que tu cuenta no tiene.' using errcode = 'HK403';
  end if;
end $$;

create or replace function public.haki_account_create(p_session text, p_email text, p_name text, p_role text, p_permissions text[], p_invite_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; v uuid;
begin
  a := public.haki_require(p_session, 'cuentas.gestionar', true);
  perform public.haki_account_guard(a, p_role, p_permissions);
  begin
    insert into public.haki_accounts(email, name, role, permissions, invite_hash, invite_expires_at)
    values (lower(trim(p_email)), trim(p_name), p_role, public.haki_role_permissions(p_role, p_permissions), p_invite_hash, clock_timestamp() + interval '24 hours')
    returning id into v;
  exception
    when unique_violation then raise exception 'Ya existe una cuenta con ese correo.' using errcode = 'HK409';
    when check_violation or not_null_violation then raise exception 'Revisa el nombre y el correo.' using errcode = 'HK400';
  end;
  perform public.haki_audit_write(a.id, a.name, 'cuenta.crear', v::text, jsonb_build_object('rol', p_role));
  return jsonb_build_object('id', v);
end $$;

create or replace function public.haki_account_target(p_actor public.haki_accounts, p_id uuid) returns public.haki_accounts
language plpgsql security definer set search_path = '' as $$
declare t public.haki_accounts;
begin
  -- Serializa los cambios de cuentas: nunca queda el sistema sin propietario.
  perform pg_advisory_xact_lock(hashtext('haki_accounts'));
  select * into t from public.haki_accounts where id = p_id for update;
  if t.id is null then raise exception 'No se encontró la cuenta.' using errcode = 'HK404'; end if;
  if t.role = 'propietario' and p_actor.role <> 'propietario' then
    raise exception 'Solo un propietario puede cambiar esta cuenta.' using errcode = 'HK403';
  end if;
  return t;
end $$;

create or replace function public.haki_account_update(p_session text, p_id uuid, p_name text, p_role text, p_permissions text[], p_active boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; t public.haki_accounts; v_status text;
begin
  a := public.haki_require(p_session, 'cuentas.gestionar', true);
  t := public.haki_account_target(a, p_id);
  perform public.haki_account_guard(a, p_role, p_permissions);
  if coalesce(length(trim(p_name)), 0) not between 1 and 80 then
    raise exception 'Revisa el nombre.' using errcode = 'HK400';
  end if;
  v_status := case when not coalesce(p_active, false) then 'desactivada'
    when t.password_hash is not null and t.totp_secret is not null then 'activa' else 'invitada' end;
  if t.id = a.id and (v_status <> 'activa' or p_role <> t.role) then
    raise exception 'No puedes desactivar tu propia cuenta ni cambiar tu rol.' using errcode = 'HK400';
  end if;
  if t.role = 'propietario' and t.status = 'activa' and (p_role <> 'propietario' or v_status <> 'activa')
     and not exists (select 1 from public.haki_accounts where role = 'propietario' and status = 'activa' and id <> t.id) then
    raise exception 'Debe quedar al menos un propietario activo.' using errcode = 'HK400';
  end if;
  update public.haki_accounts set name = trim(p_name), role = p_role,
    permissions = public.haki_role_permissions(p_role, p_permissions), status = v_status, updated_at = clock_timestamp() where id = t.id;
  if v_status <> 'activa' then
    perform public.haki_close_account_sessions(t.id, 'cuenta desactivada');
    delete from public.haki_login_challenges where account_id = t.id;
  end if;
  perform public.haki_audit_write(a.id, a.name, 'cuenta.editar', t.id::text, jsonb_build_object('rol', p_role, 'estado', v_status));
  return jsonb_build_object('id', t.id, 'status', v_status);
end $$;

-- Nueva invitación: borra contraseña y MFA y cierra todo lo anterior.
create or replace function public.haki_account_invite(p_session text, p_id uuid, p_invite_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; t public.haki_accounts;
begin
  a := public.haki_require(p_session, 'cuentas.gestionar', true);
  t := public.haki_account_target(a, p_id);
  if t.id = a.id then raise exception 'Pide a otro propietario que restablezca tu acceso.' using errcode = 'HK400'; end if;
  if t.role = 'propietario' and t.status = 'activa'
     and not exists (select 1 from public.haki_accounts where role = 'propietario' and status = 'activa' and id <> t.id) then
    raise exception 'Debe quedar al menos un propietario activo.' using errcode = 'HK400';
  end if;
  update public.haki_accounts set status = 'invitada', password_hash = null, totp_secret = null, recovery_hashes = '{}',
    totp_last_step = 0, invite_hash = p_invite_hash, invite_expires_at = clock_timestamp() + interval '24 hours', updated_at = clock_timestamp()
  where id = t.id;
  delete from public.haki_login_challenges where account_id = t.id;
  perform public.haki_close_account_sessions(t.id, 'restablecer acceso');
  perform public.haki_audit_write(a.id, a.name, 'cuenta.restablecer', t.id::text, null);
  return jsonb_build_object('id', t.id);
end $$;

create or replace function public.haki_account_sessions_close(p_session text, p_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; t public.haki_accounts; n integer;
begin
  a := public.haki_require(p_session);
  if p_id = a.id then
    n := public.haki_close_account_sessions(a.id, 'cierre en todos');
  else
    a := public.haki_require(p_session, 'cuentas.gestionar');
    t := public.haki_account_target(a, p_id);
    n := public.haki_close_account_sessions(t.id, 'cierre por administrador');
  end if;
  perform public.haki_audit_write(a.id, a.name, 'sesion.cerrar_todas', p_id::text, jsonb_build_object('sesiones', n));
  return n;
end $$;

create or replace function public.haki_audit_list(p_session text, p_before bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.haki_require(p_session, 'registro.ver');
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select id, at, account_name as "accountName", action, target, detail from public.haki_audit_log
    where p_before is null or id < p_before order by id desc limit 100) x), '[]'::jsonb);
end $$;

-- Para acciones que no pasan por otra función (exportar, leer datos…).
create or replace function public.haki_authorize_action(p_session text, p_permission text, p_reauth boolean, p_action text, p_target text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts;
begin
  a := public.haki_require(p_session, p_permission, p_reauth);
  if p_action is not null then perform public.haki_audit_write(a.id, a.name, p_action, p_target, null); end if;
  return jsonb_build_object('accountId', a.id, 'permissions', to_jsonb(a.permissions));
end $$;

-- ------------------------------------------------------------ retención
create or replace function public.haki_security_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Sesiones del acceso anterior y del nuevo: 30 días después de terminar.
  delete from public.haki_sessions where expires_at < now() - interval '30 days';
  delete from public.haki_admin_sessions where least(coalesce(revoked_at, 'infinity'::timestamptz), expires_at) < now() - interval '30 days';
  delete from public.haki_login_challenges where expires_at < now() - interval '1 day';
  delete from public.haki_rate_limits where window_start < now() - interval '2 days';
  delete from public.haki_audit_log where at < now() - interval '2 years';
  update public.haki_accounts set invite_hash = null where invite_hash is not null and invite_expires_at < now() - interval '1 day';
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_permission_list','haki_role_permissions','haki_rate_hit','haki_audit_write',
      'haki_session_row','haki_require','haki_session_info','haki_session_close','haki_close_account_sessions','haki_session_open',
      'haki_login_lookup','haki_challenge_open','haki_challenge_try','haki_mfa_accept','haki_recovery_accept','haki_reauth_lookup',
      'haki_reauth_accept','haki_invite_lookup','haki_enroll_confirm','haki_password_change','haki_accounts_list','haki_account_guard',
      'haki_account_create','haki_account_target','haki_account_update','haki_account_invite','haki_account_sessions_close',
      'haki_audit_list','haki_authorize_action','haki_security_cleanup') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  -- Lo que llaman las funciones de Supabase (service_role). El resto es interno.
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_rate_hit','haki_session_info','haki_session_close','haki_login_lookup',
      'haki_challenge_open','haki_challenge_try','haki_mfa_accept','haki_recovery_accept','haki_reauth_lookup','haki_reauth_accept',
      'haki_invite_lookup','haki_enroll_confirm','haki_password_change','haki_accounts_list','haki_account_create','haki_account_update',
      'haki_account_invite','haki_account_sessions_close','haki_audit_list','haki_authorize_action') loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Limpieza diaria (pg_cron ya está instalado en producción).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('haki-limpieza-seguridad', '40 6 * * *', 'select public.haki_security_cleanup()');
  end if;
end $$;
