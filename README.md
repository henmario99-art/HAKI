# HAKI — Catálogo y HAKI Admin

Sitio de Netlify (https://haki-sv.netlify.app/, `noindex`): el catálogo web, el catálogo
instalable (`app/`) y el panel HAKI Admin (`admin-nuevo/`, código fuente en `panel/`).

## Carpetas

- Raíz, `app/`, `images/`, `fonts/`, `videos/`: la tienda (HTML, CSS y JS sin compilar).
- `productos.js`: respaldo estático del catálogo. **No se edita a mano**: se genera solo con los
  productos publicados con `node scripts/catalogo-estatico.mjs`. Los productos, precios y tallas
  se gestionan en HAKI Admin.
- `panel/`: código fuente de HAKI Admin (Expo). `admin-nuevo/` es su compilado: se exporta desde
  `panel/` (en PowerShell, con `$env:HAKI_BASE_URL="/admin-nuevo"`) y se copia con
  `node scripts/publicar-panel.mjs`, que no deja archivos viejos.
- `netlify/functions/`: funciones del sitio (acceso al panel, catálogo público, descuentos, imágenes).
- `supabase/`: funciones Edge, migraciones y su reversa. **No se publican.**
- `sites/panel/`: configuración para servir el panel desde su propio dominio.
- `pruebas/`: entorno aislado con Postgres y Deno locales y datos ficticios.
- `seguridad/`: alta de la primera cuenta y el plan de despliegue (`PLAN-DESPLIEGUE.md`).

## Publicar

Netlify construye con `node scripts/build-site.mjs`, que copia a `dist/` solo lo que la tienda y
el panel necesitan. GitHub Pages no se usa.

## Comprobar

```bash
npm test                           # sitio, respaldo y lo que se publica
cd pruebas && npm ci && npm test   # base, backends, sitio y navegador (aislado)
cd panel && npm ci && npx tsc --noEmit && npx expo lint && npm test
```
