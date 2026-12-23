// Arranque: catálogo, cabecera, rutas, capas y acciones comunes.
import { tienda } from "../data/tienda.js";
import { guiasTallas } from "../data/guia-tallas.js";
import { cargarCatalogo, todas, urlPrenda } from "./catalog.js";
import { alCambiar, cantidadTotal, sanearBolsa, alternarFavorito, iniciarDescuento } from "./store.js";
import { iniciarRouter, ir, atras } from "./router.js";
import { iniciarCapas, abrir, capaAbierta, abrirIdiomas } from "./ui/overlays.js";
import { iniciarInstalar } from "./ui/instalar.js";
import { iniciarSugerirApp } from "./ui/sugerir-app.js";
import { t, aplicarIdioma } from "./i18n.js";
import { icon, logo } from "./ui/icons.js";
import { esc, parrafos, alternarDesplegable } from "./ui/components.js";
import { inicio } from "./pages/home.js";
import { ficha } from "./pages/product.js";
import { coleccion } from "./pages/collection.js";
import { garantia } from "./pages/guarantee.js";
import { cambiosPagina } from "./pages/exchanges.js";
import { montarCarruseles, moverCarrusel, marcarCargadas } from "./ui/carousel.js";
import { esApp, iniciarBarraApp } from "./ui/barra-app.js";
import { iniciarReloj, pintarReloj } from "./ui/reloj.js";

const reducido = matchMedia("(prefers-reduced-motion: reduce)");

function pintarCabecera() {
  const cab = document.getElementById("cab");
  cab.innerHTML = `
    <div class="cab__izq">
      <span class="cab__grupo cab__grupo--inicio">
        <button class="cab__btn cab__btn--menu" data-accion="menu" aria-label="${t("cab.menu")}">${icon.menu}</button>
        <button class="cab__btn cab__btn--buscar" data-accion="buscar" aria-label="${t("cab.buscar")}">${icon.buscar}</button>
      </span>
      <span class="cab__grupo cab__grupo--detalle">
        <button class="cab__btn cab__btn--volver" data-accion="volver" aria-label="${t("cab.volver")}">${icon.volver}</button>
      </span>
    </div>
    <p class="cab__titulo" aria-hidden="true"></p>
    <a class="cab__logo" href="#/" aria-label="${esc(t("cab.inicio", { tienda: tienda.nombre }))}">${logo()}</a>
    <nav class="cab__nav" aria-label="${t("menu.nombre")}">
      ${tienda.categorias.map(({ slug, nombre, corto }) =>
        `<a href="#/coleccion/${encodeURIComponent(slug)}">${esc(corto || nombre)}</a>`
      ).join("")}
      <a href="#/envios">${t("garantia.titulo")}</a>
    </nav>
    <button class="cab__btn cab__buscar-pc" data-accion="buscar" aria-label="${t("cab.buscar")}">${icon.buscar}</button>
    <button class="cab__btn cab__btn--gustos" data-accion="gustos" aria-label="${t("cab.gustos")}">${icon.corazon}</button>
    <button class="cab__btn cab__btn--bolsa" data-accion="bolsa" aria-label="${t("cab.bolsa")}">
      ${icon.bolsa}<span class="cab__cuenta" hidden></span>
    </button>`;
}

function actualizarCuenta() {
  const n = cantidadTotal();
  const c = document.querySelector(".cab__cuenta");
  c.hidden = n === 0;
  c.textContent = n > 9 ? "9+" : String(n);
  document.querySelector(".cab__btn--bolsa").setAttribute("aria-label", n ? t("cab.bolsaN", { n }) : t("cab.bolsa"));
}

// ---------- cabecera que se esconde al bajar y vuelve al subir ----------
let mostrarCabecera = () => {};
function iniciarCabeceraAuto() {
  const cab = document.getElementById("cab");
  const UMBRAL = 6; // px de movimiento antes de cambiar, evita temblores
  let ultimoY = window.scrollY;
  let oculta = false;
  let raf = 0;
  let ignorarHasta = 0;

  const poner = (ocultar) => {
    if (ocultar === oculta) return;
    oculta = ocultar;
    cab.classList.toggle("is-oculta", ocultar);
  };
  mostrarCabecera = () => {
    poner(false);
    ignorarHasta = performance.now() + 450; // el cambio de pantalla restaura el scroll
  };

  const revisar = () => {
    raf = 0;
    if (document.body.style.position === "fixed") return; // hay una capa abierta
    const y = window.scrollY;
    const alto = cab.offsetHeight;
    const delta = y - ultimoY;
    if (y <= alto) { poner(false); ultimoY = y; return; } // arriba del todo: siempre visible
    if (performance.now() < ignorarHasta || Math.abs(delta) > 300) {
      ultimoY = y; // salto programado (rutas, capas): no cuenta como gesto
      return;
    }
    if (Math.abs(delta) < UMBRAL) return;
    poner(delta > 0);
    ultimoY = y;
  };
  window.addEventListener("scroll", () => (raf ||= requestAnimationFrame(revisar)), { passive: true });
  cab.addEventListener("focusin", () => poner(false));
  document.addEventListener("verum:agregado", () => poner(false));
}

