# HAKI · Plan de despliegue de la auditoría de seguridad

Rama: `seguridad/auditoria-2026-12` (parte de `main` 6278d9a). Todo se probó en un entorno
aislado (Postgres 17 y Deno locales, datos ficticios) con `pruebas/`.

**Avance en producción**

- 02/12/2026 00:10–00:14 UTC: aplicadas las migraciones `20261202001048_haki_cuentas_sesiones`
  y `20261202001405_haki_operaciones_seguras` (paso 1). Cada función y tabla nueva coincide con
  la base de prueba (huella md5 de su definición, 53 de 53), y las 7 funciones existentes de las
  que dependen también. Ventas, historial e inventario quedaron idénticos (mismo recuento y
  huella); el panel actual, sus sesiones, la tienda y el catálogo público siguen funcionando.
- 02/12/2026: secretos puestos por el dueño en Supabase, Vault y Netlify; comprobados sin verlos
  (cada función responde lo esperado con el valor correcto). GitHub Pages desactivado (paso 0).
- 02/12/2026 04:54 UTC: migración `20261202045452_haki_agencias_programador` (con la espera de
  30 s que ya tenía el trabajo diario). `haki-auth` y `haki-agencias` desplegadas; el programador
  envía `x-haki-cron-secret` y la función responde 200.
- 02/12/2026: `HAKI_PROXY_SECRET` de Netlify comprobado en el Deploy Preview (la primera vez no
  coincidía; corregido). Desplegadas `haki-operations` (v18) y `haki-admin-v2` (v14). El catálogo
  público sigue con 75 productos y las mismas 83 claves de ajustes; la disponibilidad pasó de 162
  a 150 entradas porque ya no incluye borradores. PR #14 fusionado (97b6455).
- Comprobado en producción: `/admin-nuevo/` sirve el panel nuevo con CSP, `X-Frame-Options: DENY`,
  `noindex` y `no-store`; `/admin/` redirige al panel nuevo; `package.json`, `netlify.toml`,
  `supabase/`, `panel/`, `README.md` y `seguridad/` dan 404; la tienda carga con fotos, precios y
  tallas y conserva su `noindex`; `/app/` responde; un código de descuento real es válido y uno
  inventado no; agencias responde; el acceso del panel rechaza otro origen (403).
- 02/12/2026 05:27 UTC: cuenta de propietario creada con invitación de 24 h (paso 4). La primera
  prueba falló porque `HAKI_MFA_KEY` de Supabase no coincidía con la generada; el dueño la corrigió
  y la invitación se acepta por el sitio (sin gastarla).
- 02/12/2026: el dueño entró con la invitación (cuenta activa con MFA) (paso 6).
- 02/12/2026 05:50 UTC: con su aprobación expresa, aplicado el cierre (paso 7) como migración
  `20261202055013_haki_cierre_acceso_anterior` (mismo contenido que
  `supabase/pendientes/cierre_acceso_anterior.sql`). Se cerraron las 5 sesiones vivas del acceso
  anterior; la sesión del panel nuevo siguió abierta. Ventas, gastos, inventario y catálogo
  quedaron idénticos (misma huella md5). service_role ya no puede insertar ventas, escribir en
  `haki_meta`/inventario/gastos ni llamar a las funciones viejas de escritura; las funciones
  nuevas y `haki_agencies` siguen funcionando. Tienda, descuentos, catálogo y agencias responden igual.
- Pendiente del dueño: borrar `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` y `GITHUB_TOKEN` de Netlify,
  guardar los secretos en su gestor y borrar el archivo local. Opcionales: pasos 8 y 9.

## 1. Estado de los 13 hallazgos

"Verificado" = comprobado con una prueba que falla con el código anterior y pasa con el nuevo,
en el entorno aislado. "Preparado" = listo, pero depende de un ajuste de cuenta que no puedo hacer.

