-- HAKI · Seguridad 2/4: cada escritura comprueba sesión y permiso, la versión
-- y los importes dentro de la MISMA transacción que guarda. Solo AÑADE objetos
-- (y dos columnas al historial): las funciones anteriores siguen intactas.
-- Reversa: supabase/rollback/20261201000200.sql

alter table public.haki_sales_history add column if not exists actor_id uuid, add column if not exists actor_name text;

-- Igual que la vigente + quién hizo el cambio (vacío si viene del panel anterior).
create or replace function public.haki_log_sale_history()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_action text;
  v_actor uuid := nullif(current_setting('haki.actor_id', true), '')::uuid;
  v_name text := nullif(current_setting('haki.actor_name', true), '');
begin
  if tg_op = 'INSERT' then
    insert into public.haki_sales_history(sale_id, action, after_payload, after_sale_date, after_archived_at, actor_id, actor_name)
    values(new.id, 'created', new.payload, new.sale_date, new.archived_at, v_actor, v_name);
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
      sale_id, action, before_payload, after_payload, before_sale_date, after_sale_date,
      before_archived_at, after_archived_at, actor_id, actor_name
    )
    values(new.id, v_action, old.payload, new.payload, old.sale_date, new.sale_date,
      old.archived_at, new.archived_at, v_actor, v_name);
    return new;
  elsif tg_op = 'DELETE' then
    -- A confirmed purge clears this archived sale's history in the same transaction.
    if old.archived_at is not null and
       current_setting('haki.permanent_sale_id', true) = old.id::text then
      delete from public.haki_sales_history where sale_id = old.id;
      return old;
    end if;
    insert into public.haki_sales_history(sale_id, action, before_payload, before_sale_date, before_archived_at, actor_id, actor_name)
    values(old.id, 'deleted', old.payload, old.sale_date, old.archived_at, v_actor, v_name);
    return old;
  end if;
  return null;
end;
$function$;

-- ---------------------------------------------------------- fotos privadas
create table public.haki_private_photos (
  path text primary key check (path ~ '^paquetes/[A-Za-z0-9._-]{1,200}$' and path !~ '[.][.]'),
  sale_id uuid,
  uploaded_by uuid,
  uploaded_at timestamptz not null default now(),
  bound_at timestamptz
);
create index haki_private_photos_sale_idx on public.haki_private_photos(sale_id);
alter table public.haki_private_photos enable row level security;
revoke all on public.haki_private_photos from public, anon, authenticated, service_role;

-- Las fotos actuales quedan ligadas al pedido que las usa hoy.
insert into public.haki_private_photos(path, sale_id, uploaded_at, bound_at)
select distinct on (p.path) p.path, p.id, p.created_at, now()
from (select substr(payload->>'fotoPaquete', 9) as path, id, created_at from public.haki_sales
      where payload->>'fotoPaquete' ~ '^private:paquetes/[A-Za-z0-9._-]{1,200}$' and payload->>'fotoPaquete' !~ '[.][.]') p
order by p.path, p.created_at
on conflict do nothing;

