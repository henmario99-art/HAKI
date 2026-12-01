-- Réplica mínima del esquema de producción ANTES de las correcciones
-- (leída el 2026-12-01). Solo para el entorno de pruebas aislado.
do $r$ begin create role anon nologin noinherit; exception when duplicate_object then null; end $r$;
do $r$ begin create role authenticated nologin noinherit; exception when duplicate_object then null; end $r$;
do $r$ begin create role service_role nologin noinherit bypassrls; exception when duplicate_object then null; end $r$;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema public, extensions to anon, authenticated, service_role;

create table public.haki_admins (email text primary key check (email = lower(email)), created_at timestamptz not null default now());
create table public.haki_inventory (
  product_code text not null,
  size text not null check (size in ('S','M','L','XL')),
  product_id bigint,
  quantity integer not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_code, size)
);
create index haki_inventory_product_id_idx on public.haki_inventory(product_id);
create table public.haki_sales (
  id uuid primary key,
  sale_date date not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_reason text
);
create index haki_sales_sale_date_idx on public.haki_sales(sale_date desc);
create table public.haki_expenses (
  id uuid primary key,
  expense_date date not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.haki_meta (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create table public.haki_sessions (
  token_hash text primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create table public.haki_sales_history (
  id bigint generated always as identity primary key,
  sale_id uuid not null,
  action text not null check (action in ('baseline','created','updated','archived','restored','deleted')),
  before_payload jsonb, after_payload jsonb,
  before_sale_date date, after_sale_date date,
  before_archived_at timestamptz, after_archived_at timestamptz,
  changed_at timestamptz not null default now()
);
create table public.haki_recovery_snapshots (
  snapshot_date date primary key, sales jsonb not null, inventory jsonb not null, expenses jsonb not null,
  created_at timestamptz not null default now()
);
create table public.haki_agencies (
  carrier text primary key, items jsonb not null default '[]', refreshed_at timestamptz,
  attempted_at timestamptz not null default '2000-01-01', last_error text
);

do $$ declare t text; begin
  foreach t in array array['haki_admins','haki_inventory','haki_sales','haki_expenses','haki_meta','haki_sessions','haki_sales_history','haki_recovery_snapshots','haki_agencies'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select, insert, update, delete on public.haki_admins, public.haki_inventory, public.haki_sales, public.haki_expenses, public.haki_meta, public.haki_sessions, public.haki_agencies to service_role;
grant select on public.haki_sales_history, public.haki_recovery_snapshots to service_role;

-- Storage (solo lo que usan las migraciones).
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
insert into storage.buckets values ('haki-public','haki-public',true,8388608,array['image/jpeg','image/png','image/webp','image/gif']),('haki-private','haki-private',false,null,null);
