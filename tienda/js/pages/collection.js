// Colección (Compresión, Pants, Oversized): misma estructura y tarjetas que «Explore».
import { tienda } from "../../data/tienda.js";
import { porCategoria, tarjetasDe, nombreCategoria } from "../catalog.js";
import { esc, tarjetaGrid, pie } from "../ui/components.js";
import { t, tn } from "../i18n.js";

export function coleccion({ id }) {
  if (!tienda.categorias.some((c) => c.slug === id)) return null;
  const tarjetas = tarjetasDe(porCategoria(id));
  const nombre = nombreCategoria(id);
  const html = `
    <section class="bloque bloque--coleccion">
      <h1 class="bloque__titulo">${esc(nombre)}</h1>
      <p class="coleccion__total">${tn(tarjetas.length, "col.n1", "col.n")}</p>
      ${tarjetas.length
        ? `<div class="grid">${tarjetas.map(({ p, v }) => tarjetaGrid(p, v)).join("")}</div>`
        : `<p class="coleccion__vacia">${t("col.vacia")}</p>`}
    </section>
    ${pie()}`;
  return { html, cabecera: "inicio", titulo: `${nombre} · ${tienda.nombre}` };
}
