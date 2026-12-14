// HAKI: «Envíos y cambios» (#/envios). Mismo diseño que la página de garantía de VERUM,
// con los textos de encomiendas, domicilios y cambios de la web actual de HAKI.
import { tienda } from "../../data/tienda.js";
import { esc, pie } from "../ui/components.js";
import { marcaV } from "../ui/icons.js";
import { t } from "../i18n.js";

const lineas = (x) => (Array.isArray(x) ? x : [x]);

export function garantia() {
  const g = tienda.infoPagina;
  const html = `
    <section class="garantia">
      ${marcaV("garantia__v")}
      <p class="garantia__ante">${esc(g.antetitulo)}</p>
      <h1 class="garantia__titulo">${esc(g.titulo)}</h1>
      <p class="garantia__txt">${esc(g.texto)}</p>
      <ol class="garantia__lista">
        ${g.puntos
          .map(
            (p, i) => `<li class="garantia__punto">
              <span class="garantia__n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
              <h2 class="garantia__punto-titulo">${esc(p.titulo)}</h2>
              <div class="garantia__punto-txt">${lineas(p.texto).map((x) => `<p>${esc(x)}</p>`).join("")}</div>
            </li>`
          )
          .join("")}
      </ol>
      <button class="ficha__seguir garantia__seguir" data-accion="seguir">${t("seguir")}</button>
    </section>
    ${pie()}`;
  return { html, cabecera: "detalle", titulo: `${t("garantia.titulo")} · ${tienda.nombre}` };
}
