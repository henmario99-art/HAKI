/*
  Navegación tipo app: rutas con «#/», historial real (atrás del navegador y
  gesto de iOS) y un fundido corto de la pantalla nueva.
*/
const DURACION = 160; // fundido de la pantalla nueva
const reducido = matchMedia("(prefers-reduced-motion: reduce)");

let rutas = [];
let contenedor;
let alRenderizar = () => {};
let actual = null; // { el, clave, idx }
let ultimoGestoBorde = 0;
const scrolls = new Map();

let traducirViejo = () => null;

export function iniciarRouter({ el, definiciones, despues, traducir }) {
  contenedor = el;
  rutas = definiciones;
  alRenderizar = despues || alRenderizar;
  traducirViejo = traducir || traducirViejo;
  history.scrollRestoration = "manual";
  if (!history.state || typeof history.state.idx !== "number") {
    history.replaceState({ idx: 0 }, "", location.href);
  }
  window.addEventListener("popstate", alVolver);
  vigilarGestoBorde();
  pintar("ninguna");
}

const idxActual = () => history.state?.idx ?? 0;

/** Navega a una ruta nueva («#/…»). */
export function ir(url, { reemplazar = false } = {}) {
  if (url === location.hash && !reemplazar) {
    window.scrollTo({ top: 0, behavior: reducido.matches ? "auto" : "smooth" });
    return;
  }
  guardarScroll();
  const idx = reemplazar ? idxActual() : idxActual() + 1;
  if (reemplazar) history.replaceState({ idx }, "", url);
  else history.pushState({ idx }, "", url);
  scrolls.delete(idx);
  pintar("adelante");
}

/** Igual que ir(), pero reutiliza la entrada actual del historial (para salir de una capa). */
export function irDesdeCapa(url) {
  guardarScroll();
  const idx = idxActual() + 1;
  history.replaceState({ idx }, "", url);
  scrolls.delete(idx);
  pintar("adelante");
}

export function atras(respaldo = "#/") {
  if (idxActual() > 0) history.back();
  else ir(respaldo, { reemplazar: true });
}

function alVolver(e) {
  // Las capas (menú, bolsa, buscador) gestionan sus propias entradas.
  document.dispatchEvent(new CustomEvent("verum:popstate", { detail: e.state }));
  const clave = claveDe(location.hash);
  if (actual && clave === actual.clave) return;
  const idx = e.state?.idx ?? 0;
  const gesto = performance.now() - ultimoGestoBorde < 700;
  pintar(gesto ? "ninguna" : idx < (actual?.idx ?? 0) ? "atras" : "adelante");
}

function claveDe(hash) {
  return (hash || "#/").replace(/^#/, "") || "/";
}

function resolver(hash) {
  const [ruta, qs = ""] = claveDe(hash).split("?");
  for (const r of rutas) {
    const m = ruta.match(r.patron);
    if (m) {
      const vista = r.vista({ id: m[1] ? decodeURIComponent(m[1]) : null, query: new URLSearchParams(qs) });
      if (vista) return vista;
    }
  }
  return null;
}

function guardarScroll(idx = actual?.idx) {
  if (idx != null) scrolls.set(idx, window.scrollY);
}

function pintar(direccion) {
  // Enlaces de la web anterior (#producto/BATC-05, #coleccion/collection-1…) → rutas nuevas.
  const nuevo = traducirViejo(location.hash);
  if (nuevo) history.replaceState({ idx: idxActual() }, "", nuevo);
  let vista = resolver(location.hash);
  if (!vista) {
    history.replaceState({ idx: idxActual() }, "", "#/");
    vista = resolver("#/");
  }
  if (actual) guardarScroll();

  /*
    HAKI: antes la pantalla anterior se congelaba y se deslizaba junto con la
    nueva (dos páginas enteras con todas sus fotos moviéndose a la vez) y el
    iPhone se trababa al abrir una prenda. Ahora la anterior se quita al
    instante y solo la nueva aparece con un fundido corto.
  */
  const nueva = document.createElement("div");
  nueva.className = "pantalla";
  nueva.innerHTML = vista.html;
  const idx = idxActual();
  actual?.el.remove();
  contenedor.appendChild(nueva);
  alRenderizar(vista, nueva);
  vista.montar?.(nueva);
  window.scrollTo(0, scrolls.get(idx) ?? 0);

  actual = { el: nueva, clave: claveDe(location.hash), idx };
  document.title = vista.titulo;

  if (direccion !== "ninguna" && !reducido.matches) {
    nueva.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DURACION, easing: "ease-out" });
  }
}

/** Si el usuario vuelve con el gesto de borde de iOS, Safari ya anima: no animamos dos veces. */
function vigilarGestoBorde() {
  let desdeBorde = false;
  window.addEventListener(
    "touchstart",
    (e) => {
      const x = e.touches[0].clientX;
      desdeBorde = x < 28 || x > window.innerWidth - 28;
    },
    { passive: true }
  );
  const fin = () => {
    if (desdeBorde) ultimoGestoBorde = performance.now();
    desdeBorde = false;
  };
  window.addEventListener("touchend", fin, { passive: true });
  window.addEventListener("touchcancel", fin, { passive: true });
}
