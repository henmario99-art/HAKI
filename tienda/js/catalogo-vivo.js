// HAKI: catálogo en vivo, el mismo que edita el admin (tallas, precios, descuentos,
// prendas nuevas o en borrador). Misma lógica que herramientas/importar-haki.py.
// Si no hay conexión, usa la última copia guardada; si tampoco hay, la copia de la web.
import { catalogoHaki } from "../data/catalogo-haki.js";

const EDGE = "https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-operations?mode=public-catalog";
const PROPIA = "/.netlify/functions/public-catalog";
const CLAVE = "haki.catalogo.v1";
const TALLAS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const COLECCION = {
  "collection-1": "manga-corta",
  "collection-2": "manga-larga",
  "collection-3": "pants-shorts",
  "collection-4": "oversized",
};
const COLORES = {
  negra: "Negro", negro: "Negro", blanca: "Blanco", blanco: "Blanco", gris: "Gris", roja: "Rojo",
  rojo: "Rojo", red: "Rojo", morada: "Morado", morado: "Morado", azul: "Azul", verde: "Verde", beige: "Beige",
};
const GUIAS = new Set(["compression", "oversized", "pants", "shorts"]);

const normal = (s) => String(s ?? "").normalize("NFD").replace(/[^\x00-\x7f]/g, "").toLowerCase();
const frase = (s) => {
  s = String(s ?? "").replace(/\s+/g, " ").trim();
  return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;
};
const slug = (s) => normal(s).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";

function sinColor(nombre) {
  const limpio = nombre
    .split(/(\s+|\/|-)/)
    .filter((p) => !(normal(p) in COLORES))
    .join("")
    .replace(/^[\s/-]+/, "")
    .replace(/[\s/-]+$/, "");
  return limpio.replace(/\s+/g, " ").trim() || nombre;
}
const unicos = (xs) => [...new Set(xs)];
const colorAdmin = (p) => (p.colores || []).filter((c) => c && !String(c).startsWith("#")).join("/") || null;
const colorNombre = (p) =>
  unicos(String(p.nombre).split(/[\s/-]+/).filter((w) => normal(w) in COLORES).map((w) => COLORES[normal(w)])).join("/") || null;
const colorDe = (p) => colorNombre(p) || colorAdmin(p);

function etiquetas(miembros) {
  for (const f of [colorAdmin, colorNombre, (m) => frase(m.nombre)]) {
    const xs = miembros.map(f);
    if (xs.every(Boolean) && new Set(xs).size === xs.length) return xs;
  }
  return miembros.map((_, i) => `Diseño ${i + 1}`);
}

function guiaTallas(miembros, categoria) {
  const elegida = miembros.map((m) => m.tipoGuiaTallas).find((g) => GUIAS.has(g));
  if (elegida) return elegida;
  const n = normal(miembros.map((m) => m.nombre).join(" "));
  if (/gorro|gorra|calceta/.test(n)) return null;
  if (categoria === "oversized") return "oversized";
  if (categoria === "pants-shorts") return /short|calzoneta|bermuda/.test(n) ? "shorts" : "pants";
  return "compression";
}

// ---------- fotos ----------
// Las fotos que ya trae la web (reducidas, con el tono de la esquina del corazón).
const locales = new Map(
  catalogoHaki.prendas.flatMap((p) => p.variantes.flatMap((v) => v.fotos)).filter((f) => f.origen).map((f) => [f.origen, f])
);
const enDesarrollo = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const ORIGEN = "https://uysfqzlihiosebqzvfrl.supabase.co/storage/v1/object/public/haki-public/";

/** Foto nueva del admin: Netlify la entrega reducida (igual que la web anterior). */
function reducida(src, ancho) {
  let original = src;
  if (src.startsWith(ORIGEN)) {
    const ruta = decodeURIComponent(src.slice(ORIGEN.length));
    if (!/^catalog\/[a-z0-9][a-z0-9._-]{0,239}\.(?:jpe?g|png|webp|gif|avif)$/i.test(ruta)) return src;
    original = `/.netlify/functions/catalog-image?path=${encodeURIComponent(ruta)}`;
  } else if (!/^https?:/.test(src)) {
    original = "/" + src.replace(/^\/+/, "");
  } else return src;
  if (enDesarrollo) return src.startsWith("http") ? src : original;
  return `/.netlify/images?url=${encodeURIComponent(original)}&w=${ancho}&q=80`;
}

function foto(src) {
  if (!src) return null;
  return locales.get(src) || { src: reducida(src, 900), w: 900, h: 1200, mini: reducida(src, 520), wMini: 520, tono: "oscuro" };
}

