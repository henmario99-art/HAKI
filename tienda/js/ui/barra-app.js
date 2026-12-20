/*
  Barra de abajo de la app instalada (HAKI en la pantalla de inicio del celular):
  Inicio, Buscar, Carrito y Me gusta. Es la misma barra de vidrio del admin
  (js/barra/, copia de panel/src/admin/dock-*.ts): su física, su borde que
  dobla la página y la lente que viaja de una pestaña a otra.
  En el navegador normal no aparece.
*/
import { DockMotion, BAR, REST_HEIGHT, dockLayout } from "../barra/dock-motion.js";
import { GLASS_MARGIN, glassTint, SATURATION } from "../barra/dock-glass.js";
import { abrir, cerrar, capaAbierta } from "./overlays.js";
import { ir } from "../router.js";
import { cantidadTotal, alCambiar } from "../store.js";
import { t } from "../i18n.js";
import { abiertaComoApp } from "./instalar.js";

/** Abierta desde el ícono de la pantalla de inicio. `?app=1` la simula para probarla. */
export function esApp() {
  const prueba = new URLSearchParams(location.search).get("app");
  try {
    if (prueba === "1") sessionStorage.setItem("haki.app", "1");
    if (prueba === "0") sessionStorage.removeItem("haki.app");
  } catch {}
  let simulada = false;
  try { simulada = sessionStorage.getItem("haki.app") === "1"; } catch {}
  return abiertaComoApp() || simulada;
}

const TABS = [
  { id: "inicio", texto: "app.inicio", icono: "casa" },
  { id: "buscar", texto: "app.buscar", icono: "lupa" },
  { id: "bolsa", texto: "app.bolsa", icono: "bolsa" },
  { id: "gustos", texto: "app.gustos", icono: "corazon" },
];
/** Como en el admin: ícono de 27 pt y etiqueta pequeña debajo (aquí en Poppins). */
const ICONO = 27;
const ETIQUETA = { size: 10, line: 12, gap: 1.9 };
const FUENTE = `600 ${ETIQUETA.size}px Poppins`;

/*
  Dibujos de línea; el lleno es el de la pestaña elegida. Los detalles del lleno
  (puerta, asa) se recortan, no se pintan, para que se vea el vidrio (como en el
  admin: dock-paint.ts recorta [data-cut] también en la lente).
*/
const DIBUJOS = {
  casa: {
    vb: "0 0 24 24",
    cuerpo: `<path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>`,
    detalles: `<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/>`,
  },
  // La lupa no se rellena: elegida se ve más gruesa, como en iOS.
  lupa: {
    vb: "0 0 24 24",
    cuerpo: `<circle cx="11" cy="11" r="7.4"/><path d="m20.6 20.6-4.4-4.4"/>`,
    grueso: true,
  },
  // La bolsa de la tienda (cabecera), del mismo tamaño que los otros.
  bolsa: {
    // Cuadro de 15,6 con el asa y el fondo enteros (con 14,2 el trazo se cortaba arriba y abajo).
    vb: "1.7 2.25 15.6 15.6",
    cuerpo: `<path d="M4.4 6.6h10.2l-.7 10.6H5.1z"/>`,
    aparte: `<path fill="none" d="M7 6.6V5.4a2.5 2.5 0 0 1 5 0v1.2"/>`,
  },
  // El corazón de la tienda.
  corazon: {
    vb: "0.85 1.65 20.3 20.3",
    cuerpo: `<path d="M11 18.6S3.4 14 3.4 8.6A3.9 3.9 0 0 1 11 6.9a3.9 3.9 0 0 1 7.6 1.7c0 5.4-7.6 10-7.6 10Z"/>`,
  },
};

let mascaras = 0;
function dibujo(nombre, tam, lleno) {
  const d = DIBUJOS[nombre];
  const lado = parseFloat(d.vb.split(" ")[2]);
  const trazo = (1.75 * lado) / 24;
  const base = `width="${tam}" height="${tam}" viewBox="${d.vb}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"`;
  if (!lleno || d.grueso) {
    const ancho = lleno ? trazo * 1.45 : trazo;
    return `<svg ${base} fill="none" stroke="currentColor" stroke-width="${ancho.toFixed(3)}">${d.cuerpo}${d.detalles || ""}${d.aparte || ""}</svg>`;
  }
  const id = `dock-app-m${++mascaras}`;
  const [x, y, w, h] = d.vb.split(" ");
  const recorte = d.detalles
    ? `<mask id="${id}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}">
        <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white" stroke="none"/>
        <g data-cut fill="none" stroke="black">${d.detalles}</g>
      </mask>`
    : "";
  return `<svg ${base} fill="currentColor" stroke="currentColor" stroke-width="${trazo.toFixed(3)}">${recorte}
    <g${d.detalles ? ` mask="url(#${id})"` : ""}>${d.cuerpo}</g>${d.aparte || ""}</svg>`;
}

