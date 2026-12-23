// Inicio: portada (carrusel cuadrado de HAKI), Novedades, Más vendidos, pestañas de colecciones y pie.
// HAKI: las pestañas van sin el título «Explorar».
import { tienda } from "../../data/tienda.js";
import { seccion, variante, porCategoria, tarjetasDe } from "../catalog.js";
import { esc, tarjetaCarrusel, tarjetaGrid, carrusel, pie } from "../ui/components.js";
import { t } from "../i18n.js";

// Las pestañas son las colecciones de HAKI (en VERUM eran marcas).
const pestanas = () => tienda.explore.map((slug) => tienda.categorias.find((c) => c.slug === slug)).filter(Boolean);
let marcaElegida = null;

const reducido = matchMedia("(prefers-reduced-motion: reduce)");

export function inicio() {
  const marca = marcaElegida || tienda.exploreInicial || pestanas()[0].slug;
  const nuevos = seccion("nuevos").map((p) => tarjetaCarrusel(p, variante(p)));
  const vendidos = seccion("masVendidos").map((p) => tarjetaCarrusel(p, variante(p)));

  const html = `
    ${portada()}

    <section class="bloque bloque--nuevos">
      <h2 class="bloque__titulo">${t("inicio.nuevos")}</h2>
      ${carrusel(nuevos, { barra: "item", etiqueta: t("inicio.nuevos") })}
    </section>

    <section class="bloque bloque--vendidos">
      <h2 class="bloque__titulo">${t("inicio.vendidos")}</h2>
      ${carrusel(vendidos, { barra: "vista", etiqueta: t("inicio.vendidos") })}
    </section>

    <div class="marcas" role="tablist" aria-label="${t("inicio.marcas")}" style="--n:${pestanas().length}">
      ${pestanas()
        .map(
          (m) => `<button class="marcas__tab ${m.slug === marca ? "is-on" : ""}" role="tab"
            aria-selected="${m.slug === marca}" data-accion="marca" data-marca="${esc(m.slug)}">${esc(m.corto || m.nombre)}</button>`
        )
        .join("")}
      <span class="marcas__linea" aria-hidden="true"></span>
    </div>

    <section class="bloque bloque--explore" aria-label="${t("inicio.marcas")}">
      <div class="grid" data-explore>${gridMarca(marca)}</div>
    </section>

    ${pie()}`;

  return { html, cabecera: "inicio", titulo: tienda.nombre, montar: (el) => montarInicio(el) };
}

const gridMarca = (slug) => tarjetasDe(porCategoria(slug)).map(({ p, v }) => tarjetaGrid(p, v)).join("");

function montarInicio(el) {
  montarPortada(el);
  const marcas = el.querySelector(".marcas");
  const tabs = [...marcas.querySelectorAll(".marcas__tab")];
  const linea = marcas.querySelector(".marcas__linea");
  const colocar = () => {
    const i = Math.max(0, tabs.findIndex((x) => x.classList.contains("is-on")));
    linea.style.transform = `translateX(${i * 100}%)`;
    linea.style.width = `${100 / tabs.length}%`;
  };
  colocar();

  marcas.addEventListener("click", (e) => {
    const b = e.target.closest("[data-accion=marca]");
    if (!b || b.classList.contains("is-on")) return;
    marcaElegida = b.dataset.marca;
    tabs.forEach((x) => {
      const on = x === b;
      x.classList.toggle("is-on", on);
      x.setAttribute("aria-selected", on);
    });
    colocar();
    // Cambio rápido y simple (sin esperas).
    const grid = el.querySelector("[data-explore]");
    grid.innerHTML = gridMarca(marcaElegida);
    if (!reducido.matches) grid.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
  });
}

/*
  Portada como la de la web actual de HAKI: en el celular, carrusel cuadrado
  (1080 × 1080) de 3 portadas con su botón de compra que entra desde abajo;
  en la computadora, la portada horizontal (4096 × 1536). Sin textos encima.
*/
function portada() {
  const pt = tienda.portada;
  const ds = pt.diapositivas;
  return `
    <section class="portada portada--haki" data-reloj="#010101" aria-label="${t("portada.nombre")}" aria-roledescription="carrusel">
      <!-- lazy: en el celular está oculta y así no se descarga -->
      <img class="portada__escritorio" src="${esc(pt.escritorio.src)}" width="${pt.escritorio.w}" height="${pt.escritorio.h}"
        alt="${esc(ds[0].nombre)}" loading="lazy" decoding="async">
      <div class="portada__carrusel">
        ${ds
          .map(
            (d, i) => `<div class="portada__diapo ${i === 0 ? "is-on" : ""}" role="group" aria-roledescription="diapositiva"
              aria-label="${i + 1} de ${ds.length}: ${esc(d.nombre)}" ${i === 0 ? "" : "aria-hidden=\"true\""}>
              <img class="portada__foto" src="${esc(d.imagen)}" width="1080" height="1080" alt="${esc(d.nombre)}"
                ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" draggable="false">
              <a class="portada__comprar" href="${esc(d.enlace)}" aria-label="${esc(t("portada.comprar", { nombre: d.nombre }))}"
                ${i === 0 ? "" : 'tabindex="-1"'}>
                <img src="${esc(d.boton)}" width="290" height="78" alt="" decoding="async" draggable="false">
              </a>
            </div>`
          )
          .join("")}
        <div class="portada__puntos">${ds
          .map(
            (d, i) => `<button class="portada__punto ${i === 0 ? "is-on" : ""}" type="button" data-diapo="${i}"
              aria-label="${esc(t("portada.ver", { n: i + 1, nombre: d.nombre }))}" aria-pressed="${i === 0}"><span></span></button>`
          )
          .join("")}</div>
      </div>
    </section>`;
}

const DURACION = 5200; // ms por portada, como en la web actual

function montarPortada(el) {
  const caja = el.querySelector(".portada__carrusel");
  if (!caja) return;
  const diapos = [...caja.querySelectorAll(".portada__diapo")];
  const puntos = [...caja.querySelectorAll(".portada__punto")];
  let actual = 0;
  let temporizador = 0;
  let toque = null;

  const mostrar = (i) => {
    actual = (i + diapos.length) % diapos.length;
    diapos.forEach((d, k) => {
      const on = k === actual;
      d.classList.toggle("is-on", on);
      d.toggleAttribute("aria-hidden", !on);
      d.querySelector(".portada__comprar").tabIndex = on ? 0 : -1;
    });
    puntos.forEach((p, k) => {
      p.classList.toggle("is-on", k === actual);
      p.setAttribute("aria-pressed", k === actual);
    });
    document.dispatchEvent(new Event("portada:cambio")); // franja de la hora (reloj.js)
    programar();
  };
  const programar = () => {
    clearTimeout(temporizador);
    if (reducido.matches) return;
    temporizador = setTimeout(() => {
      if (!caja.isConnected) return; // se salió del inicio
      if (document.hidden) return programar();
      mostrar(actual + 1);
    }, DURACION);
  };

  caja.addEventListener("click", (e) => {
    const p = e.target.closest("[data-diapo]");
    if (p) mostrar(Number(p.dataset.diapo));
  });
  caja.addEventListener("touchstart", (e) => (toque = { x: e.touches[0].clientX, y: e.touches[0].clientY }), { passive: true });
  caja.addEventListener("touchend", (e) => {
    if (!toque) return;
    const dx = e.changedTouches[0].clientX - toque.x;
    const dy = e.changedTouches[0].clientY - toque.y;
    toque = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) mostrar(actual + (dx < 0 ? 1 : -1));
  }, { passive: true });
  programar();
}
