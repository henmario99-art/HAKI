// Estado del cliente: bolsa, favoritos y prendas vistas, guardados en este dispositivo.
import { tienda } from "../data/tienda.js";
import { prenda, variante, disponible, precio } from "./catalog.js";
import { t } from "./i18n.js";

const CLAVE_BOLSA = "haki.bolsa.v1";
const CLAVE_FAVS = "haki.favoritos.v2"; // v2: por prenda y color
const CLAVE_VISTOS = "haki.vistos.v1";
const MAX_VISTOS = 12;
const oyentes = new Set();

let bolsa = leer(CLAVE_BOLSA, []);
let favoritos = new Set(leer(CLAVE_FAVS, []));
let vistos = leer(CLAVE_VISTOS, []); // [{ id, variante }], la más reciente primero

function leer(clave, porDefecto) {
  try {
    const v = JSON.parse(localStorage.getItem(clave));
    return v ?? porDefecto;
  } catch {
    return porDefecto;
  }
}
function guardar() {
  try {
    localStorage.setItem(CLAVE_BOLSA, JSON.stringify(bolsa));
    localStorage.setItem(CLAVE_FAVS, JSON.stringify([...favoritos]));
  } catch {
    /* modo privado sin espacio: la bolsa sigue en memoria */
  }
  oyentes.forEach((fn) => fn());
}

export const alCambiar = (fn) => (oyentes.add(fn), () => oyentes.delete(fn));

/** Quita de la bolsa lo que ya no existe en el catálogo cargado. */
export function sanearBolsa() {
  const antes = bolsa.length;
  bolsa = bolsa.filter((l) => {
    const p = prenda(l.id);
    return p && p.variantes.some((v) => v.id === l.variante) && l.cantidad > 0;
  });
  if (bolsa.length !== antes) guardar();
}

// ---------- bolsa ----------
const clave = (l) => `${l.id}|${l.variante}|${l.talla}`;

export function lineas() {
  return bolsa
    .map((l) => {
      const p = prenda(l.id);
      if (!p) return null;
      const v = variante(p, l.variante);
      return { ...l, clave: clave(l), p, v, total: v.precio * l.cantidad };
    })
    .filter(Boolean);
}
export const cantidadTotal = () => bolsa.reduce((n, l) => n + l.cantidad, 0);
export const subtotal = () => lineas().reduce((n, l) => n + l.total, 0);

// ---------- envío y código de descuento (como en la web actual de HAKI) ----------
// Envío por encomienda: $1 por prenda; gratis desde tienda.envio.meta o con un código válido.
const CLAVE_CODIGO = "haki.descuento.v1";
export const descuento = { codigo: "", valido: false, escrito: "", estado: "", ok: false };

export function totales() {
  const n = lineas().reduce((k, l) => k + l.cantidad, 0);
  const centavos = Math.round(subtotal() * 100);
  const meta = Math.round(tienda.envio.meta * 100);
  const porMeta = n > 0 && centavos >= meta;
  const porCodigo = n > 0 && descuento.valido;
  const gratis = porMeta || porCodigo;
  const envio = !n || gratis ? 0 : Math.round(tienda.envio.porPrenda * 100) * n;
  return {
    subtotal: centavos / 100,
    envio: envio / 100,
    total: (centavos + envio) / 100,
    gratis,
    porMeta,
    falta: Math.max(0, meta - centavos) / 100,
    progreso: Math.min(100, (centavos / meta) * 100),
    meta: meta / 100,
  };
}

let revisando = 0;
// Respuestas ya conocidas en esta visita: el mismo código no se vuelve a preguntar.
const revisados = new Map();
let calentada = false;
/**
  La función del código «duerme» si nadie la usa y la primera respuesta tarda.
  Al abrir el carrito se despierta con una consulta vacía (no cuenta como intento).
*/
export function calentarCodigo() {
  if (calentada) return;
  calentada = true;
  fetch("/.netlify/functions/discount-code", {
    method: "POST", headers: { "content-type": "application/json" }, body: '{"code":""}',
  }).catch(() => {});
}

