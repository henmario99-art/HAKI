// Catálogo: carga, normaliza y busca prendas. Única fuente de datos de la UI.
import { tienda } from "../data/tienda.js";
// HAKI: el catálogo en vivo del admin (tallas, precios y descuentos de hoy).
import { catalogoActual } from "./catalogo-vivo.js";

const ORDEN_TALLAS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

let datos = { prendas: [], secciones: {}, origen: "haki" };
let porId = new Map();

export async function cargarCatalogo() {
  const catalogoHaki = await catalogoActual();
  // HAKI: lo agotado no se muestra ni se sugiere. Fuera los colores sin ninguna
  // talla y las prendas que se quedan sin colores (en ninguna lista, búsqueda ni enlace).
  const prendas = catalogoHaki.prendas
    .map((p) => ({ ...p, variantes: p.variantes.filter((v) => !agotada(v)) }))
    .filter((p) => p.variantes.length);
  const ids = new Set(prendas.map((p) => p.id));
  const secciones = Object.fromEntries(
    Object.entries(catalogoHaki.secciones || {}).map(([k, lista]) => [k, lista.filter((id) => ids.has(id))])
  );
  datos = { ...catalogoHaki, prendas, secciones };
  porId = new Map(datos.prendas.map((p) => [p.id, p]));
  return datos;
}

export const todas = () => datos.prendas;
export const prenda = (id) => porId.get(id) || null;
export const seccion = (nombre) => (datos.secciones?.[nombre] || []).map(prenda).filter(Boolean);
export const variante = (p, vid) => p.variantes.find((v) => v.id === vid) || p.variantes[0];
export const nombreCategoria = (slug) => tienda.categorias.find((c) => c.slug === slug)?.nombre || slug;
export const porCategoria = (slug) => datos.prendas.filter((p) => p.categoria === slug);
/** Una variante sin ninguna talla disponible. */
export const agotada = (v) => !Object.values(v.tallas || {}).some((n) => n > 0);

/** Tarjetas: una por prenda y color (como «Explore»). */
export const tarjetasDe = (prendas) => prendas.flatMap((p) => p.variantes.map((v) => ({ p, v })));

export const tallasOrdenadas = (v) =>
  Object.keys(v.tallas).sort((a, b) => ORDEN_TALLAS.indexOf(a) - ORDEN_TALLAS.indexOf(b));
export const disponible = (v, talla) => (v.tallas[talla] || 0) > 0;

export const precio = (n) => `$${Number(n || 0).toFixed(2)}`;
/** Precio con el descuento del admin: nuevo y el de antes tachado en rojo (como la web anterior). */
export const precioHtml = (v) =>
  v.precioAntes
    ? `<span class="precio-oferta">${precio(v.precio)}</span> <s class="precio-antes">${precio(v.precioAntes)}</s>`
    : precio(v.precio);
/** «HAKI · BATC-02»: el código es el del color elegido (es el que se pide por WhatsApp). */
export const codigoDe = (p, v) => v?.codigo || p.codigo || null;
// HAKI: las prendas no muestran código en ninguna parte (se sigue pudiendo buscar por él).
export const marcaCodigo = (p) => p.marca;
export const urlPrenda = (p, v) =>
  `#/prenda/${encodeURIComponent(p.id)}${v && p.variantes.length > 1 ? `?color=${encodeURIComponent(v.id)}` : ""}`;

// ---------- búsqueda ----------
const normal = (s) =>
  String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function textoBusqueda(p) {
  return normal(
    [p.nombre, p.marca, p.codigo, nombreCategoria(p.categoria), p.categoria, ...p.variantes.flatMap((v) => [v.color, v.codigo])]
      .filter(Boolean)
      .join(" ")
  );
}

export function buscar(consulta) {
  const palabras = normal(consulta).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  return datos.prendas
    .map((p) => {
      const t = textoBusqueda(p);
      if (!palabras.every((w) => t.includes(w))) return null;
      const n = normal(p.nombre);
      // Coincidencias exactas de código y nombre primero.
      const codigos = [p.codigo, ...p.variantes.map((v) => v.codigo)].filter(Boolean).map(normal);
      const peso = (codigos.some((c) => palabras.includes(c)) ? 0 : 2) + (n.startsWith(palabras[0]) ? 0 : 1);
      return { p, peso };
    })
    .filter(Boolean)
    .sort((a, b) => a.peso - b.peso)
    .map((r) => r.p);
}

/** Resultados como tarjetas: si la búsqueda nombra un color, solo esa variante. */
export function buscarTarjetas(consulta) {
  const palabras = normal(consulta).split(/\s+/).filter(Boolean);
  return buscar(consulta).flatMap((p) => {
    const base = normal([p.nombre, p.marca, p.codigo, nombreCategoria(p.categoria), p.categoria].filter(Boolean).join(" "));
    const vs = p.variantes.filter((v) => palabras.every((w) => `${base} ${normal(v.color)} ${normal(v.codigo)}`.includes(w)));
    return (vs.length ? vs : p.variantes).map((v) => ({ p, v }));
  });
}
