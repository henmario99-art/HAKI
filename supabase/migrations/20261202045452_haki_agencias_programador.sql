-- HAKI · Seguridad 3/4: el refresco de agencias lo pide solo el programador.
-- Antes: guardar el secreto en Vault (ver seguridad/PLAN-DESPLIEGUE.md):
--   select vault.create_secret('<HAKI_CRON_SECRET>', 'haki_cron_secret');
-- Reversa: supabase/rollback/20261202045452.sql
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'haki_cron_secret') then
    raise exception 'Falta el secreto haki_cron_secret en Vault.';
  end if;
  perform cron.schedule('haki-agencias-diario', '15 9 * * *', $cmd$
    select net.http_post(
      url := 'https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-agencias',
      headers := jsonb_build_object('content-type', 'application/json',
        'x-haki-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'haki_cron_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000)
  $cmd$);
end $$;