/** Revisa el código con la función de la web (/.netlify/functions/discount-code). */
export async function revisarCodigo(crudo) {
  const codigo = String(crudo || "").normalize("NFKC").replace(/\s+/g, "").toUpperCase().slice(0, 30);
  descuento.escrito = codigo;
  const turno = ++revisando;
  if (!codigo) {
    Object.assign(descuento, { codigo: "", valido: false, estado: "", ok: false });
    try { localStorage.removeItem(CLAVE_CODIGO); } catch { /* nada */ }
    return guardar();
  }
  if (codigo === descuento.codigo && descuento.valido) return;
  Object.assign(descuento, { estado: t("codigo.revisando"), ok: false });
  oyentes.forEach((fn) => fn());
  let r = revisados.has(codigo) ? { valid: revisados.get(codigo), code: codigo } : null;
  let espera = false;
  if (!r) {
    try {
      const resp = await fetch("/.netlify/functions/discount-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: codigo }),
        signal: AbortSignal.timeout(10000),
      });
      espera = resp.status === 429; // demasiados intentos seguidos
      r = resp.ok ? await resp.json() : null;
      if (r && typeof r.valid === "boolean") revisados.set(codigo, r.valid);
    } catch { /* sin conexión */ }
  }
  if (turno !== revisando) return; // ya escribió otro código
  if (r?.valid === true) {
    Object.assign(descuento, { codigo: r.code || codigo, valido: true, estado: t("codigo.aplicado"), ok: true });
    try { localStorage.setItem(CLAVE_CODIGO, descuento.codigo); } catch { /* nada */ }
  } else {
    const estado = espera ? "codigo.espera" : r ? "codigo.invalido" : "codigo.sinConexion";
    Object.assign(descuento, { codigo: "", valido: false, estado: t(estado), ok: false });
    try { localStorage.removeItem(CLAVE_CODIGO); } catch { /* nada */ }
  }
  guardar();
}
/** Al abrir la tienda, vuelve a revisar el código guardado. */
export function iniciarDescuento() {
  let guardado = "";
  try { guardado = localStorage.getItem(CLAVE_CODIGO) || ""; } catch { /* nada */ }
  if (guardado) revisarCodigo(guardado);
}

export function agregar(id, varianteId, talla) {
  const p = prenda(id);
  if (!p || !disponible(variante(p, varianteId), talla)) return false;
  const existente = bolsa.find((l) => l.id === id && l.variante === varianteId && l.talla === talla);
  if (existente) existente.cantidad += 1;
  else bolsa.push({ id, variante: varianteId, talla, cantidad: 1 });
  guardar();
  return true;
}
export function cambiarCantidad(k, delta) {
  const l = bolsa.find((x) => clave(x) === k);
  if (!l) return;
  l.cantidad = Math.max(1, Math.min(10, l.cantidad + delta));
  guardar();
}
export function quitar(k) {
  bolsa = bolsa.filter((x) => clave(x) !== k);
  guardar();
}

// ---------- favoritos ----------
// HAKI: el «me gusta» es de un color concreto («prenda|color»), no de todos los colores de la prenda.
export const claveFavorito = (p, v) => `${p.id}|${(v || p.variantes[0]).id}`;
export const esFavorito = (id) => favoritos.has(id);
export function alternarFavorito(id) {
  favoritos.has(id) ? favoritos.delete(id) : favoritos.add(id);
  guardar();
  const on = favoritos.has(id);
  document.dispatchEvent(new CustomEvent("verum:favoritos", { detail: { id, on } }));
  return on;
}
/** [{ p, v }] con «me gusta» que siguen en el catálogo (prenda y color), la última marcada primero. */
export const favoritosLista = () =>
  [...favoritos]
    .reverse()
    .map((clave) => {
      const [id, vid] = clave.split("|");
      const p = prenda(id);
      const v = p?.variantes.find((x) => x.id === vid);
      return v ? { p, v } : null;
    })
    .filter(Boolean);

// ---------- vistas recientemente ----------
export function registrarVisto(id, varianteId) {
  vistos = [{ id, variante: varianteId }, ...vistos.filter((x) => x.id !== id)].slice(0, MAX_VISTOS);
  try {
    localStorage.setItem(CLAVE_VISTOS, JSON.stringify(vistos));
  } catch {
    /* sin espacio: se recuerdan solo durante esta visita */
  }
}
/** [{ p, v }] de las prendas vistas que siguen en el catálogo. */
export const vistosLista = () =>
  vistos
    .map(({ id, variante: vid }) => {
      const p = prenda(id);
      return p && { p, v: variante(p, vid) };
    })
    .filter(Boolean);

// ---------- pedido por WhatsApp ----------
export function mensajePedido() {
  const ls = lineas();
  const partes = [t("wa.hola", { tienda: tienda.nombre }), ""];
  ls.forEach((l, i) => {
    partes.push(`${i + 1}. ${l.p.nombre}`);
    partes.push(`   ${t("wa.color")}: ${l.v.color || "—"}`);
    partes.push(`   ${t("wa.talla")}: ${l.talla}`);
    partes.push(`   ${t("wa.cantidad")}: ${l.cantidad}`);
    partes.push(`   ${t("wa.precio")}: ${precio(l.v.precio)}${
      l.v.descuento ? ` (${l.v.descuento}% de descuento, antes ${precio(l.v.precioAntes)})` : ""}`);
    partes.push("");
  });
  const tt = totales();
  if (descuento.valido) partes.push(`${t("codigo.titulo")}: ${descuento.codigo} (${t("envio.gratis").toLowerCase()})`);
  partes.push(`${t("wa.subtotal")}: ${precio(tt.subtotal)}`);
  partes.push(`${t("envio.titulo")}: ${tt.gratis ? t("envio.gratis") : precio(tt.envio)}`);
  partes.push(`${t("envio.total")}: ${precio(tt.total)}`);
  partes.push("");
  partes.push(t("wa.cierre"));
  return partes.join("\n");
}

export function urlWhatsApp() {
  const numero = String(tienda.whatsapp || "").replace(/\D/g, "");
  const texto = encodeURIComponent(mensajePedido());
  return numero ? `https://wa.me/${numero}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
