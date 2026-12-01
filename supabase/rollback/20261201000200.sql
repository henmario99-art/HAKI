-- Reversa de 20261201000200. Aplicar DESPUÉS de volver a las funciones de
-- Supabase anteriores. No borra ventas; conserva el historial (solo pierde quién).
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_photo_register','haki_photo_authorize','haki_deny','haki_bad','haki_num','haki_unit_price','haki_iso','haki_clean_sale','haki_lines','haki_lock_stock','haki_sale_save','haki_sale_archive','haki_sale_restore','haki_sale_purge','haki_expense_save','haki_expense_delete','haki_extras_save','haki_catalog_lock','haki_catalog_save','haki_store_config_save','haki_inventory_save') loop
    execute format('drop function %s', f);
  end loop;
end $$;

CREATE OR REPLACE FUNCTION public.haki_log_sale_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_action := 'created';
    insert into public.haki_sales_history(
      sale_id, action, after_payload, after_sale_date, after_archived_at
    )
    values(new.id, v_action, new.payload, new.sale_date, new.archived_at);
    return new;
  elsif tg_op = 'UPDATE' then
    if old.archived_at is null and new.archived_at is not null then
      v_action := 'archived';
    elsif old.archived_at is not null and new.archived_at is null then
      v_action := 'restored';
    else
      v_action := 'updated';
    end if;

    insert into public.haki_sales_history(
      sale_id, action,
      before_payload, after_payload,
      before_sale_date, after_sale_date,
      before_archived_at, after_archived_at
    )
    values(
      new.id, v_action,
      old.payload, new.payload,
      old.sale_date, new.sale_date,
      old.archived_at, new.archived_at
    );
    return new;
  elsif tg_op = 'DELETE' then
    -- A confirmed purge clears this archived sale's history in the same transaction.
    if old.archived_at is not null and
       current_setting('haki.permanent_sale_id', true) = old.id::text then
      delete from public.haki_sales_history where sale_id = old.id;
      return old;
    end if;
    insert into public.haki_sales_history(
      sale_id, action, before_payload, before_sale_date, before_archived_at
    )
    values(old.id, 'deleted', old.payload, old.sale_date, old.archived_at);
    return old;
  end if;
  return null;
end;
$function$;

alter table public.haki_sales_history drop column if exists actor_id, drop column if exists actor_name;
drop table public.haki_private_photos;
update storage.buckets set file_size_limit = null, allowed_mime_types = null where id = 'haki-private';