// ---------- descuentos (los del admin, redondeados igual que el admin) ----------
const pct = (v) => (Number.isInteger(v) && v >= 0 && v <= 90 ? v : null);
function conDescuento(m, general) {
  const centavos = Math.round(Number(m.precio) * 100);
  const porcentaje = pct(m.descuento) ?? general;
  if (!porcentaje || !(centavos > 0)) return { precio: Number(m.precio) || 0 };
  return {
    precio: Math.round((centavos * (100 - porcentaje)) / 100) / 100,
    precioAntes: centavos / 100,
    descuento: porcentaje,
  };
}

/** Del catálogo público del admin a las fichas de la tienda (una por prenda, con sus colores). */
export function armar(datos) {
  const general = pct(datos.config?.descuentoGeneral) ?? 0;
  const productos = datos.products.filter((p) => p && p.codigo && !p.borrador);
  const porCodigo = new Map(productos.map((p) => [p.codigo, p]));
  const padre = new Map(productos.map((p) => [p.codigo, p.codigo]));
  const raiz = (c) => {
    while (padre.get(c) !== c) {
      padre.set(c, padre.get(padre.get(c)));
      c = padre.get(c);
    }
    return c;
  };
  for (const p of productos) if (p.colorDe && porCodigo.has(p.colorDe)) padre.set(raiz(p.codigo), raiz(p.colorDe));

  const grupos = new Map();
  for (const p of productos) {
    const r = raiz(p.codigo);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(p);
  }

  const prendas = [], nuevos = [], vendidos = [];
  for (const miembros of grupos.values()) {
    const base = miembros[0];
    const nombres = miembros.map((m) => frase(sinColor(m.nombre)));
    const nombre = new Set(nombres).size === 1 ? nombres[0] : frase(sinColor(base.nombre));
    const cols = miembros.length > 1 ? etiquetas(miembros) : [colorDe(base)];

    const variantes = miembros.map((m, i) => {
      const tallas = Object.fromEntries(
        Object.entries(m.tallas || {})
          .sort(([a], [b]) => (TALLAS.indexOf(a) + 99) % 99 - (TALLAS.indexOf(b) + 99) % 99)
          .map(([t, v]) => [t, v ? 1 : 0])
      );
      return {
        id: slug(m.codigo),
        codigo: m.codigo,
        color: cols[i],
        ...conDescuento(m, general),
        fotos: ["imagen", "imagen2", "imagen3", "imagen4"].map((c) => foto(m[c])).filter(Boolean),
        tallas,
      };
    });

    const coleccion = miembros.flatMap((m) => m.colecciones || []).find((c) => COLECCION[c]);
    let categoria = COLECCION[coleccion];
    if (!categoria) {
      const n = normal(miembros.map((m) => m.nombre).join(" "));
      categoria = /pant|short|jogger|legging/.test(n) ? "pants-shorts"
        : n.includes("manga larga") ? "manga-larga"
        : /oversize|boxy/.test(n) ? "oversized"
        : "manga-corta";
    }
    const desc = (miembros.map((m) => m.descripcion).find((d) => String(d || "").trim()) || "").trim();
    const id = slug(base.codigo);
    prendas.push({
      id, marca: "HAKI", codigo: base.codigo, nombre, categoria,
      guia: guiaTallas(miembros, categoria),
      descripcion: desc ? { texto: desc } : null,
      variantes,
    });
    if (miembros.some((m) => m.novedad)) nuevos.push(id);
    if (miembros.some((m) => m.masVendido)) vendidos.push(id);
  }

  const conStock = prendas.filter((p) => p.variantes.some((v) => Object.values(v.tallas).some(Boolean))).map((p) => p.id);
  return {
    origen: "haki",
    prendas,
    secciones: {
      nuevos: nuevos.length ? nuevos : prendas.slice(0, 8).map((p) => p.id),
      masVendidos: vendidos.length ? vendidos : prendas.slice(0, 6).map((p) => p.id),
      sugeridosBusqueda: nuevos.filter((i) => conStock.includes(i)).slice(0, 4).length
        ? nuevos.filter((i) => conStock.includes(i)).slice(0, 4)
        : conStock.slice(0, 4),
    },
  };
}

const valido = (d) => d && typeof d.config === "object" && d.config && Array.isArray(d.products);

async function pedir(url) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("catálogo no disponible");
  const d = await r.json();
  if (!valido(d)) throw new Error("catálogo no válido");
  return d;
}

/** El catálogo al día; si no hay conexión, la última copia; si no, la de la web. */
export async function catalogoActual() {
  for (const url of [EDGE, PROPIA]) {
    try {
      const d = await pedir(url);
      try { localStorage.setItem(CLAVE, JSON.stringify({ products: d.products, config: { descuentoGeneral: d.config.descuentoGeneral } })); } catch {}
      return armar(d);
    } catch {}
  }
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) || "null");
    if (valido(d)) return armar(d);
  } catch {}
  return catalogoHaki;
}
