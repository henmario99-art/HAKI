/*
  App instalada (iPhone): la franja de la hora toma el color de la parte de
  arriba de la portada que se está viendo, para que no se vea un corte blanco
  (Mario, 23/12). En cualquier otro momento (al bajar, en una prenda o con una
  pestaña abierta) vuelve a blanco, como el resto de la tienda.
  La página empieza debajo de esa franja y cada iOS la pinta a su manera: con la
  etiqueta theme-color, con el fondo de <html> o, desde iOS 26, con el color de
  una tira fija pegada arriba. Se ponen las tres. Mismo archivo en HAKI y VERUM.
*/
const BLANCO = "#ffffff";
const raiz = document.documentElement;
const medidos = new Map(); // foto → color de arriba
let capa = null;
let pendiente = false;
let puesto = "";

const hex = (rgb) => "#" + rgb.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
const partes = (color) => /^#/.test(color)
  ? color.match(/[0-9a-f]{2}/gi).map((n) => parseInt(n, 16))
  : color.match(/[\d.]+/g).slice(0, 3).map(Number);

/** Color que más se repite en el borde de arriba de la foto (la mediana). */
function colorDeArriba(foto) {
  const src = foto.currentSrc || foto.src;
  if (medidos.has(src)) return medidos.get(src);
  if (!foto.complete || !foto.naturalWidth) {
    foto.addEventListener("load", pintarReloj, { once: true });
    return null;
  }
  let color = null;
  try {
    const lienzo = document.createElement("canvas");
    lienzo.width = 48; lienzo.height = 1;
    const c = lienzo.getContext("2d", { willReadFrequently: true });
    c.drawImage(foto, 0, 0, foto.naturalWidth, Math.max(1, foto.naturalHeight / 100), 0, 0, 48, 1);
    const d = c.getImageData(0, 0, 48, 1).data;
    color = hex([0, 1, 2].map((k) => [...d].filter((_, i) => i % 4 === k).sort((a, b) => a - b)[24]));
  } catch {} // foto de otro sitio: queda el color de respaldo
  medidos.set(src, color);
  return color;
}

function colorPortada(p) {
  const foto = p.querySelector(".portada__diapo.is-on .portada__foto, .portada__otra.is-on img") ||
    p.querySelector("img.portada__img, .portada__img img");
  return (foto && colorDeArriba(foto)) || p.dataset.reloj || "#060606";
}

/** iOS 26: una tira nueva por color (WebKit se queda con el que leyó de la anterior). */
function ponerTira(color) {
  document.getElementById("tira-reloj")?.remove();
  const tira = document.createElement("div");
  tira.id = "tira-reloj";
  tira.setAttribute("aria-hidden", "true");
  tira.style.cssText = `position:fixed;top:0;left:0;width:100%;height:12px;z-index:2147483647;pointer-events:none;background-color:rgba(${partes(color).join(",")},.02)`;
  document.body.appendChild(tira);
}

function pintar() {
  pendiente = false;
  if (!raiz.classList.contains("modo-app")) return;
  let color = BLANCO;
  const p = document.querySelector(".pantalla:not(.pantalla--saliente) .portada");
  if (p && raiz.dataset.modo === "inicio") {
    const dePortada = colorPortada(p);
    const [r, g, b] = partes(dePortada);
    raiz.style.setProperty("--reloj", dePortada);
    raiz.style.setProperty("--reloj-letra", r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#111" : "#fff");
    const arriba = p.previousElementSibling?.classList.contains("aviso-envio") ? p.previousElementSibling : p;
    const hueco = parseFloat(getComputedStyle(p.closest(".pantalla")).paddingTop) || 0;
    if (!capa && arriba.getBoundingClientRect().top <= hueco + 1 && p.getBoundingClientRect().bottom > 40) color = dePortada;
  }
  const entrada = raiz.classList.contains("con-entrada") && !raiz.classList.contains("entrada-fuera") && document.querySelector(".entrada");
  if (entrada) color = hex(partes(getComputedStyle(entrada).backgroundColor));
  if (color === puesto) return;
  puesto = color;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  raiz.style.backgroundColor = color;
  ponerTira(color);
}

export function pintarReloj() {
  if (pendiente) return;
  pendiente = true;
  requestAnimationFrame(pintar);
}

export function iniciarReloj() {
  addEventListener("scroll", pintarReloj, { passive: true });
  addEventListener("resize", pintarReloj);
  document.addEventListener("haki:capa", (e) => { capa = e.detail; pintarReloj(); });
  document.addEventListener("portada:cambio", pintarReloj); // otra foto en la portada
  pintarReloj();
}