| # | Hallazgo | Estado | Dónde se comprueba |
|---|---|---|---|
| 1 | Token persistente del panel | **Verificado.** Sesión solo en cookie `__Host-haki_admin` (HttpOnly, Secure, SameSite=Strict); el JavaScript no la ve; inactividad 60 min, máximo 12 h; cerrar sesión la revoca en el servidor; desactivar la cuenta o rotar `HAKI_SESSION_SECRET`/`HAKI_PROXY_SECRET` corta haki-admin-v2 **y** haki-operations. El panel borra el token viejo de localStorage al abrir. | 20-backends «HALLAZGO 1…DOS backends», 30-sitio, 50-panel |
| 2 | `moneda` y plantillas con HTML | **Verificado** en catálogo web e instalable (`moneda` validada, `esc()` en complementos y portada, WhatsApp solo dígitos). **Preparado:** panel en su propio origen (`sites/panel/`), ver §4 paso 8. | 40-tienda (4 pruebas fallan con el código anterior) |
| 3 | Cuentas individuales, MFA, intentos, permisos, registro | **Verificado** con TOTP + códigos de recuperación (no passkeys), límite por cuenta y dirección, permisos por función, registro por operador, verificación reciente (5 min) para exportar, invitar, fotos y borrado definitivo. | 10-base, 20-backends, 50-panel |
| 4 | Protección de `main` | **Preparado:** `.github/rulesets/main.json`, `.github/CODEOWNERS`, CI `revisar.yml`. Aplicarlo es un ajuste de GitHub (§4 paso 9). | — |
| 5 | Respaldo estático con borradores | **Verificado:** `productos.js` se genera solo con publicados (75, 0 borradores) con `scripts/catalogo-estatico.mjs`; la API pública no muestra borradores. Copias históricas en §5. | 30-sitio «HALLAZGO 5», 20-backends «HALLAZGO 5 y 7» |
| 6 | CSP, anti-marco, Referrer-Policy | **Verificado** en el entorno de prueba para páginas del panel, redirección `/admin/` y funciones; el panel funciona con la CSP sin violaciones. Cabeceras comprobadas también en producción (02/12/2026). | 50-panel «HALLAZGO 6», 30-sitio «cabeceras» |
| 7 | Campos públicos y cantidades | **Verificado:** la tienda recibe disponibilidad por talla y «última unidad», nunca cantidades ni campos internos. | 20-backends «HALLAZGO 7» |
| 8 | Límites de petición, tamaño y tiempo | **Verificado** en login, catálogo, descuentos e imágenes; las llamadas directas a Supabase sin el secreto del sitio se rechazan. Los límites públicos viven en memoria por instancia (ver riesgos). | 20-backends «HALLAZGO 8», 30-sitio |
| 9 | Fotos privadas, subidas, respaldos y borrado | **Verificado:** foto ligada a su pedido, enlace de 2 min, el servidor elige el destino, exportar y borrar definitivo por rol con MFA reciente y registro. | 20-backends «HALLAZGO 9…» |
| 10 | Revalidar la venta | **Verificado:** stock, precios, descuentos, envíos y C807 se recalculan en el servidor; los ajustes manuales necesitan permiso y quedan registrados; versión y escritura en una sola operación. | 10-base «venta…», «concurrencia…» |
| 11 | Refresco de agencias | **Verificado:** solo el programador (`x-haki-cron-secret`); la lectura sigue pública. | 20-backends «HALLAZGO 11» |
| 12 | Errores y validación de imágenes | **Verificado:** mensaje genérico al cliente, el registro no guarda secretos ni datos de compradores, el tamaño se corta antes de decodificar y se valida el contenido real (probado con 276 imágenes del repo). | 20-backends «HALLAZGO 12» |
| 13 | Retención, compilados viejos, lockfile | **Verificado:** limpieza de sesiones/retos/intentos (`haki_retention`), `admin-nuevo/` solo con el compilado actual (se quitaron 65 JS viejos), `scripts/build-site.mjs` publica solo una lista permitida en `dist/` (ya no salen `supabase/`, `package.json`, pruebas), el código del panel está en `panel/` con `package-lock.json`. | 10-base «retención», `node scripts/revisar.mjs` |

## 2. Qué toca cada servicio

| Servicio | Ajuste | ¿Quién? |
|---|---|---|
| Supabase | Migraciones 100/200/300, secretos de Edge Functions, secreto en Vault, desplegar 4 funciones, primera cuenta, cierre final | Tú (o yo con tu aprobación, con el conector de Supabase) |
| Netlify | Variable `HAKI_PROXY_SECRET`, fusionar el PR (despliegue automático), opcional segundo sitio del panel | Tú (configuración de la cuenta) |
| GitHub | Desactivar Pages, importar el ruleset, fusionar el PR | Tú (dueño del repositorio) |
| DNS | Solo si el panel va a un dominio propio (CNAME a Netlify) | Tú |

## 3. Secretos nuevos

Genera cada uno en PowerShell (32 bytes aleatorios):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

| Nombre | Dónde | Notas |
|---|---|---|
| `HAKI_PROXY_SECRET` | Supabase (Edge Functions → Secrets) **y** Netlify (Site configuration → Environment variables) | Mismo valor en los dos |
| `HAKI_SESSION_SECRET` | Supabase | Rotarlo cierra todas las sesiones |
| `HAKI_MFA_KEY` | Supabase | Base64 de 32 bytes; cifra los secretos TOTP. **No lo rotes sin volver a dar de alta el MFA** |
| `HAKI_CRON_SECRET` | Supabase **y** Vault con el nombre `haki_cron_secret` | `select vault.create_secret('<valor>', 'haki_cron_secret');` |

Cuando todo funcione, puedes borrar `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` y `GITHUB_TOKEN` de Netlify.

## 4. Orden de despliegue

Hazlo a una hora tranquila: entre el paso 3 y el 5 el panel anterior y el código de descuento
de la tienda fallan durante unos minutos.

0. **GitHub Pages (recomendado ya):** Settings → Pages → Source: *None* (o *Unpublish site*).
   Hoy https://henmario99-art.github.io/HAKI/ publica `productos.js` con 9 borradores, el panel sin
   cabeceras y el código de `supabase/`. No afecta a Netlify.