create or replace function public.haki_photo_register(p_session text, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts;
begin
  a := public.haki_require(p_session);
  if not (a.permissions && array['ventas.editar','ventas.estado']) then
    raise exception 'Tu cuenta no tiene permiso para esta acción.' using errcode = 'HK403';
  end if;
  insert into public.haki_private_photos(path, uploaded_by) values (p_path, a.id);
end $$;

-- ¿Puede esta cuenta abrir ESTA foto de ESTE pedido? (se comprueba antes de firmar)
create or replace function public.haki_photo_authorize(p_session text, p_path text, p_sale uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; v_ok boolean;
begin
  a := public.haki_require(p_session);
  if not ('fotos.ver' = any(a.permissions)) then
    -- Quien acaba de subirla puede revisarla antes de guardar el pedido.
    if not exists (select 1 from public.haki_private_photos p where p.path = p_path and p.sale_id is null
      and p.uploaded_by = a.id and p.uploaded_at > clock_timestamp() - interval '24 hours') then
      raise exception 'Tu cuenta no tiene permiso para esta acción.' using errcode = 'HK403';
    end if;
  end if;
  select exists (
    select 1 from public.haki_private_photos p where p.path = p_path and (
      (p_sale is not null and p.sale_id = p_sale and exists (
        select 1 from public.haki_sales s where s.id = p_sale and s.payload->>'fotoPaquete' = 'private:' || p_path))
      or (p.sale_id is null and p.uploaded_by = a.id and p.uploaded_at > clock_timestamp() - interval '24 hours')
    )) into v_ok;
  if v_ok then perform public.haki_audit_write(a.id, a.name, 'foto.ver', coalesce(p_sale::text, ''), null); end if;
  return v_ok;
end $$;

-- ---------------------------------------------------------- ayudas de venta
create or replace function public.haki_deny(p_message text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  raise exception '%', p_message using errcode = 'HK403';
end $$;

create or replace function public.haki_bad(p_message text) returns void
language plpgsql immutable set search_path = '' as $$
begin
  raise exception '%', p_message using errcode = 'HK400';
end $$;

create or replace function public.haki_num(p_value jsonb, p_max numeric) returns numeric
language plpgsql immutable set search_path = '' as $$
declare n numeric;
begin
  if p_value is null or jsonb_typeof(p_value) not in ('number','string') or (p_value #>> '{}') !~ '^[0-9]{1,7}([.][0-9]{1,6})?$' then
    return null;
  end if;
  n := (p_value #>> '{}')::numeric;
  if n > p_max then return null; end if;
  return n;
end $$;

-- Precio unitario de hoy: en centavos, con el descuento de la prenda o el general.
create or replace function public.haki_unit_price(p_product jsonb, p_config jsonb) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  v_price numeric := public.haki_num(p_product->'precio', 10000);
  v_pct numeric := coalesce(public.haki_num(p_product->'descuento', 90), public.haki_num(p_config->'descuentoGeneral', 90), 0);
begin
  if v_price is null then return null; end if;
  if v_pct <> trunc(v_pct) then v_pct := 0; end if;
  return round(round(v_price * 100) * (100 - v_pct) / 100) / 100;
end $$;

create or replace function public.haki_iso(p_at timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- Deja solo los datos conocidos de un pedido, con su tipo y tamaño.
create or replace function public.haki_clean_sale(p_sale jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v jsonb := '{}'::jsonb;
  k text; m integer; item jsonb; items jsonb := '[]'::jsonb; back jsonb := '[]'::jsonb;
  qty numeric; price numeric; pid numeric;
begin
  if jsonb_typeof(p_sale) <> 'object' then perform public.haki_bad('El pedido no es válido.'); end if;
  if coalesce(p_sale->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then perform public.haki_bad('Falta el identificador de la venta.'); end if;
  v := jsonb_build_object('id', lower(p_sale->>'id'));
  if coalesce(p_sale->>'fecha','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then perform public.haki_bad('Selecciona una fecha para la venta.'); end if;
  for k, m in select * from (values ('numero',20),('fecha',10),('canal',50),('cliente',160),('lugarHorario',320),('entrega',80),
      ('etapaEnvio',30),('estado',20),('dinero',20),('notas',700),('fechaExpress',10),('fechaRetiro',10),('fechaCobro',30),('cobroRetenido',30),
      ('cobroSolicitadoAt',50),('cobroCanceladoAt',50),('destinoDriveId',140),('destinoImagen',600),('fotoPaquete',220),('cambioDe',36),
      ('codigoDescuento',30),('weekStart',10)) f(a,b)
  loop
    if p_sale ? k and jsonb_typeof(p_sale->k) in ('string','number') then
      if length(p_sale->>k) > m then perform public.haki_bad('Un dato del pedido es demasiado largo.'); end if;
      v := v || jsonb_build_object(k, trim(p_sale->>k));
    end if;
  end loop;
  if coalesce(v->>'numero','') <> '' and (v->>'numero') !~ '^HK-[0-9]{1,9}$' then perform public.haki_bad('El número del pedido no es válido.'); end if;
  for k in select * from unnest(array['fechaExpress','fechaRetiro']) loop
    if coalesce(v->>k,'') <> '' and (v->>k) !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' then perform public.haki_bad('Revisa las fechas del pedido.'); end if;
  end loop;
  if coalesce(v->>'estado','Pendiente') not in ('Pendiente','Retirado','Cancelado','No retirado') then perform public.haki_bad('Estado inválido.'); end if;
  if coalesce(v->>'dinero','Pendiente') not in ('Pendiente','En caja','No retiró') then perform public.haki_bad('Estado de dinero inválido.'); end if;
  if coalesce(v->>'etapaEnvio','Pedido tomado') not in ('Pedido tomado','Empacado','Enviado') then perform public.haki_bad('Etapa inválida.'); end if;
  if public.haki_num(coalesce(p_sale->'envio','0'), 1000) is null then perform public.haki_bad('El envío no es válido.'); end if;
  v := v || jsonb_build_object('envio', round(public.haki_num(coalesce(p_sale->'envio','0'), 1000), 2));

  if jsonb_typeof(p_sale->'items') is distinct from 'array' or jsonb_array_length(p_sale->'items') = 0 then perform public.haki_bad('Agrega al menos una prenda a la venta.'); end if;
  if jsonb_array_length(p_sale->'items') > 60 then perform public.haki_bad('El pedido tiene demasiadas líneas.'); end if;
  for item in select * from jsonb_array_elements(p_sale->'items') loop
    qty := public.haki_num(item->'cantidad', 99); price := public.haki_num(item->'precio', 10000); pid := public.haki_num(item->'productId', 9999999);
    if qty is null or qty < 1 or qty <> trunc(qty) or price is null or pid is null or pid < 1 or pid <> trunc(pid)
       or coalesce(upper(trim(item->>'talla')),'') not in ('S','M','L','XL') or length(trim(coalesce(item->>'codigo',''))) not between 1 and 80
       or length(trim(coalesce(item->>'nombre',''))) not between 1 and 180 then
      perform public.haki_bad('Revisa las prendas del pedido.');
    end if;
    items := items || jsonb_build_object('productId', pid::bigint, 'codigo', upper(trim(item->>'codigo')), 'nombre', trim(item->>'nombre'),
      'talla', upper(trim(item->>'talla')), 'cantidad', qty::integer, 'precio', round(price, 2));
  end loop;
  v := v || jsonb_build_object('items', items);

  if jsonb_typeof(p_sale->'prendasDevueltas') = 'array' and jsonb_array_length(p_sale->'prendasDevueltas') > 0 then
    if jsonb_array_length(p_sale->'prendasDevueltas') > 60 then perform public.haki_bad('El pedido tiene demasiadas líneas.'); end if;
    for item in select * from jsonb_array_elements(p_sale->'prendasDevueltas') loop
      qty := public.haki_num(item->'cantidad', 99);
      if qty is null or qty < 1 or qty <> trunc(qty) or coalesce(upper(trim(item->>'talla')),'') not in ('S','M','L','XL')
         or length(trim(coalesce(item->>'codigo',''))) not between 1 and 80 then
        perform public.haki_bad('Revisa la talla y la cantidad de las prendas devueltas.');
      end if;
      back := back || jsonb_build_object('productId', left(coalesce(item->>'productId',''), 80), 'codigo', upper(trim(item->>'codigo')),
        'nombre', left(trim(coalesce(item->>'nombre','')), 180), 'talla', upper(trim(item->>'talla')), 'cantidad', qty::integer);
    end loop;
    v := v || jsonb_build_object('prendasDevueltas', back);
  end if;
  return v;
end $$;

-- Las prendas de un pedido, comparables (código, talla, cantidad y precio).
create or replace function public.haki_lines(p_sale jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(upper(trim(x->>'codigo')), upper(trim(x->>'talla')), coalesce(public.haki_num(x->'cantidad',99),0)::integer, round(coalesce(public.haki_num(x->'precio',10000),0),2))), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_sale->'items','[]'::jsonb)) x
$$;

-- Toma los bloqueos de inventario siempre en el mismo orden (sin interbloqueos).
create or replace function public.haki_lock_stock(p_a jsonb, p_b jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.haki_inventory i
  where (i.product_code, i.size) in (
    select upper(trim(x->>'codigo')), upper(trim(x->>'talla'))
    from jsonb_array_elements(coalesce(p_a->'items','[]'::jsonb) || coalesce(p_a->'prendasDevueltas','[]'::jsonb) || coalesce(p_b->'items','[]'::jsonb)) x)
  order by i.product_code, i.size for update;
end $$;

-- ------------------------------------------------------------ guardar venta
create or replace function public.haki_sale_save(p_session text, p_sale jsonb, p_create boolean, p_expected text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.haki_accounts;
  v jsonb; o jsonb; cat jsonb; cfg jsonb; prod jsonb; item jsonb; original jsonb;
  v_id uuid; v_now timestamptz := clock_timestamp(); v_date date;
  v_adjust jsonb := '[]'::jsonb;
  v_expected numeric; v_units integer; v_sub numeric; v_ship numeric; v_rate numeric; v_meta numeric;
  v_code text; v_code_ok boolean := false; v_exchange boolean; v_entrega text; v_ok boolean; v_changed text[]; v_path text; n integer;
  c jsonb; k text; v_was boolean; v_is boolean;
  cobro constant text[] := array['dinero','fechaCobro','cobroRetenido','cobroSolicitadoAt','cobroCanceladoAt'];
  -- Al editar: lo que falta se borra; lo demás que el pedido ya tenía se conserva.
  optional constant text[] := array['fechaCobro','cobroRetenido','fotoPaquete','codigoDescuento'];
begin
  a := public.haki_require(p_session);
  v := public.haki_clean_sale(p_sale);
  v_id := (v->>'id')::uuid;
  v_date := (v->>'fecha')::date;

  if p_create then
    if not ('ventas.editar' = any(a.permissions)) then perform public.haki_deny('Tu cuenta no tiene permiso para registrar ventas.'); end if;
    if exists (select 1 from public.haki_sales where id = v_id) then
      raise exception 'Este pedido ya estaba guardado; la lista cambió. Revísalo antes de volver a intentarlo.' using errcode = 'HK409';
    end if;
    if coalesce(v->>'dinero','Pendiente') <> 'Pendiente' and not ('cobros.editar' = any(a.permissions)) then
      perform public.haki_deny('Tu cuenta no puede registrar cobros.');
    end if;
  else
    select payload into o from public.haki_sales where id = v_id and archived_at is null for update;
    if o is null then raise exception 'No se encontró la venta.' using errcode = 'HK404'; end if;
    if p_expected is null or p_expected <> coalesce(o->>'updatedAt','') then
      raise exception 'La venta cambió en otro dispositivo. Ya se actualizó: revisa y vuelve a intentarlo.' using errcode = 'HK409';
    end if;
    -- Fijos desde que se creó.
    v := v - 'cambioDe' - 'prendasDevueltas' - 'numero';
    v := (o - optional) || v;
    if coalesce(o->>'numero','') = '' and coalesce(p_sale->>'numero','') ~ '^HK-[0-9]{1,9}$' then
      v := v || jsonb_build_object('numero', p_sale->>'numero');
    end if;
  end if;
  v := v - 'archivedAt' - 'reglaC807' - 'descuentoCodigo';

  if not p_create then
    -- Sin permiso de cobros, el cobro queda como estaba; "No retirado" lo
    -- recuerda y al deshacerlo lo devuelve igual.
    if not ('cobros.editar' = any(a.permissions)) then
      v_was := coalesce(o->>'dinero','') = 'En caja'; v_is := coalesce(v->>'dinero','') = 'En caja';
      v := v - cobro;
      for k in select unnest(cobro) loop if o ? k then v := v || jsonb_build_object(k, o->k); end if; end loop;
      if v_was <> v_is then
        if v_was and v->>'estado' = 'No retirado' and o->>'estado' is distinct from 'No retirado' then
          v := (v - 'fechaCobro') || jsonb_build_object('dinero','Pendiente','cobroRetenido', coalesce(nullif(o->>'fechaCobro',''), o->>'fecha'));
        elsif v_is and o->>'estado' = 'No retirado' and v->>'estado' is distinct from 'No retirado' and coalesce(o->>'cobroRetenido','') <> '' then
          v := (v - 'cobroRetenido') || jsonb_build_object('dinero','En caja','fechaCobro', o->>'cobroRetenido');
        else
          perform public.haki_deny('Tu cuenta no puede cambiar cobros.');
        end if;
      elsif not v_was then
        v := v || jsonb_build_object('dinero', case when p_sale->>'dinero' = 'No retiró' then 'No retiró' else 'Pendiente' end);
      end if;
    end if;
    -- Sin permiso de edición solo se tocan estado, foto y (si puede) el cobro.
    if not ('ventas.editar' = any(a.permissions)) then
      if public.haki_lines(v) <> public.haki_lines(o) or round(coalesce(public.haki_num(o->'envio',1000),0),2) <> (v->>'envio')::numeric
         or exists (select 1 from unnest(array['cliente','lugarHorario','notas','fecha','entrega','codigoDescuento']) f
                    where trim(coalesce(v->>f,'')) <> trim(coalesce(o->>f,''))) then
        perform public.haki_deny('Tu cuenta no puede editar pedidos.');
      end if;
      c := o - cobro;
      for k in select unnest(array['estado','etapaEnvio','fotoPaquete','fechaExpress'] || cobro) loop
        if v ? k then c := c || jsonb_build_object(k, v->k); elsif k <> all(array['estado','etapaEnvio','fechaExpress']) then c := c - k; end if;
      end loop;
      if not ('ventas.estado' = any(a.permissions)) and exists (select 1 from unnest(array['estado','etapaEnvio','fotoPaquete','fechaExpress']) f
          where coalesce(c->>f,'') <> coalesce(o->>f,'')) then
        perform public.haki_deny('Tu cuenta no puede cambiar el estado.');
      end if;
      v := c - 'archivedAt' - 'reglaC807' - 'descuentoCodigo';
      v := v || jsonb_build_object('envio', round(coalesce(public.haki_num(o->'envio',1000),0),2));
    end if;
  end if;

  select value into cat from public.haki_meta where key = 'catalog_v1' for share;
  cfg := coalesce(cat->'config', '{}'::jsonb);
  v_exchange := coalesce(v->>'cambioDe','') <> '';
  if p_create and v_exchange then
    if (v->>'cambioDe') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then perform public.haki_bad('No se encontró el pedido que se cambia.'); end if;
    -- El bloqueo evita devolver dos veces la misma prenda a la vez.
    select payload into original from public.haki_sales where id = (v->>'cambioDe')::uuid for update;
    if original is null then perform public.haki_bad('No se encontró el pedido que se cambia.'); end if;
  elsif p_create then
    v := v - 'prendasDevueltas';
  end if;

  -- Código de creador: debe estar activo cuando se pone o se cambia.
  v_code := coalesce(v->>'codigoDescuento','');
  if v_code <> '' then
    if v_exchange then perform public.haki_bad('Un cambio no lleva código de descuento.'); end if;
    v_code_ok := exists (select 1 from public.haki_meta m, jsonb_array_elements(coalesce(m.value->'discountCodes','[]'::jsonb)) dc
      where m.key = 'admin_extras_v1' and dc->'active' = 'true'::jsonb and upper(regexp_replace(dc->>'code','\s','','g')) = v_code);
    if not v_code_ok and v_code <> coalesce(o->>'codigoDescuento','') then perform public.haki_bad('El código de descuento no es válido.'); end if;
    v_code_ok := true;
  end if;

  -- Precios: los de hoy en el catálogo (o el que ya tenía esa prenda en el pedido).
  for item in select * from jsonb_array_elements(v->'items') loop
    select p into prod from jsonb_array_elements(coalesce(cat->'products','[]'::jsonb)) p
      where upper(trim(p->>'codigo')) = item->>'codigo' limit 1;
    v_ok := o is not null and exists (select 1 from jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) x
      where upper(trim(x->>'codigo')) = item->>'codigo' and round(coalesce(public.haki_num(x->'precio',10000),-1),2) = (item->>'precio')::numeric);
    if v_ok then continue; end if;
    if prod is null then perform public.haki_bad('La prenda ' || (item->>'codigo') || ' ya no está en el catálogo.'); end if;
    if (prod->>'id') is distinct from (item->>'productId') then perform public.haki_bad('Revisa las prendas del pedido.'); end if;
    v_expected := case when v_exchange then 0 else public.haki_unit_price(prod, cfg) end;
    if v_expected is distinct from (item->>'precio')::numeric then
      v_adjust := v_adjust || jsonb_build_object('tipo','precio','codigo',item->>'codigo','esperado',v_expected,'cobrado',(item->>'precio')::numeric);
    end if;
  end loop;

  -- Envío.
  v_ship := (v->>'envio')::numeric;
  v_entrega := lower(coalesce(nullif(v->>'entrega',''),'Pedido Express'));
  select sum((x->>'cantidad')::integer), sum((x->>'cantidad')::integer * (x->>'precio')::numeric) into v_units, v_sub from jsonb_array_elements(v->'items') x;
  if o is not null and round(coalesce(public.haki_num(o->'envio',1000),-1),2) = v_ship and lower(coalesce(o->>'entrega','')) = v_entrega then
    null; -- sin cambio
  elsif v_code_ok and v_entrega like '%pedido%express%' then
    if v_ship <> 0 then v_adjust := v_adjust || jsonb_build_object('tipo','envio','esperado',0,'cobrado',v_ship); end if;
  elsif v_exchange then
    -- Cambio: hasta el doble del envío original (ida y vuelta).
    if o is not null then select payload into original from public.haki_sales where id::text = lower(v->>'cambioDe'); end if;
    v_expected := 2 * coalesce(public.haki_num(original->'envio',1000), 0);
    if v_ship <> v_expected then v_adjust := v_adjust || jsonb_build_object('tipo','envio','esperado',v_expected,'cobrado',v_ship); end if;
  elsif v_entrega like '%c807%' then
    if v_ship <> 4.50 then v_adjust := v_adjust || jsonb_build_object('tipo','envio','esperado',4.50,'cobrado',v_ship); end if;
  elsif v_entrega like '%pedido%express%' then
    v_rate := coalesce(public.haki_num(cfg->'envioCosto',1000), 1);
    v_meta := coalesce(nullif(public.haki_num(cfg->'envioMeta',100000), 0), 70);
    v_expected := case when v_sub >= v_meta then 0 when coalesce(cfg->>'envioPorPrenda','') = 'true' then v_rate * v_units else v_rate end;
    -- v_rate solo: es el envío con que nace el pedido en el panel.
    if v_ship not in (v_expected, v_rate) then v_adjust := v_adjust || jsonb_build_object('tipo','envio','esperado',v_expected,'cobrado',v_ship); end if;
  elsif v_ship > 10 then
    -- Delivery y Otro no tienen tarifa fija: hasta $10 sin autorización.
    v_adjust := v_adjust || jsonb_build_object('tipo','envio','esperado',10,'cobrado',v_ship);
  end if;
  if jsonb_array_length(v_adjust) > 0 and not ('ventas.ajustar' = any(a.permissions)) then
    if v_adjust->0->>'tipo' = 'envio' then
      perform public.haki_deny('Ese envío no es el de la tarifa. Pide a una cuenta autorizada que haga el ajuste.');
    end if;
    perform public.haki_deny('El precio de una prenda cambió o no es el del catálogo. Vuelve a abrir el pedido, o pide el ajuste a una cuenta autorizada.');
  end if;

  -- Foto del paquete: solo una subida por esta cuenta o la que ya es de este pedido.
  if coalesce(v->>'fotoPaquete','') <> '' and (v->>'fotoPaquete') is distinct from (o->>'fotoPaquete') then
    if (v->>'fotoPaquete') !~ '^private:paquetes/[A-Za-z0-9._-]{1,200}$' then perform public.haki_bad('La foto del paquete no es válida. Toma otra.'); end if;
    v_path := substr(v->>'fotoPaquete', 9);
    update public.haki_private_photos set sale_id = v_id, bound_at = v_now
    where path = v_path and (sale_id = v_id or (sale_id is null and uploaded_by = a.id and uploaded_at > v_now - interval '24 hours'));
    if not found then perform public.haki_bad('La foto del paquete no es válida. Toma otra.'); end if;
  end if;

  v := public.haki_prepare_sale(v, o);

  if not p_create then
    select coalesce(array_agg(u.f order by u.f), '{}') into v_changed from (select jsonb_object_keys(v) f union select jsonb_object_keys(o)) u
      where coalesce(nullif(v->u.f,'null'::jsonb),'""'::jsonb) is distinct from coalesce(nullif(o->u.f,'null'::jsonb),'""'::jsonb)
        and u.f not in ('updatedAt','createdAt','subtotal','total','comisionC807','costoGuiaC807','id','reglaC807','descuentoCodigo','archivedAt');
    if coalesce(o->>'updatedAt','') >= public.haki_iso(v_now) then v_now := (o->>'updatedAt')::timestamptz + interval '1 millisecond'; end if;
  end if;

  v := v || jsonb_build_object('id', v_id::text,
    'createdAt', coalesce(o->>'createdAt', public.haki_iso(v_now)), 'updatedAt', public.haki_iso(v_now));

  -- Inventario, en la misma transacción y ya bloqueado.
  perform public.haki_lock_stock(o, v);
  if p_create and v_exchange and jsonb_typeof(v->'prendasDevueltas') = 'array' then
    for item in select jsonb_build_object('codigo', x->>'codigo', 'talla', x->>'talla', 'cantidad', sum((x->>'cantidad')::integer))
      from jsonb_array_elements(v->'prendasDevueltas') x group by x->>'codigo', x->>'talla' loop
      select coalesce(sum((x->>'cantidad')::integer), 0) into n from jsonb_array_elements(original->'items') x
        where upper(trim(x->>'codigo')) = item->>'codigo' and upper(trim(x->>'talla')) = item->>'talla';
      select n - coalesce(sum((x->>'cantidad')::integer), 0) into n from public.haki_sales s,
        jsonb_array_elements(case when jsonb_typeof(s.payload->'prendasDevueltas') = 'array' then s.payload->'prendasDevueltas' else '[]'::jsonb end) x
        where lower(s.payload->>'cambioDe') = lower(v->>'cambioDe') and upper(x->>'codigo') = item->>'codigo' and upper(x->>'talla') = item->>'talla';
      if (item->>'cantidad')::integer > n then
        perform public.haki_bad('Solo puedes devolver prendas del pedido original, sin pasar de lo que llevó.');
      end if;
      update public.haki_inventory set quantity = quantity + (item->>'cantidad')::integer, updated_at = v_now
        where product_code = item->>'codigo' and size = item->>'talla';
      if not found then perform public.haki_bad('No existe inventario para la prenda devuelta.'); end if;
    end loop;
  end if;
  perform public.haki_apply_inventory_delta(o, v);

  if p_create then
    insert into public.haki_sales(id, sale_date, payload, created_at, updated_at) values (v_id, v_date, v, v_now, v_now);
  else
    update public.haki_sales set sale_date = v_date, payload = v, updated_at = v_now where id = v_id;
  end if;
  perform public.haki_audit_write(a.id, a.name, case when p_create then 'venta.crear' else 'venta.editar' end, v_id::text,
    case when p_create then '{}'::jsonb else jsonb_build_object('campos', to_jsonb(v_changed)) end);
  if jsonb_array_length(v_adjust) > 0 then
    perform public.haki_audit_write(a.id, a.name, 'venta.ajuste', v_id::text, jsonb_build_object('ajustes', v_adjust));
  end if;
  return v;
exception when unique_violation then
  raise exception 'Este pedido ya estaba guardado; la lista cambió. Revísalo antes de volver a intentarlo.' using errcode = 'HK409';
end $$;

create or replace function public.haki_sale_archive(p_session text, p_id uuid, p_expected text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; o jsonb; r jsonb;
begin
  a := public.haki_require(p_session, 'ventas.archivar');
  select payload into o from public.haki_sales where id = p_id and archived_at is null for update;
  if o is null then raise exception 'No se encontró la venta activa; la lista cambió.' using errcode = 'HK409'; end if;
  if p_expected is null or p_expected <> coalesce(o->>'updatedAt','') then
    raise exception 'La venta cambió en otro dispositivo. Ya se actualizó: revisa y vuelve a intentarlo.' using errcode = 'HK409';
  end if;
  perform public.haki_lock_stock(o, null);
  r := public.haki_delete_sale(p_id);
  perform public.haki_audit_write(a.id, a.name, 'venta.archivar', p_id::text, null);
  return r;
end $$;

create or replace function public.haki_sale_restore(p_session text, p_id uuid, p_archived_at timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; o jsonb; v_at timestamptz; r jsonb; v_iso text;
begin
  a := public.haki_require(p_session, 'ventas.archivar');
  select payload, archived_at into o, v_at from public.haki_sales where id = p_id for update;
  if v_at is null or p_archived_at is null or date_trunc('milliseconds', v_at) <> date_trunc('milliseconds', p_archived_at) then
    raise exception 'La venta archivada cambió. Actualiza la lista.' using errcode = 'HK409';
  end if;
  perform public.haki_lock_stock(o, null);
  r := public.haki_restore_sale(p_id);
  -- La versión devuelta es también la guardada.
  update public.haki_sales set payload = r where id = p_id;
  perform public.haki_audit_write(a.id, a.name, 'venta.restaurar', p_id::text, null);
  return r;
end $$;

-- Borrado definitivo: permiso propio + código MFA reciente + registro.
-- SECURITY INVOKER a propósito: el bloqueo de borrado exige service_role.
create or replace function public.haki_sale_purge(p_session text, p_id uuid, p_archived_at timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare v_at timestamptz;
begin
  perform public.haki_authorize_action(p_session, 'ventas.borrar', true, 'venta.borrar', p_id::text);
  select archived_at into v_at from public.haki_sales where id = p_id for update;
  if v_at is null or p_archived_at is null or date_trunc('milliseconds', v_at) <> date_trunc('milliseconds', p_archived_at) then
    raise exception 'La venta cambió. Actualiza Archivadas antes de borrarla.' using errcode = 'HK409';
  end if;
  return public.haki_permanently_delete_archived_sale(p_id, v_at);
end $$;

-- ------------------------------------------------------------------ gastos
create or replace function public.haki_expense_save(p_session text, p_expense jsonb, p_create boolean, p_expected text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; v jsonb; o jsonb; v_id uuid; v_now timestamptz := clock_timestamp(); v_amount numeric; k text; m integer;
begin
  a := public.haki_require(p_session, 'gastos.editar');
  v_amount := public.haki_num(p_expense->'monto', 1000000);
  if coalesce(p_expense->>'id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or coalesce(p_expense->>'fecha','') !~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
     or v_amount is null or v_amount <= 0 then perform public.haki_bad('Gasto inválido.'); end if;
  v_id := (p_expense->>'id')::uuid;
  v := jsonb_build_object('id', v_id::text, 'fecha', p_expense->>'fecha', 'monto', round(v_amount, 2));
  for k, m in select * from (values ('categoria',60),('descripcion',300),('metodo',60),('notas',700)) f(x,y) loop
    if length(coalesce(p_expense->>k,'')) > m then perform public.haki_bad('Un dato del gasto es demasiado largo.'); end if;
    v := v || jsonb_build_object(k, coalesce(p_expense->>k,''));
  end loop;
  if p_create then
    v := v || jsonb_build_object('createdAt', public.haki_iso(v_now), 'updatedAt', public.haki_iso(v_now));
    begin
      insert into public.haki_expenses(id, expense_date, payload, created_at, updated_at) values (v_id, (v->>'fecha')::date, v, v_now, v_now);
    exception when unique_violation then
      raise exception 'Este gasto ya estaba guardado; la lista cambió.' using errcode = 'HK409';
    end;
  else
    select payload into o from public.haki_expenses where id = v_id for update;
    if o is null then raise exception 'No se encontró el gasto.' using errcode = 'HK404'; end if;
    if p_expected is null or p_expected <> coalesce(o->>'updatedAt','') then
      raise exception 'El gasto cambió en otro dispositivo. Ya se actualizó: revisa y vuelve a intentarlo.' using errcode = 'HK409';
    end if;
    if coalesce(o->>'updatedAt','') >= public.haki_iso(v_now) then v_now := (o->>'updatedAt')::timestamptz + interval '1 millisecond'; end if;
    v := o || v || jsonb_build_object('createdAt', coalesce(o->>'createdAt', public.haki_iso(v_now)), 'updatedAt', public.haki_iso(v_now));
    update public.haki_expenses set expense_date = (v->>'fecha')::date, payload = v, updated_at = v_now where id = v_id;
  end if;
  perform public.haki_audit_write(a.id, a.name, case when p_create then 'gasto.crear' else 'gasto.editar' end, v_id::text, null);
  return v;
end $$;

create or replace function public.haki_expense_delete(p_session text, p_id uuid, p_expected text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; o jsonb;
begin
  a := public.haki_require(p_session, 'gastos.editar');
  select payload into o from public.haki_expenses where id = p_id for update;
  if o is null or p_expected is null or p_expected <> coalesce(o->>'updatedAt','') then
    raise exception 'El gasto cambió en otro dispositivo. Actualiza la lista.' using errcode = 'HK409';
  end if;
  delete from public.haki_expenses where id = p_id;
  perform public.haki_audit_write(a.id, a.name, 'gasto.borrar', p_id::text, jsonb_build_object('gasto', o));
end $$;

-- --------------------------------------------------------- datos compartidos
create or replace function public.haki_extras_save(p_session text, p_value jsonb, p_expected timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.haki_accounts; o jsonb; v_at timestamptz; v jsonb; k text; v_perm text; v_changed text[] := '{}';
begin
  a := public.haki_require(p_session);
  insert into public.haki_meta(key, value) values ('admin_extras_v1', '{}') on conflict do nothing;
  select value, updated_at into o, v_at from public.haki_meta where key = 'admin_extras_v1' for update;
  if p_expected is null or date_trunc('milliseconds', v_at) <> date_trunc('milliseconds', p_expected) then
    raise exception 'Estos datos cambiaron en otro dispositivo. Ya se actualizaron: revisa y vuelve a intentarlo.' using errcode = 'HK409';
  end if;
  if jsonb_typeof(p_value) <> 'object' or length(p_value::text) > 400000 then perform public.haki_bad('Los datos no son válidos.'); end if;
  v := o;
  -- "members" eran cuentas simuladas: ya no se escriben desde aquí.
  foreach k in array array['theme','design','profile','blacklist','discountCodes'] loop
    if not (p_value ? k) or (p_value->k) is not distinct from (o->k) then continue; end if;
    v_perm := case k when 'blacklist' then 'ventas.editar' when 'discountCodes' then 'descuentos.editar' when 'profile' then 'ajustes.editar' end;
    if v_perm is not null and not (v_perm = any(a.permissions)) then
      -- Sin "ventas.ver" esos datos no se le envían: se conserva lo guardado.
      if k in ('blacklist','discountCodes') and not ('ventas.ver' = any(a.permissions)) then continue; end if;
      perform public.haki_deny('Tu cuenta no tiene permiso para cambiar esto.');
    end if;
    if k = 'discountCodes' and (jsonb_typeof(p_value->k) <> 'array' or exists (
      select 1 from jsonb_array_elements(p_value->k) c where coalesce(c->>'code','') !~ '^[A-Z0-9_-]{2,30}$' or jsonb_typeof(c->'active') is distinct from 'boolean')) then
      perform public.haki_bad('Revisa los códigos de descuento.');
    end if;
    v := v || jsonb_build_object(k, p_value->k);
    v_changed := v_changed || k;
  end loop;
  if cardinality(v_changed) > 0 then
    v_at := greatest(clock_timestamp(), v_at + interval '1 millisecond');
    update public.haki_meta set value = v, updated_at = v_at where key = 'admin_extras_v1';
    perform public.haki_audit_write(a.id, a.name, 'ajustes.guardar', '', jsonb_build_object('campos', to_jsonb(v_changed)));
  end if;
  return jsonb_build_object('updatedAt', v_at);
end $$;

-- ---------------------------------------------------------------- catálogo
create or replace function public.haki_catalog_lock(p_expected text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cat jsonb;
begin
  select value into cat from public.haki_meta where key = 'catalog_v1' for update;
  if cat is null or coalesce(p_expected,'') <> coalesce(cat->>'versionToken','') then
    raise exception 'El catálogo cambió desde que lo abriste. Recarga antes de guardar para conservar los cambios recientes.' using errcode = 'HK409';
  end if;
  return cat;
end $$;

create or replace function public.haki_catalog_save(p_session text, p_products jsonb, p_expected text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; cat jsonb; r jsonb; v_ids bigint[]; s text; p jsonb; v_changed jsonb;
begin
  a := public.haki_require(p_session, 'catalogo.editar');
  cat := public.haki_catalog_lock(p_expected);
  if jsonb_typeof(p_products) <> 'array' or jsonb_array_length(p_products) not between 1 and 1000 or length(p_products::text) > 2000000 then
    perform public.haki_bad('El catálogo no es válido.');
  end if;
  if exists (select 1 from jsonb_array_elements(p_products) x where jsonb_typeof(x) <> 'object' or coalesce(x->>'id','') !~ '^[1-9][0-9]{0,8}$'
       or coalesce(x->>'codigo','') !~ '^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ ._:/#-]{0,80}$' or public.haki_num(coalesce(x->'precio','0'), 10000) is null
       or length(coalesce(x->>'nombre','')) > 180 or (x ? 'descuento' and coalesce(public.haki_num(x->'descuento', 90), -1) <> trunc(coalesce(public.haki_num(x->'descuento', 90), -2)))) then
    perform public.haki_bad('Revisa el código, el precio y el descuento de las prendas.');
  end if;
  select array_agg((x->>'id')::bigint) into v_ids from jsonb_array_elements(p_products) x;
  if (select count(distinct i) from unnest(v_ids) i) <> cardinality(v_ids) then perform public.haki_bad('Hay prendas repetidas.'); end if;
  if exists (select 1 from (select upper(trim(x->>'codigo')) c from jsonb_array_elements(p_products) x where trim(coalesce(x->>'codigo','')) <> '') q group by c having count(*) > 1)
    and not exists (select 1 from (select upper(trim(x->>'codigo')) c from jsonb_array_elements(cat->'products') x where trim(coalesce(x->>'codigo','')) <> '') q group by c having count(*) > 1) then
    perform public.haki_bad('Ya hay otra prenda con ese código.');
  end if;
  -- Nunca se pierde una prenda por guardar una lista incompleta.
  if exists (select 1 from jsonb_array_elements(coalesce(cat->'products','[]'::jsonb)) x where not ((x->>'id')::bigint = any(v_ids))) then
    perform public.haki_bad('La lista no trae todas las prendas. Recarga antes de guardar.');
  end if;
  select coalesce(jsonb_agg(x->>'codigo'), '[]'::jsonb) into v_changed from jsonb_array_elements(p_products) x
    where not exists (select 1 from jsonb_array_elements(coalesce(cat->'products','[]'::jsonb)) y where y = x);
  r := public.haki_save_catalog(coalesce(cat->'config','{}'::jsonb), p_products, p_expected);
  -- Una prenda nueva nace con sus tallas en cero.
  for p in select x from jsonb_array_elements(p_products) x where trim(coalesce(x->>'codigo','')) <> ''
    and not exists (select 1 from jsonb_array_elements(coalesce(cat->'products','[]'::jsonb)) y where y->>'id' = x->>'id') loop
    foreach s in array array['S','M','L','XL'] loop
      insert into public.haki_inventory(product_code, size, product_id, quantity) values (upper(trim(p->>'codigo')), s, (p->>'id')::bigint, 0) on conflict do nothing;
    end loop;
  end loop;
  perform public.haki_audit_write(a.id, a.name, 'catalogo.guardar', '', jsonb_build_object('prendas', v_changed));
  return r;
end $$;

create or replace function public.haki_store_config_save(p_session text, p_patch jsonb, p_expected text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; cat jsonb; r jsonb; v_only_discount boolean;
begin
  if jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb or length(p_patch::text) > 200000 then perform public.haki_bad('No hay cambios para guardar.'); end if;
  v_only_discount := p_patch - 'descuentoGeneral' = '{}'::jsonb;
  a := public.haki_require(p_session, case when v_only_discount then 'descuentos.editar' else 'tienda.editar' end);
  if p_patch ? 'descuentoGeneral' then
    a := public.haki_require(p_session, 'descuentos.editar');
    if coalesce(public.haki_num(p_patch->'descuentoGeneral', 90), -1) <> trunc(coalesce(public.haki_num(p_patch->'descuentoGeneral', 90), -2)) then
      perform public.haki_bad('El descuento debe ser de 0 a 90 %.');
    end if;
  end if;
  cat := public.haki_catalog_lock(p_expected);
  r := public.haki_save_catalog(coalesce(cat->'config','{}'::jsonb) || p_patch, coalesce(cat->'products','[]'::jsonb), p_expected);
  perform public.haki_audit_write(a.id, a.name, 'tienda.guardar', '', jsonb_build_object('campos', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)));
  return r;
end $$;

create or replace function public.haki_inventory_save(p_session text, p_code text, p_product_id bigint, p_stock jsonb, p_expected jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.haki_accounts; s text; v_stock jsonb := '{}'::jsonb; v_code text := upper(trim(coalesce(p_code,''))); r jsonb;
begin
  a := public.haki_require(p_session, 'inventario.editar');
  if jsonb_typeof(p_expected) is distinct from 'object' then perform public.haki_bad('Recarga el inventario antes de guardar.'); end if;
  foreach s in array array['S','M','L','XL'] loop
    if coalesce(public.haki_num(p_stock->s, 99999), -1) <> trunc(coalesce(public.haki_num(p_stock->s, 99999), -2)) then
      perform public.haki_bad('Las cantidades deben ser números enteros de cero o más.');
    end if;
    if public.haki_num(coalesce(p_expected->s,'0'), 99999) is null then perform public.haki_bad('Recarga el inventario antes de guardar.'); end if;
    v_stock := v_stock || jsonb_build_object(s, public.haki_num(p_stock->s, 99999)::integer);
  end loop;
  if v_code = '' or not (exists (select 1 from public.haki_inventory where product_code = v_code)
     or exists (select 1 from public.haki_meta m, jsonb_array_elements(m.value->'products') p where m.key = 'catalog_v1' and upper(trim(p->>'codigo')) = v_code)) then
    perform public.haki_bad('No se encontró la prenda.');
  end if;
  r := public.haki_set_inventory(v_code, p_product_id, v_stock || jsonb_build_object('__expected', p_expected));
  perform public.haki_audit_write(a.id, a.name, 'inventario.guardar', v_code, jsonb_build_object('antes', p_expected, 'despues', v_stock));
  return r;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_photo_register','haki_photo_authorize','haki_deny','haki_bad','haki_num','haki_unit_price','haki_iso',
      'haki_clean_sale','haki_lines','haki_lock_stock','haki_sale_save','haki_sale_archive','haki_sale_restore','haki_sale_purge','haki_expense_save','haki_expense_delete',
      'haki_extras_save','haki_catalog_lock','haki_catalog_save','haki_store_config_save','haki_inventory_save') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('haki_photo_register','haki_photo_authorize','haki_sale_save','haki_sale_archive','haki_sale_restore',
      'haki_sale_purge','haki_expense_save','haki_expense_delete','haki_extras_save','haki_catalog_save','haki_store_config_save','haki_inventory_save') loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- El almacén privado acepta solo imágenes de hasta 8 MB.
update storage.buckets set file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id = 'haki-private';
