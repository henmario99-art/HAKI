-- HAKI · Seguridad 4/4: CIERRE. Se aplica al final, con el panel nuevo ya en uso.
-- Aplicado en producción el 02/12/2026 (migración 20261202055013_haki_cierre_acceso_anterior).
-- Cierra todas las sesiones del acceso anterior (invalidación de sesiones
-- activas) y quita a service_role las escrituras sin sesión ni versión.
-- Está fuera de migrations/ para que no se aplique por accidente antes de tiempo.
-- Reversa: supabase/rollback/cierre_acceso_anterior.sql
update public.haki_sessions set expires_at = now() where expires_at > now();

revoke execute on function public.haki_create_sale(jsonb) from service_role;
revoke execute on function public.haki_update_sale(jsonb) from service_role;
revoke execute on function public.haki_delete_sale(uuid) from service_role;
revoke execute on function public.haki_restore_sale(uuid) from service_role;
revoke execute on function public.haki_save_catalog(jsonb, jsonb, text) from service_role;
revoke execute on function public.haki_set_inventory(text, bigint, jsonb) from service_role;
revoke execute on function public.haki_apply_inventory_delta(jsonb, jsonb) from service_role;
-- haki_permanently_delete_archived_sale se conserva: haki_sale_purge la usa
-- como service_role después de comprobar permiso y MFA.
revoke insert, update on public.haki_sales from service_role;
-- El borrado definitivo bloquea la fila (FOR UPDATE): basta una columna.
grant update (archived_reason) on public.haki_sales to service_role;
revoke insert, update, delete on public.haki_expenses, public.haki_inventory, public.haki_meta, public.haki_sessions, public.haki_admins from service_role;