/*
  Modo ligero (Mario, 14/12): en celulares de gama baja la barra es blanca y
  sólida, sin desenfoque, y la burbuja se desliza sin lente de vidrio.
  - Por el celular: 2 GB de memoria o menos, Android con 4 núcleos o menos, o
    el ahorro de datos encendido (Chrome y Samsung Internet lo dicen).
  - Por cómo se mueve: si dos toques seguidos van a tirones, pasa a ligero el
    resto de la visita (así un iPhone en ahorro de batería no queda ligero).
  - Para probar: `?ligero=1` lo fuerza, `?ligero=0` lo quita, `?ligero=auto` vuelve a decidir solo.
*/
const LIGERO = "haki.ligero";
function guardado(clave, valor, sesion = false) {
  try {
    const s = sesion ? sessionStorage : localStorage;
    if (valor === undefined) return s.getItem(clave);
    if (valor === null) s.removeItem(clave);
    else s.setItem(clave, valor);
  } catch {}
  return null;
}
function celularLigero() {
  const prueba = new URLSearchParams(location.search).get("ligero");
  if (prueba === "1" || prueba === "0") guardado(LIGERO, prueba);
  if (prueba === "auto") { guardado(LIGERO, null); guardado(LIGERO, null, true); }
  const forzado = guardado(LIGERO);
  if (forzado) return forzado === "1";
  if (guardado(LIGERO, undefined, true) === "1") return true;
  const memoria = navigator.deviceMemory;
  const nucleos = navigator.hardwareConcurrency;
  const android = /Android/i.test(navigator.userAgent);
  if (navigator.connection?.saveData) return true;
  if (memoria && memoria <= 2) return true;
  if (android && nucleos && nucleos <= 4) return true;
  return false;
}

const reducido = matchMedia("(prefers-reduced-motion: reduce)");
let ligero = false;
let nav = null;
let motion = null;
let activo = 0;
let medida = null;

function anchoTexto(texto) {
  const ctx = (anchoTexto.c ||= document.createElement("canvas")).getContext("2d");
  ctx.font = FUENTE;
  return ctx.measureText(texto).width;
}

/** Margen inferior del iPhone (la rayita de inicio). */
function margenInferior() {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;bottom:0;height:0;padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden";
  document.body.appendChild(p);
  const v = parseFloat(getComputedStyle(p).paddingBottom) || 0;
  p.remove();
  return v;
}

function medir() {
  const ancho = Math.min(BAR.maxWidth, window.innerWidth - BAR.side * 2);
  const escala = Math.min(1.1, Math.max(0.86, ancho / BAR.width));
  const alto = BAR.height * escala;
  const layout = dockLayout(ancho, escala, TABS.map((tab) => anchoTexto(t(tab.texto))));
  // Como WhatsApp: unos 19 pt sobre el borde de abajo del iPhone (dock.web.tsx).
  const abajo = Math.max(18, margenInferior() - 15);
  return { ancho, escala, alto, layout, abajo };
}

const ajustes = () => ({
  layout: medida.layout,
  active: activo,
  animate: !reducido.matches,
  dark: false,
  background: "#FFFFFF",
  scale: medida.escala,
  barWidth: medida.ancho,
  // Mario (14/12): la barra quieta no dobla el fondo; la burbuja de vidrio sí está.
  refractRest: false,
  lens: !ligero,
  open: abrirTab,
});

