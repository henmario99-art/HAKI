-- Reversa de 20261208000000_haki_acceso_sin_codigo. Antes, vuelve a desplegar haki-auth con
-- el paso del código (si no, el inicio de sesión falla porque la función ya no existe).
drop function if exists public.haki_login_open(uuid, text);
