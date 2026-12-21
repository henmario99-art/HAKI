// Piezas reutilizables de la interfaz (devuelven HTML).
import { tienda } from "../../data/tienda.js";
import { precioHtml, urlPrenda, agotada } from "../catalog.js";
import { esFavorito, claveFavorito } from "../store.js";
import { icon } from "./icons.js";
import { t } from "../i18n.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Foto con dimensiones reservadas, carga diferida y aparición suave. */
// Tarjetas: el navegador elige la foto chica (520 px) o la grande (900 px) según el ancho real.
const TAM_TARJETA = "(min-width: 960px) 25vw, 46vw";

export function imagen(foto, { alt = "", clase = "", prioridad = false, sizes = "", grande = false } = {}) {
  if (!foto) return `<span class="img-hueco ${clase}" aria-hidden="true"></span>`;
  const juego = !grande && foto.mini
    ? `srcset="${esc(foto.mini)} ${foto.wMini}w, ${esc(foto.src)} ${foto.w}w" sizes="${sizes || TAM_TARJETA}"`
    : "";
  return `<img class="img ${clase}" src="${esc(foto.src)}" ${juego} width="${foto.w}" height="${foto.h}" alt="${esc(alt)}"
    ${prioridad ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" draggable="false">`;
}

/** Corazón de un color concreto de la prenda (v). */
export function botonFavorito(p, v, clase = "") {
  const tono = v?.fotos[0]?.tono || "claro";
  const id = claveFavorito(p, v);
  const activo = esFavorito(id);
  return `<button class="fav ${clase} ${tono === "oscuro" ? "fav--claro" : ""} ${activo ? "is-on" : ""}"
    data-accion="fav" data-id="${esc(id)}" aria-pressed="${activo}" aria-label="${t("fav.guardar")}">${icon.corazon}</button>`;
}

const foto1 = (v) => v.fotos[0];

/** Foto de tarjeta con la etiqueta «Agotada» si el color no tiene ninguna talla. */
const fotoTarjeta = (p, v) =>
  `${imagen(foto1(v), { alt: p.nombre })}${agotada(v) ? `<span class="etq-agotada">${t("agotada")}</span>` : ""}${
    v.descuento ? `<span class="etq-oferta">${v.descuento}% OFF</span>` : ""}`;

/** Tarjeta de los carruseles del inicio (New Arrivals, Best sellers). */
export const tarjetaCarrusel = (p, v) => `
  <article class="card-c">
    <a class="card-c__link" href="${urlPrenda(p, v)}" aria-label="${esc(p.nombre)}">
      <span class="card-c__foto">${fotoTarjeta(p, v)}</span>
      <span class="card-c__nombre">${esc(p.nombre)}</span>
      <span class="card-c__precio">${precioHtml(v)}</span>
    </a>
    ${botonFavorito(p, v, "card-c__fav")}
  </article>`;

/** Tarjeta de cuadrícula (Explore y colecciones): una por color. */
export const tarjetaGrid = (p, v) => `
  <article class="card-g">
    <a class="card-g__link" href="${urlPrenda(p, v)}" aria-label="${esc(p.nombre)}">
      <span class="card-g__foto">${fotoTarjeta(p, v)}</span>
      <span class="card-g__nombre">${esc(p.nombre)}</span>
      <span class="card-g__detalle">${esc(v.color || "")}</span>
      <span class="card-g__precio">${precioHtml(v)}</span>
    </a>
    ${botonFavorito(p, v, "card-g__fav")}
  </article>`;

/** Tarjeta de «Prendas sugeridas» (Poppins, esquinas redondeadas). */
export const tarjetaSugerida = (p, v) => `
  <article class="card-s">
    <a class="card-s__link" href="${urlPrenda(p, v)}" aria-label="${esc(p.nombre)}">
      <span class="card-s__foto">${fotoTarjeta(p, v)}</span>
      <span class="card-s__nombre">${esc(p.nombre)}</span>
      <span class="card-s__precio">${precioHtml(v)}</span>
    </a>
    ${botonFavorito(p, v, "card-s__fav")}
  </article>`;

/** Tarjeta del buscador. */
export const tarjetaBusqueda = (p, v) => `
  <a class="card-b" href="${urlPrenda(p, v)}" data-cerrar-capa>
    <span class="card-b__foto">${fotoTarjeta(p, v)}</span>
    <span class="card-b__nombre">${esc(p.nombre)}</span>
    <span class="card-b__precio">${precioHtml(v)}</span>
  </a>`;

/** Tarjeta de la rejilla de dos columnas a sangre (buscador y «Tus me gusta», estilo Dior). */
export const tarjetaRejilla = (p, v, { fav = false } = {}) => `
  <article class="card-r">
    <a class="card-r__link" href="${urlPrenda(p, v)}" data-cerrar-capa aria-label="${esc(p.nombre)}">
      <span class="card-r__foto">${fotoTarjeta(p, v)}</span>
      <span class="card-r__nombre">${esc(p.nombre)}</span>
      <span class="card-r__precio">${precioHtml(v)}</span>
    </a>
    ${fav ? botonFavorito(p, v, "card-r__fav") : ""}
  </article>`;

