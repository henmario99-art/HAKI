-- Devuelve las escrituras del panel anterior. Las sesiones ya cerradas no se
-- reabren: basta con volver a iniciar sesión.
grant execute on function public.haki_create_sale(jsonb), public.haki_update_sale(jsonb), public.haki_delete_sale(uuid), public.haki_restore_sale(uuid),
  public.haki_save_catalog(jsonb, jsonb, text), public.haki_set_inventory(text, bigint, jsonb), public.haki_apply_inventory_delta(jsonb, jsonb) to service_role;
revoke update (archived_reason) on public.haki_sales from service_role;
grant insert, update on public.haki_sales to service_role;
grant insert, update, delete on public.haki_expenses, public.haki_inventory, public.haki_meta, public.haki_sessions, public.haki_admins to service_role;