/*
  Mide los cuadros mientras el dedo está en la barra. Va a tirones si la mitad
  de los cuadros tarda más de 36 ms (menos de 28 por segundo) o si un tercio
  pasa de 50 ms. Dos toques así seguidos → modo ligero.
*/
let lentos = 0;
function vigilarFluidez(barra) {
  let midiendo = false;
  let fin = 0;
  barra.addEventListener("pointerdown", () => {
    if (ligero || midiendo || document.visibilityState !== "visible") return;
    midiendo = true;
    fin = Infinity;
    const cuadros = [];
    let antes = performance.now();
    const paso = (ahora) => {
      cuadros.push(ahora - antes);
      antes = ahora;
      if (ahora < fin) return requestAnimationFrame(paso);
      midiendo = false;
      cuadros.shift(); // el primero incluye la espera hasta el toque
      if (cuadros.length < 12) return;
      const orden = [...cuadros].sort((a, b) => a - b);
      const mediana = orden[orden.length >> 1];
      const muyLentos = cuadros.filter((c) => c > 50).length / cuadros.length;
      if (mediana > 36 || muyLentos > 0.33) lentos++;
      else lentos = 0;
      if (lentos >= 2) {
        guardado(LIGERO, "1", true);
        setTimeout(() => ponerLigero(true), 400);
      }
    };
    requestAnimationFrame(paso);
    const soltar = () => {
      fin = performance.now() + 600; // y la burbuja que baja
      removeEventListener("pointerup", soltar, true);
      removeEventListener("pointercancel", soltar, true);
    };
    addEventListener("pointerup", soltar, true);
    addEventListener("pointercancel", soltar, true);
  });
}

function ponerLigero(si) {
  if (si === ligero && nav?.firstChild) return;
  ligero = si;
  document.documentElement.classList.toggle("dock-ligero", si);
  if (!nav) return;
  motion?.dispose();
  pintar();
}

