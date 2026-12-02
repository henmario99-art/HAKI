-- Reversa de 20261202001048. Aplicar DESPUÉS de la reversa 200.
-- Borra cuentas, sesiones nuevas y registro: exportar antes haki_audit_log si se necesita.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule('haki-limpieza-seguridad'); end if;
end $$;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_permission_list','haki_role_permissions','haki_rate_hit','haki_audit_write','haki_session_row','haki_require','haki_session_info','haki_session_close','haki_close_account_sessions','haki_session_open','haki_login_lookup','haki_challenge_open','haki_challenge_try','haki_mfa_accept','haki_recovery_accept','haki_reauth_lookup','haki_reauth_accept','haki_invite_lookup','haki_enroll_confirm','haki_password_change','haki_accounts_list','haki_account_guard','haki_account_create','haki_account_target','haki_account_update','haki_account_invite','haki_account_sessions_close','haki_audit_list','haki_authorize_action','haki_security_cleanup') loop
    execute format('drop function %s', f);
  end loop;
end $$;
drop table public.haki_audit_log, public.haki_rate_limits, public.haki_login_challenges, public.haki_admin_sessions, public.haki_accounts;
