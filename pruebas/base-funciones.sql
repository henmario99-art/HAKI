-- GENERADO: funciones SQL vigentes en produccion (leidas el 2026-12-01).
-- Sirve de punto de partida del entorno de pruebas; nunca se aplica en produccion.
CREATE OR REPLACE FUNCTION public.haki_apply_inventory_delta(p_old jsonb, p_new jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  rec record;
  current_qty integer;
  next_qty integer;
begin
  for rec in
    with old_items as (
      select
        upper(trim(item->>'codigo')) as product_code,
        upper(trim(item->>'talla')) as size,
        max(nullif(item->>'productId','')::bigint) as product_id,
        sum(greatest(0, coalesce(nullif(item->>'cantidad','')::integer, 0)))::integer as qty
      from jsonb_array_elements(
        case when p_old is not null
          and coalesce(p_old->>'estado','Pendiente') not in ('Cancelado','No retirado')
          then coalesce(p_old->'items','[]'::jsonb) else '[]'::jsonb end
      ) item
      group by 1,2
    ),
    new_items as (
      select
        upper(trim(item->>'codigo')) as product_code,
        upper(trim(item->>'talla')) as size,
        max(nullif(item->>'productId','')::bigint) as product_id,
        sum(greatest(0, coalesce(nullif(item->>'cantidad','')::integer, 0)))::integer as qty
      from jsonb_array_elements(
        case when p_new is not null
          and coalesce(p_new->>'estado','Pendiente') not in ('Cancelado','No retirado')
          then coalesce(p_new->'items','[]'::jsonb) else '[]'::jsonb end
      ) item
      group by 1,2
    )
    select
      coalesce(o.product_code,n.product_code) as product_code,
      coalesce(o.size,n.size) as size,
      coalesce(n.product_id,o.product_id) as product_id,
      coalesce(o.qty,0) - coalesce(n.qty,0) as delta
    from old_items o
    full join new_items n using(product_code,size)
  loop
    if rec.delta = 0 then continue; end if;
    if rec.product_code = '' or rec.size not in ('S','M','L','XL') then
      raise exception 'Producto o talla inválidos.';
    end if;

    select quantity into current_qty
    from public.haki_inventory
    where product_code = rec.product_code and size = rec.size
    for update;

    if not found then
      raise exception 'No existe inventario para % talla %.', rec.product_code, rec.size;
    end if;

    next_qty := current_qty + rec.delta;
    if next_qty < 0 then
      raise exception 'Stock insuficiente para % talla %. Quedan % unidades.', rec.product_code, rec.size, current_qty;
    end if;

    update public.haki_inventory
    set quantity = next_qty,
        product_id = coalesce(rec.product_id, product_id),
        updated_at = now()
    where product_code = rec.product_code and size = rec.size;
  end loop;
end;
$function$;
revoke all on function public.haki_apply_inventory_delta(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.haki_apply_inventory_delta(jsonb,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.haki_prepare_sale(p_sale jsonb, p_previous jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  subtotal numeric := 0;
  envio numeric := greatest(0, coalesce(nullif(p_sale->>'envio','')::numeric,0));
  total numeric;
  entrega text := coalesce(nullif(trim(p_sale->>'entrega'),''),'Pedido Express');
  dinero text := case when p_sale->>'dinero' in ('Pendiente','En caja','No retiró') then p_sale->>'dinero' else 'Pendiente' end;
  estado text := case when p_sale->>'estado' in ('Pendiente','Retirado','Cancelado','No retirado') then p_sale->>'estado' else 'Pendiente' end;
  comm numeric := 0;
  prev_comm numeric := greatest(0, coalesce(nullif(p_previous->>'comisionC807','')::numeric,0));
  v2 boolean := coalesce(p_sale->>'reglaC807','') = 'v2';
  out jsonb;
begin
  if nullif(p_sale->>'fecha','') is null then raise exception 'Selecciona una fecha para la venta.'; end if;
  if jsonb_typeof(coalesce(p_sale->'items','[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_sale->'items','[]'::jsonb)) = 0 then
    raise exception 'Agrega al menos una prenda a la venta.';
  end if;

  select coalesce(sum(
    greatest(1,coalesce(nullif(item->>'cantidad','')::integer,1)) *
    greatest(0,coalesce(nullif(item->>'precio','')::numeric,0))
  ),0)
  into subtotal
  from jsonb_array_elements(p_sale->'items') item;

  if v2 and lower(entrega) like '%c807%' then
    -- New rule: $4.50 fixed + 4% of the garments (never of the shipping)
    -- when they add up to more than $25.
    comm := case when subtotal > 25 then round(subtotal * 0.04, 2) else 0 end;
    envio := 4.50 + comm;
  end if;

  total := round(subtotal + envio, 2);
  if not v2 and lower(entrega) like '%c807%' then
    if dinero = 'Pendiente' then
      comm := case when total <= 0 then 0 when total <= 25 then 1 else round(total * 0.04,2) end;
    elsif dinero = 'En caja' and prev_comm > 0 then
      comm := prev_comm;
    end if;
  end if;

  out := p_sale
    || jsonb_build_object(
      'envio', round(envio,2),
      'subtotal', round(subtotal,2),
      'total', total,
      'entrega', entrega,
      'costoGuiaC807', case when lower(entrega) like '%c807%' then 4.15 else 0 end,
      'comisionC807', round(comm,2),
      'estado', estado,
      'dinero', dinero
    );
  return out;
end;
$function$;
revoke all on function public.haki_prepare_sale(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.haki_prepare_sale(jsonb,jsonb) to service_role;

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
revoke all on function public.haki_log_sale_history() from public, anon, authenticated;
grant execute on function public.haki_log_sale_history() to service_role;

CREATE OR REPLACE FUNCTION public.haki_block_sale_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if old.archived_at is not null
     and current_user = 'service_role'
     and current_setting('haki.permanent_sale_id', true) = old.id::text then
    return old;
  end if;
  raise exception 'Archiva la venta y usa Borrar definitivamente desde Ventas archivadas.';
end;
$function$;

CREATE OR REPLACE FUNCTION public.haki_create_sale(p_sale jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := coalesce(nullif(p_sale->>'id','')::uuid, gen_random_uuid());
  v_now timestamptz := now();
  v_sale jsonb;
  v_date date;
begin
  v_sale := public.haki_prepare_sale(p_sale, null);
  v_date := nullif(v_sale->>'fecha','')::date;
  v_sale := v_sale || jsonb_build_object(
    'id', v_id::text,
    'createdAt', to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'updatedAt', to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
  perform public.haki_apply_inventory_delta(null, v_sale);
  insert into public.haki_sales(id,sale_date,payload,created_at,updated_at)
  values(v_id,v_date,v_sale,v_now,v_now);
  return v_sale;
end;
$function$;
revoke all on function public.haki_create_sale(jsonb) from public, anon, authenticated;
grant execute on function public.haki_create_sale(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.haki_update_sale(p_sale jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid := nullif(p_sale->>'id','')::uuid;
  v_old jsonb;
  v_now timestamptz := now();
  v_sale jsonb;
  v_date date;
begin
  if v_id is null then raise exception 'Falta el identificador de la venta.'; end if;
  select payload into v_old from public.haki_sales where id=v_id for update;
  if v_old is null then raise exception 'No se encontró la venta.'; end if;
  v_sale := public.haki_prepare_sale(p_sale, v_old);
  v_date := nullif(v_sale->>'fecha','')::date;
  v_sale := v_sale || jsonb_build_object(
    'id', v_id::text,
    'createdAt', coalesce(v_old->>'createdAt', to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    'updatedAt', to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
  perform public.haki_apply_inventory_delta(v_old, v_sale);
  update public.haki_sales set sale_date=v_date,payload=v_sale,updated_at=v_now where id=v_id;
  return v_sale;
end;
$function$;
revoke all on function public.haki_update_sale(jsonb) from public, anon, authenticated;
grant execute on function public.haki_update_sale(jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.haki_delete_sale(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_old jsonb;
  v_archived_at timestamptz := now();
begin
  select payload into v_old
  from public.haki_sales
  where id = p_id and archived_at is null
  for update;

  if v_old is null then
    raise exception 'No se encontró la venta activa.';
  end if;

  perform public.haki_apply_inventory_delta(v_old, null);

  update public.haki_sales
  set archived_at = v_archived_at,
      archived_reason = 'Archivada desde el panel',
      updated_at = v_archived_at
  where id = p_id;

  return v_old || jsonb_build_object(
    'archived', true,
    'archivedAt', to_char(v_archived_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
end;
$function$;
revoke all on function public.haki_delete_sale(uuid) from public, anon, authenticated;
grant execute on function public.haki_delete_sale(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.haki_restore_sale(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sale jsonb;
  v_now timestamptz := now();
begin
  select payload into v_sale
  from public.haki_sales
  where id = p_id and archived_at is not null
  for update;

  if v_sale is null then
    raise exception 'No se encontró la venta archivada.';
  end if;

  perform public.haki_apply_inventory_delta(null, v_sale);

  update public.haki_sales
  set archived_at = null,
      archived_reason = null,
      updated_at = v_now
  where id = p_id;

  return v_sale || jsonb_build_object(
    'updatedAt', to_char(v_now at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
end;
$function$;
revoke all on function public.haki_restore_sale(uuid) from public, anon, authenticated;
grant execute on function public.haki_restore_sale(uuid) to service_role;

CREATE OR REPLACE FUNCTION public.haki_permanently_delete_archived_sale(p_id uuid, p_expected_archived_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_archived_at timestamptz;
begin
  if current_user <> 'service_role' then
    raise exception 'No autorizado.' using errcode = '42501';
  end if;
  select archived_at into v_archived_at from public.haki_sales
  where id = p_id for update;
  if not found then
    raise exception 'No se encontró la venta archivada. Actualiza la lista.';
  end if;
  if v_archived_at is null then
    raise exception 'Solo se pueden borrar definitivamente ventas archivadas.';
  end if;
  if p_expected_archived_at is null or v_archived_at <> p_expected_archived_at then
    raise exception 'La venta cambió. Actualiza Archivadas antes de borrarla.';
  end if;
  perform set_config('haki.permanent_sale_id', p_id::text, true);
  -- Archiving already returned reserved stock. Permanent deletion never changes it.
  delete from public.haki_sales where id = p_id and archived_at = v_archived_at;
  perform set_config('haki.permanent_sale_id', '', true);
  return jsonb_build_object('deleted', true, 'id', p_id);
end;
$function$;
revoke all on function public.haki_permanently_delete_archived_sale(uuid,timestamp with time zone) from public, anon, authenticated;
grant execute on function public.haki_permanently_delete_archived_sale(uuid,timestamp with time zone) to service_role;

CREATE OR REPLACE FUNCTION public.haki_set_inventory(p_product_code text, p_product_id bigint, p_stock jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s text;
  q integer;
  out jsonb := '{}'::jsonb;
  resolved_code text;
  current_qty integer;
begin
  resolved_code := upper(trim(coalesce(p_product_code, '')));

  if resolved_code = '' and p_product_id is not null then
    select upper(trim(product_code))
      into resolved_code
    from public.haki_inventory
    where product_id = p_product_id
      and nullif(trim(product_code), '') is not null
    order by updated_at desc
    limit 1;
  end if;

  if coalesce(resolved_code, '') = '' and p_product_id is not null then
    resolved_code := '__ID_' || p_product_id::text || '__';
  end if;

  if coalesce(resolved_code, '') = '' then
    raise exception 'Código de producto inválido.';
  end if;

  foreach s in array array['S','M','L','XL'] loop
    select quantity into current_qty from public.haki_inventory
    where product_code=resolved_code and size=s for update;
    if p_stock ? '__expected' and coalesce(current_qty,0) <> coalesce((p_stock->'__expected'->>s)::integer,0) then
      raise exception 'El inventario cambió en otra ventana o venta. Recarga y revisa las cantidades antes de guardar.';
    end if;
    q := coalesce(nullif(p_stock->>s,'')::integer,0);
    if q < 0 then raise exception 'Las cantidades deben ser números enteros de cero o más.'; end if;

    insert into public.haki_inventory(product_code,size,product_id,quantity,updated_at)
    values(resolved_code,s,p_product_id,q,now())
    on conflict(product_code,size) do update
      set product_id = coalesce(excluded.product_id, public.haki_inventory.product_id),
          quantity = excluded.quantity,
          updated_at = now();

    out := out || jsonb_build_object(s,q);
  end loop;

  return out;
end;
$function$;
revoke all on function public.haki_set_inventory(text,bigint,jsonb) from public, anon, authenticated;
grant execute on function public.haki_set_inventory(text,bigint,jsonb) to service_role;

CREATE OR REPLACE FUNCTION public.haki_save_catalog(p_config jsonb, p_products jsonb, p_expected_version text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  current_value jsonb;
  current_version text;
  next_version text := gen_random_uuid()::text;
  result jsonb;
  item jsonb;
  pid bigint;
  code text;
  inv record;
begin
  select value
    into current_value
  from public.haki_meta
  where key = 'catalog_v1'
  for update;

  current_version := coalesce(current_value->>'versionToken', '');

  if coalesce(p_expected_version,'') <> ''
     and current_version <> ''
     and p_expected_version <> current_version then
    raise exception 'El catálogo cambió desde que lo abriste. Recarga antes de guardar para conservar los cambios recientes.';
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_products,'[]'::jsonb))
  loop
    pid := nullif(item->>'id','')::bigint;
    code := upper(trim(coalesce(item->>'codigo','')));
    if pid is null or code = '' then continue; end if;

    for inv in
      select size, quantity
      from public.haki_inventory
      where product_id = pid
        and product_code <> code
    loop
      insert into public.haki_inventory(product_code,size,product_id,quantity,updated_at)
      values(code,inv.size,pid,inv.quantity,now())
      on conflict(product_code,size) do update
      set product_id=excluded.product_id,
          quantity=excluded.quantity,
          updated_at=now();
    end loop;

    delete from public.haki_inventory
    where product_id = pid
      and product_code <> code;
  end loop;

  result := jsonb_build_object(
    'config', coalesce(p_config,'{}'::jsonb),
    'products', coalesce(p_products,'[]'::jsonb),
    'versionToken', next_version,
    'savedAt', to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'source', 'supabase'
  );

  insert into public.haki_meta(key,value,updated_at)
  values ('catalog_v1',result,now())
  on conflict(key) do update
  set value=excluded.value,updated_at=now();

  return result;
end;
$function$;
revoke all on function public.haki_save_catalog(jsonb,jsonb,text) from public, anon, authenticated;
grant execute on function public.haki_save_catalog(jsonb,jsonb,text) to service_role;

CREATE OR REPLACE FUNCTION public.haki_make_recovery_snapshot(p_date date DEFAULT CURRENT_DATE)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sales jsonb;
  v_inventory jsonb;
  v_expenses jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at), '[]'::jsonb)
    into v_sales
  from public.haki_sales s;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.product_code, i.size), '[]'::jsonb)
    into v_inventory
  from public.haki_inventory i;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at), '[]'::jsonb)
    into v_expenses
  from public.haki_expenses e;

  insert into public.haki_recovery_snapshots(snapshot_date, sales, inventory, expenses, created_at)
  values(p_date, v_sales, v_inventory, v_expenses, now())
  on conflict(snapshot_date) do update
  set sales = excluded.sales,
      inventory = excluded.inventory,
      expenses = excluded.expenses,
      created_at = excluded.created_at;
end;
$function$;
revoke all on function public.haki_make_recovery_snapshot(date) from public, anon, authenticated;
grant execute on function public.haki_make_recovery_snapshot(date) to service_role;

