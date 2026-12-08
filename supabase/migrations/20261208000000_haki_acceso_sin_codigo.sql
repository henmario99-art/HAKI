-- Decisión del dueño (07/12/2026):
-- 1) Entrar con correo y contraseña: la contraseña correcta abre la sesión sin el código
--    de la app de verificación. Las acciones delicadas siguen pidiendo el código
--    (haki_require con p_reauth). Como reauth_at vale now() por defecto, la sesión abierta
--    solo con la contraseña nace sin verificación reciente.
-- 2) La sesión queda guardada: vence a los 90 días sin usarla y cada uso la renueva
--    (antes: 60 min sin uso, 12 h como máximo).
-- No cambia datos. Reversa: supabase/rollback/20261208000000.sql

create or replace function public.haki_login_open(p_account uuid, p_session text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.haki_accounts where id = p_account and status = 'activa' for share;
  if not found then return false; end if;
  -- Los retos de código que quedaran a medias ya no sirven.
  delete from public.haki_login_challenges where account_id = p_account and kind = 'mfa';
  perform public.haki_session_open(p_account, p_session);
  update public.haki_admin_sessions set reauth_at = clock_timestamp() - interval '1 day' where token_hash = p_session;
  return true;
end $$;

revoke all on function public.haki_login_open(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.haki_login_open(uuid, text) to service_role;

-- ------------------------------------------------------ sesión de 90 días
-- 90 días sin uso. La cuenta debe seguir activa.
create or replace function public.haki_session_row(p_session text) returns public.haki_admin_sessions
language sql volatile security definer set search_path = '' as $$
  select s.* from public.haki_admin_sessions s
  join public.haki_accounts a on a.id = s.account_id
  where s.token_hash = p_session and s.revoked_at is null and s.expires_at > clock_timestamp()
    and s.last_used_at > clock_timestamp() - interval '90 days' and a.status = 'activa'
$$;

create or replace function public.haki_session_open(p_account uuid, p_session text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.haki_admin_sessions(token_hash, account_id, expires_at)
  values (p_session, p_account, clock_timestamp() + interval '90 days');
  update public.haki_accounts set last_login_at = clock_timestamp() where id = p_account;
  perform public.haki_audit_write(p_account, (select name from public.haki_accounts where id = p_account), 'sesion.abrir', '', null);
end $$;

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
  -- Cada uso renueva la sesión otros 90 días.
  if s.last_used_at < clock_timestamp() - interval '1 minute' then
    update public.haki_admin_sessions set last_used_at = clock_timestamp(), expires_at = clock_timestamp() + interval '90 days'
    where token_hash = p_session and revoked_at is null;
  end if;
  -- El historial de ventas guarda quién hizo el cambio.
  perform set_config('haki.actor_id', a.id::text, true);
  perform set_config('haki.actor_name', a.name, true);
  return a;
end $$;

create or replace function public.haki_accounts_list(p_session text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.haki_require(p_session, 'cuentas.gestionar');
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'email', a.email, 'name', a.name, 'role', a.role,
    'permissions', to_jsonb(public.haki_role_permissions(a.role, a.permissions)), 'status', a.status,
    'createdAt', a.created_at, 'lastLoginAt', a.last_login_at,
    'inviteExpiresAt', case when a.status = 'invitada' then a.invite_expires_at end,
    'sessions', (select count(*) from public.haki_admin_sessions s where s.account_id = a.id and s.revoked_at is null
      and s.expires_at > clock_timestamp() and s.last_used_at > clock_timestamp() - interval '90 days'))
    order by a.created_at) from public.haki_accounts a), '[]'::jsonb);
end $$;