function abrirTab(i) {
  const tab = TABS[i].id;
  if (tab === "inicio") {
    if (capaAbierta()) return cerrar();
    if ((location.hash || "#/").split("?")[0] !== "#/") return ir("#/");
    return window.scrollTo({ top: 0, behavior: reducido.matches ? "auto" : "smooth" });
  }
  if (capaAbierta() === tab) {
    document.querySelector(`.capa--${tab} .capa__panel`)?.scrollTo({ top: 0, behavior: "smooth" });
    document.querySelector(`.capa--${tab} .bolsa__lista`)?.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  abrir(tab);
}

/*
  iPhone solo abre el teclado si el campo recibe el foco dentro del toque, y el
  buscador se abre un instante después (cuando la lente llega). Un campo
  invisible toma el foco en el toque y se lo pasa al buscador al abrirse.
*/
function prepararTeclado() {
  let p = document.querySelector(".dock-app__teclado");
  if (!p) {
    p = document.createElement("input");
    p.className = "dock-app__teclado";
    p.type = "search";
    p.tabIndex = -1;
    p.setAttribute("aria-hidden", "true");
    document.body.appendChild(p);
  }
  p.focus({ preventScroll: true });
}

function etiquetaBolsa() {
  const n = cantidadTotal();
  return n ? t("cab.bolsaN", { n }) : t("app.bolsa");
}

function pintar() {
  const { ancho, escala, alto, layout, abajo } = medida;
  const tamIcono = ICONO * escala;
  const n = cantidadTotal();
  const cuenta = `<span class="dock-app__cuenta" ${n ? "" : "hidden"}>${n > 9 ? "9+" : n}</span>`;
  const celda = (i) => {
    const [izq, der] = layout.bounds[i];
    const inclina = layout.centres[i] * 2 - izq - der;
    return `left:${izq}px;width:${der - izq}px;padding-left:${Math.max(0, inclina)}px;padding-right:${Math.max(0, -inclina)}px`;
  };
  const caja = `width:${tamIcono}px;height:${tamIcono}px;margin-top:${3.2 * escala}px`;
  const texto = (i) => `<span class="dock-app__texto" style="margin-top:${ETIQUETA.gap * escala}px">${t(TABS[i].texto)}</span>`;
  const extra = (i) => (TABS[i].id === "bolsa" ? cuenta : "");

  const root = document.documentElement.style;
  root.setProperty("--dock-h", `${alto}px`);
  root.setProperty("--dock-abajo", `${abajo}px`);

  nav.innerHTML = `
    <div class="dock-app__marco" style="margin-left:${-ancho / 2}px;width:${ancho}px;height:${alto}px">
      <div class="dock-app__barra" data-testid="liquid-dock">
        <div class="dock-app__vidrio" style="background:rgba(255,255,255,${glassTint(false)});-webkit-backdrop-filter:blur(.5px) saturate(${SATURATION});backdrop-filter:blur(.5px) saturate(${SATURATION})"></div>
        <div class="dock-app__borde" aria-hidden="true"></div>
        <div class="dock-app__brillo" aria-hidden="true"></div>
        <div class="dock-app__capsula" style="top:${(alto - REST_HEIGHT * escala) / 2}px;width:${layout.widths[activo]}px;height:${REST_HEIGHT * escala}px"></div>
        <div class="dock-app__fila" style="font-size:${ETIQUETA.size * escala}px;line-height:${ETIQUETA.line / ETIQUETA.size}">
          ${TABS.map((tab, i) => `
            <button type="button" class="dock-app__tab" data-i="${i}" style="${celda(i)}"
              aria-label="${tab.id === "bolsa" ? etiquetaBolsa() : t(tab.texto)}" ${activo === i ? 'aria-current="page"' : ""}>
              <span class="dock-app__icono" style="${caja}">
                <span class="dock-app__linea">${dibujo(tab.icono, tamIcono, false)}</span>
                <span class="dock-app__lleno">${dibujo(tab.icono, tamIcono, true)}</span>
                ${extra(i)}
              </span>${texto(i)}
            </button>`).join("")}
        </div>
        <div class="dock-app__fila dock-app__tinta" aria-hidden="true" style="font-size:${ETIQUETA.size * escala}px;line-height:${ETIQUETA.line / ETIQUETA.size}">
          ${TABS.map((tab, i) => `
            <div class="dock-app__copia" style="${celda(i)}">
              <span class="dock-app__icono" style="${caja}"><span>${dibujo(tab.icono, tamIcono, true)}</span>${extra(i)}</span>${texto(i)}
            </div>`).join("")}
        </div>
        <canvas class="dock-app__lente" aria-hidden="true" data-testid="liquid-dock-refraction"
          style="left:${-GLASS_MARGIN}px;top:${-GLASS_MARGIN}px;width:${ancho + GLASS_MARGIN * 2}px;height:${alto + GLASS_MARGIN * 2}px"></canvas>
      </div>
    </div>`;

  const q = (s) => nav.querySelector(s);
  vigilarFluidez(q(".dock-app__barra"));
  motion = new DockMotion(
    { frame: q(".dock-app__marco"), bar: q(".dock-app__barra"), ink: q(".dock-app__tinta"), capsule: q(".dock-app__capsula"), canvas: q(".dock-app__lente") },
    ajustes()
  );
}

/** La pestaña de lo que se ve: la capa abierta, o Inicio. */
function poner(i) {
  if (i === activo) return;
  activo = i;
  nav.querySelectorAll(".dock-app__tab").forEach((b, j) => {
    if (j === i) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  motion?.update(ajustes());
}

function actualizarCuenta() {
  const n = cantidadTotal();
  nav.querySelectorAll(".dock-app__cuenta").forEach((c) => {
    c.hidden = !n;
    c.textContent = n > 9 ? "9+" : String(n);
  });
  nav.querySelector('.dock-app__tab[data-i="2"]')?.setAttribute("aria-label", etiquetaBolsa());
  motion?.update(ajustes()); // la lente vuelve a fotografiar las pestañas
}

export async function iniciarBarraApp() {
  try { await document.fonts.load(FUENTE); } catch {}
  nav = document.createElement("nav");
  nav.className = "dock-app";
  nav.setAttribute("aria-label", t("app.secciones"));
  document.body.appendChild(nav);
  activo = Math.max(0, TABS.findIndex((tab) => tab.id === capaAbierta()));
  medida = medir();
  ligero = celularLigero();
  document.documentElement.classList.toggle("dock-ligero", ligero);
  pintar();

  nav.addEventListener("click", (e) => {
    const b = e.target.closest(".dock-app__tab");
    if (!b) return;
    const i = Number(b.dataset.i);
    // detail 0 = teclado o lector de pantalla: nunca es el final de un arrastre.
    const arrastre = motion?.endedDrag();
    if (TABS[i].id === "buscar" && activo !== i && !arrastre) prepararTeclado();
    if (e.detail === 0) abrirTab(i);
    else if (!arrastre) motion?.tap(i);
  });

  document.addEventListener("haki:capa", (e) => {
    const tipo = e.detail;
    document.documentElement.dataset.capa = tipo || "";
    poner(Math.max(0, TABS.findIndex((tab) => tab.id === tipo)));
  });
  alCambiar(actualizarCuenta);

  // Girar el teléfono cambia el ancho: la barra se vuelve a armar.
  let espera = 0;
  window.addEventListener("resize", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      const nueva = medir();
      if (nueva.ancho === medida.ancho && nueva.abajo === medida.abajo) return;
      medida = nueva;
      motion?.dispose();
      pintar();
    }, 120);
  });
}
