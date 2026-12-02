select cron.schedule('haki-agencias-diario', '15 9 * * *', $cmd$
  select net.http_post(
    url := 'https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-agencias',
    headers := '{"content-type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000)
$cmd$);