1. **Migraciones** (aditivas, no cambian datos): SQL Editor, en orden, o `supabase db push`:
   `20261202001048_haki_cuentas_sesiones.sql`, `20261202001405_haki_operaciones_seguras.sql`
   (**hecho**; los archivos llevan la versión con que quedaron registradas en Supabase).
   Antes de la `…300` crea el secreto de Vault (§3); si `pg_cron` no está activo la 300 no programa nada
   y el refresco de agencias queda para activarlo después.
2. **Secretos** de Supabase (§3).
3. **Funciones** (las 4 con `verify_jwt` desactivado, igual que hoy):
   ```powershell
   npx supabase@latest functions deploy haki-auth haki-admin-v2 haki-operations haki-agencias --no-verify-jwt --project-ref uysfqzlihiosebqzvfrl
   ```
   `haki-photo-migration` queda como función cerrada (solo responde 410).
4. **Primera cuenta (propietario):** con `HAKI_MFA_KEY` en el entorno,
   `node seguridad/primer-propietario.mjs`. Imprime un SQL (solo con el hash) para el SQL Editor y
   un código de invitación de un solo uso (24 h). El correo lo escribes tú al ejecutarlo.
5. **Netlify:** añade `HAKI_PROXY_SECRET` y fusiona el PR. El sitio pasa a construirse con
   `node scripts/build-site.mjs` y a publicar `dist/`.
6. **Comprobar en producción:** `/admin-nuevo/` → «Tengo una invitación» → contraseña + app de
   verificación; registrar una venta de prueba **no** (no se escribe en producción): basta con abrir
   Ventas, Inventario y Perfil. Comprobar cabeceras con
   `curl.exe -sI https://haki-sv.netlify.app/admin-nuevo/` y que la tienda, el descuento, WhatsApp
   e Instagram siguen igual.
7. **Cierre (necesita tu aprobación expresa):** `supabase/pendientes/cierre_acceso_anterior.sql`.
   Invalida todas las sesiones activas del acceso anterior y quita las escrituras sin sesión.
8. **Opcional, panel en su propio origen:** nuevo sitio de Netlify desde el mismo repositorio con
   *Package directory* `sites/panel` y `HAKI_PROXY_SECRET`. Con su dirección final (p. ej.
   `https://admin.tudominio`, CNAME en tu DNS), en el sitio de la tienda: `HAKI_SITE=tienda`,
   `HAKI_PANEL_URL=https://…` y `HAKI_PANEL_ORIGIN=https://…`; `/admin` redirige allá.
9. **GitHub:** Settings → Rules → Rulesets → *Import a ruleset* → `.github/rulesets/main.json`
   (PR obligatorio, 3 comprobaciones requeridas, sin force push ni borrado). Importarlo después de
   que el CI haya corrido una vez en `main` para que los nombres de las comprobaciones existan.

## 5. Copias históricas que siguen accesibles

- **Historial público de git:** unas 224 versiones de `productos.js` (con borradores) en commits y
  en raw.githubusercontent.com, y ~23 ramas remotas sin proteger. Borrarlas exige reescribir el
  historial (force push) y pedir a GitHub que limpie su caché; no lo he hecho.
- **GitHub Pages:** paso 0.
- **Despliegues antiguos de Netlify:** cada uno tiene un enlace permanente; se pueden borrar en
  Deploys, o activar *Visitor access* / protección para los enlaces de despliegue.
- **Cachés de navegadores y del service worker:** se reemplazan con la versión nueva
  (`haki-installed-shell-v55`), pero lo que un visitante ya descargó no se puede retirar.
- **Bucket público de imágenes:** las fotos del catálogo siguen públicas (es lo esperado); las de
  paquetes van al bucket privado.
- No encontré secretos en el historial de `main`; las demás ramas no las revisé.

## 6. Cómo revertir

- **Netlify:** Deploys → el despliegue anterior → *Publish deploy* (vuelve en segundos).
- **Funciones:** volver a desplegar la versión anterior (el código desplegado hoy está guardado
  fuera del repositorio; pídemelo si hace falta).
- **Base:** `supabase/rollback/` en orden inverso: `cierre_acceso_anterior.sql` (si se aplicó),
  `20261202045452.sql`, `20261202001405.sql`, `20261202001048.sql`. No borran ventas ni gastos (probado:
  «reversa: vuelve a las funciones anteriores sin perder ventas»).
- **Secretos:** quitar los nuevos; los antiguos siguen funcionando hasta el paso 7.

## 7. Riesgos que quedan

- Mientras el panel comparta origen con la tienda, un XSS en la tienda podría usar la cookie del
  panel (paso 8 lo cierra).
- MFA por TOTP; las passkeys no están implementadas.
- Los límites públicos están en memoria por instancia: frenan abusos, no un ataque distribuido.
- Una vendedora con permiso `ventas.ver` ve las ventas aunque no pueda exportarlas.
- Una cuenta sin `ajustes.editar` no puede guardar el tema compartido.
- Gestos y cristal del panel solo se verifican en iPhone físico.