// ---------- acciones comunes (delegadas) ----------
function alClic(e) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
  if (e.target.closest("#capas")) return; // las capas tienen su propio manejo

  const b = e.target.closest("[data-accion]");
  if (b) {
    const a = b.dataset.accion;
    if (a === "fav") {
      e.preventDefault();
      const on = alternarFavorito(b.dataset.id);
      document.querySelectorAll(`.fav[data-id="${CSS.escape(b.dataset.id)}"]`).forEach((f) => {
        f.classList.toggle("is-on", on);
        f.setAttribute("aria-pressed", on);
      });
      if (on && !reducido.matches) b.animate([{ transform: "scale(1)" }, { transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
      return;
    }
    if (a === "acc") return alternarDesplegable(b);
    if (a === "carr-prev") return moverCarrusel(b, -1);
    if (a === "carr-sig") return moverCarrusel(b, 1);
    if (a === "menu") return abrir("menu");
    if (a === "buscar") return abrir("buscar");
    if (a === "bolsa") return abrir("bolsa");
    if (a === "gustos") return abrir("gustos");
    if (a === "idioma") return abrirIdiomas();
    if (a === "volver") return atras("#/");
    if (a === "seguir") return atras("#/");
    if (a === "guia-tallas") {
      // HAKI: la tabla de la prenda (Compresión, Oversized, Pants o Shorts), como en la web actual.
      const g = guiasTallas[b.dataset.guia] || guiasTallas.compression;
      return abrir("hoja", {
        html: `<div class="capa__cab"><h2 class="capa__titulo">${t("guia.titulo")} · ${esc(g.nombre)}</h2>
          <button class="capa__cerrar" data-accion="cerrar-capa" aria-label="${t("cerrar")}">${icon.cerrar}</button></div>
          <div class="guia">
            <table class="guia__tabla">
              <thead><tr>${g.columnas.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead>
              <tbody>${g.filas
                .map((f) => `<tr>${f.map((x, i) => (i ? `<td>${esc(x)}</td>` : `<th scope="row">${esc(x)}</th>`)).join("")}</tr>`)
                .join("")}</tbody>
            </table>
            ${g.nota ? `<p class="guia__nota">${esc(g.nota)}</p>` : ""}
            <p class="guia__nota">${esc(tienda.textos.guiaTallas)}</p>
          </div>`,
      });
    }
  }

  const enlace = e.target.closest('a[href^="#/"]');
  if (enlace) {
    e.preventDefault();
    if (!capaAbierta()) ir(enlace.getAttribute("href"));
  }
}

// Aparición suave de fotos ya descargadas.
document.addEventListener(
  "load",
  (e) => {
    if (e.target.tagName === "IMG") e.target.classList.add("is-cargada");
  },
  true
);

/*
  Enlaces de la web anterior (compartidos en WhatsApp, Instagram…):
  #producto/CÓDIGO → su prenda y color; #coleccion/collection-N → su colección;
  #catalogo, #stock, #top, #nuevo-drop… → inicio. Devuelve la ruta nueva o null.
*/
const COLECCION_VIEJA = { "collection-1": "manga-corta", "collection-2": "manga-larga", "collection-3": "pants-shorts", "collection-4": "oversized" };
function enlaceViejo(hash) {
  if (!hash || hash.startsWith("#/")) return null;
  let h = hash.slice(1);
  try { h = decodeURIComponent(h); } catch {}
  const [tipo, valor = ""] = h.split("/");
  if (tipo === "producto") {
    for (const p of todas()) {
      const v = p.variantes.find((x) => String(x.codigo).toLowerCase() === valor.toLowerCase());
      if (v) return urlPrenda(p, v);
    }
    return "#/";
  }
  if (tipo === "coleccion" && COLECCION_VIEJA[valor]) return `#/coleccion/${COLECCION_VIEJA[valor]}`;
  return "#/";
}

/** La app instalada de antes vivía en /app/ con su propio service worker: se quita. */
function quitarAppVieja() {
  navigator.serviceWorker?.getRegistrations?.()
    .then((rs) => rs.filter((r) => new URL(r.scope).pathname.startsWith("/app/")).forEach((r) => r.unregister()))
    .catch(() => {});
}

async function arrancar() {
  quitarAppVieja();
  // Una recarga con una capa abierta deja su entrada: la limpiamos.
  if (history.state?.capa) history.replaceState({ idx: history.state.idx ?? 0 }, "", location.href);

  aplicarIdioma(); // antes de pintar nada
  // App instalada: barra de vidrio abajo y la cabecera solo con el logo.
  const app = esApp();
  document.documentElement.classList.toggle("modo-app", app);
  pintarCabecera();
  await cargarCatalogo();
  sanearBolsa();
  iniciarDescuento();
  iniciarCapas();
  actualizarCuenta();
  alCambiar(actualizarCuenta);

  document.addEventListener("verum:agregado", () => {
    const c = document.querySelector(".cab__cuenta");
    if (!reducido.matches)
      c.animate([{ transform: "scale(1)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.3,1.6,.5,1)" });
    // HAKI: al añadir una prenda se abre el carrito (tras ver «Añadida al carrito» un momento).
    setTimeout(() => abrir("bolsa"), reducido.matches ? 0 : 350);
  });
  document.addEventListener("click", alClic);
  iniciarSugerirApp(); // ofrecer la app tras un «me gusta» o añadir a la bolsa

  iniciarCabeceraAuto();
  iniciarRouter({
    el: document.getElementById("pantallas"),
    definiciones: [
      { patron: /^\/?$/, vista: () => inicio() },
      { patron: /^\/prenda\/([^/]+)$/, vista: (a) => ficha(a) },
      { patron: /^\/coleccion\/([^/]+)$/, vista: (a) => coleccion(a) },
      { patron: /^\/envios$/, vista: () => garantia() },
      { patron: /^\/cambios$/, vista: () => cambiosPagina() },
    ],
    traducir: enlaceViejo,
    despues: (vista, el) => {
      document.getElementById("cab").dataset.modo = vista.cabecera;
      document.documentElement.dataset.modo = vista.cabecera; // la app quita la cabecera en Inicio
      document.querySelector(".cab__titulo").textContent = vista.nombreCab || ""; // app: nombre de la prenda arriba
      const ruta = location.hash.split("?")[0];
      document.querySelectorAll(".cab__nav a").forEach((enlace) => {
        if (enlace.hash === ruta) enlace.setAttribute("aria-current", "page");
        else enlace.removeAttribute("aria-current");
      });
      mostrarCabecera();
      montarCarruseles(el);
      marcarCargadas(el);
      pintarReloj(); // franja de la hora del color de la portada (app)
      setTimeout(pintarReloj, 700); // y otra vez al terminar la transición
    },
  });
  document.documentElement.classList.add("listo");
  if (app) { iniciarBarraApp(); iniciarReloj(); }
  quitarEntrada();
}

/*
  La pantalla de entrada (index.html) se va suave cuando la tienda está lista:
  después de que el logo terminó de aparecer y, si ya viene, con la primera foto
  pintada (sin esperarla más de 1,2 s).
*/
function quitarEntrada() {
  const el = document.querySelector(".entrada");
  const raiz = document.documentElement;
  if (!el) return;
  if (!raiz.classList.contains("con-entrada")) return el.remove();
  // La foto de portada que se ve al abrir (las de carga diferida no cuentan).
  const foto = document.querySelector('#pantallas img:not([loading="lazy"])');
  const pintada = foto && !foto.complete
    ? Promise.race([
        new Promise((listo) => { foto.addEventListener("load", listo, { once: true }); foto.addEventListener("error", listo, { once: true }); }),
        new Promise((listo) => setTimeout(listo, 1200)),
      ])
    : Promise.resolve();
  const logo = new Promise((listo) => setTimeout(listo, Math.max(0, 600 - performance.now())));
  Promise.all([pintada, logo]).then(() =>
    requestAnimationFrame(() => {
      raiz.classList.add("entrada-fuera");
      pintarReloj();
      setTimeout(() => el.remove(), 450);
    })
  );
}

iniciarInstalar(); // antes de todo: el aviso de instalar llega temprano
arrancar();
