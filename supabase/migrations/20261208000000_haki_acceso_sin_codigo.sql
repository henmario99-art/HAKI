-- Entrar con correo y contraseña (decisión del dueño, 07/12/2026): la contraseña correcta
-- abre la sesión sin el código de la app de verificación. Las acciones delicadas siguen
-- pidiendo el código (haki_require con p_reauth). Como reauth_at vale now() por defecto,
-- la sesión abierta solo con la contraseña nace sin verificación reciente.
-- Aditiva: no cambia datos. Reversa: supabase/rollback/20261208000000.sql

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