/**
 * Carrusel horizontal con desplazamiento nativo (scroll-snap) y controles
 * «Anterior / Siguiente». barra: "item" = indicador del tamaño de una prenda,
 * "vista" = del tamaño de lo visible.
 */
export const carrusel = (cards, { barra = "vista", etiqueta = "" } = {}) => `
  <div class="carr" data-carrusel data-barra="${barra}">
    <div class="carr__pista" tabindex="0" aria-label="${esc(etiqueta)}">${cards.join("")}</div>
    <div class="carr__ctrl">
      <button class="carr__btn" data-accion="carr-prev" disabled>${t("carr.anterior")}</button>
      <span class="carr__barra" aria-hidden="true"><span class="carr__pos"></span></span>
      <button class="carr__btn carr__btn--sig" data-accion="carr-sig">${t("carr.siguiente")}</button>
    </div>
  </div>`;

/** Fila desplegable. estilo: "pie" (texto + flecha pegada), "menu", "ficha". */
export const desplegable = (titulo, contenido, { estilo = "pie", id = "" } = {}) => `
  <div class="acc acc--${estilo}" ${id ? `id="${id}"` : ""}>
    <button class="acc__btn" data-accion="acc" aria-expanded="false">
      <span class="acc__txt">${esc(titulo)}</span>${estilo === "ficha" ? "" : `<span class="acc__flecha">${icon.chevron}</span>`}
    </button>
    <div class="acc__panel" role="region"><div class="acc__inner"><div class="acc__cont">${contenido}</div></div></div>
  </div>`;

export function alternarDesplegable(boton) {
  const acc = boton.closest(".acc");
  const abierto = !acc.classList.contains("is-open");
  acc.classList.toggle("is-open", abierto);
  boton.setAttribute("aria-expanded", abierto);
}

export const parrafos = (t) => (Array.isArray(t) ? t : [t]).map((x) => `<p>${esc(x)}</p>`).join("");

/** Enlace externo (se abre aparte). */
export const enlaceFuera = (url, texto) =>
  `<p><a class="enlace" href="${esc(url)}" target="_blank" rel="noopener">${esc(texto)}</a></p>`;

/** Enlace a una página de información de la web (misma pestaña). */
export const enlacePagina = (url, texto) => `<p><a class="enlace" href="${esc(url)}">${esc(texto)}</a></p>`;

/** Contenido de los desplegables de servicio (pie y menú): textos + páginas de la web anterior. */
export function servicio(extra = "") {
  const x = tienda.textos;
  const l = tienda.legal;
  return {
    contacto: parrafos(x.contacto) + (tienda.whatsapp ? enlaceFuera(`https://wa.me/${tienda.whatsapp}`, t("pie.escribir")) : "")
      + enlacePagina(l.reclamos, t("pie.reclamos")),
    envios: parrafos(x.envios)
      + `<p><a class="enlace" href="#/envios" ${extra}>${t("info.verTodo")}</a></p>`
      + enlacePagina(l.encomiendas, t("pie.encomiendas")) + enlacePagina(l.domicilios, t("pie.domicilios"))
      + enlacePagina(l.envios, t("pie.leerEnvios")),
    cambios: parrafos(x.cambios) + `<p><a class="enlace" href="#/cambios" ${extra}>${t("pie.pasosCambios")}</a></p>` + enlacePagina(l.cambios, t("pie.leerCambios")),
    redes: tienda.redes.map((r) => enlaceFuera(r.url, r.nombre)).join(""),
  };
}

/** Pie de página único para todas las pantallas. */
export function pie() {
  const x = tienda.textos;
  const l = tienda.legal;
  const s = servicio();
  return `
  <footer class="pie">
    <div class="pie__interior">
      <div class="pie__grupo">
        <h2 class="pie__titulo">${t("pie.servicio")}</h2>
        ${desplegable(t("pie.contacto"), s.contacto)}
        ${desplegable(t("pie.envios"), s.envios)}
        ${desplegable(t("pie.cambios"), s.cambios)}
        ${desplegable(t("pie.redes"), s.redes)}
      </div>
      <hr class="pie__sep">
      <div class="pie__grupo">
        <h2 class="pie__titulo">${t("pie.legal")}</h2>
        ${desplegable(t("pie.terminos"), enlacePagina(l.terminos, t("pie.leerTerminos")))}
        ${desplegable(t("pie.privacidad"), enlacePagina(l.privacidad, t("pie.leerPrivacidad")))}
        ${desplegable(t("pie.cookies"), parrafos(x.cookies) + enlacePagina(l.cookies, t("pie.leerCookies")))}
        <div class="pie__fila">${t("pie.prefCookies")}</div>
      </div>
      <hr class="pie__sep">
      <div class="pie__grupo">
        <p class="pie__region"><span>${esc(tienda.pais)} · Español</span></p>
      </div>
    </div>
  </footer>`;
}
