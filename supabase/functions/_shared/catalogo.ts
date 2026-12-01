// What the store may see, and what its settings may hold. Same list for both
// directions: a key that is not here is neither saved nor published.
export const SIZES = ['S', 'M', 'L', 'XL'];
const TEXT = ('pais tema frase marca anuncio anuncio2 anuncio3 subfrase whatsapp envioFalta envioListo envioTexto totalTexto buscarTexto datosTitulo ' +
  'fuenteTexto fuenteTitulos gratisTexto nombreTexto nombrePlaceholder tipoPortada botonPortada botonPortada2 estiloBotonPortada estiloBotonPortada2 ' +
  'carritoAviso carritoAyuda carritoVacio carritoAyudaVacio carritoTitulo carritoAntetitulo eliminarTexto resumenTitulo subtotalTexto whatsappTexto ' +
  'instagramTexto municipioTexto municipioPlaceholder departamentoTexto departamentoPlaceholder envioInformacion saludoCotizacion sugerenciasTalla ' +
  'sugerenciasTexto sugerenciasTitulo sugerenciasAgregar tituloColecciones instagram portadaRevision portadaMovilRevision portadaMobileRevision ' +
  'portadaTabletRevision portadaDesktopRevision portadaOriginalRevision catalogVersion').split(' ');
const URLS = ('tiktok facebook portada portadaMovil portadaMobile portadaTablet portadaDesktop portadaOriginal portadaRespaldo iconoHaki horizonUrl ' +
  'enlacePortada enlacePortada2 videoPortada').split(' ');
const NUMBERS = ('envioMeta envioCosto descuentoGeneral portadaWidth portadaHeight portadaMovilWidth portadaMovilHeight portadaMobileWidth portadaMobileHeight ' +
  'portadaTabletWidth portadaTabletHeight portadaDesktopWidth portadaDesktopHeight portadaOriginalWidth portadaOriginalHeight').split(' ');
const OBJECTS = ['gymrat', 'tipografia', 'colecciones', 'informacion'];
export const CONFIG_KEYS = new Set([...TEXT, ...URLS, ...NUMBERS, ...OBJECTS, 'moneda', 'envioPorPrenda', 'nuevoDropIds']);

export const validCurrency = (value: unknown) => typeof value === 'string' && /^[\p{Sc}\p{L}.]{1,5}$/u.test(value.trim());
/** Links and images: the store's own paths, anchors or https. */
export const validLink = (value: unknown) =>
  typeof value === 'string' && value.length <= 1200 && (value === '' || /^https:\/\/[^\s"'<>`\\]+$/i.test(value) || /^(#|\.?\/(?!\/)|images\/|videos\/|\?)[^\s"'<>`\\]*$/i.test(value) || /^#$/.test(value));

const URL_KEY = /^(imagen\d?|image|src|url|href|enlace|video|icono)$/i;
/** Plain data only, with bounded depth and size. */
function plain(value: unknown, depth = 0, key = ''): any {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return URL_KEY.test(key) && !validLink(value) ? '' : value.slice(0, 12000);
  if (depth > 5) return undefined;
  if (Array.isArray(value)) return value.slice(0, 200).map(v => plain(v, depth + 1, key)).filter(v => v !== undefined);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as object).slice(0, 200)) {
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const clean = plain(v, depth + 1, k);
      if (clean !== undefined) out[k] = clean;
    }
    return out;
  }
  return undefined;
}
function configValue(key: string, value: unknown): unknown {
  if (TEXT.includes(key)) return typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, 4000) : undefined;
  if (URLS.includes(key)) return validLink(value) ? value : undefined;
  if (NUMBERS.includes(key)) { const n = Number(value); return value !== '' && value !== null && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : undefined; }
  if (key === 'moneda') return validCurrency(value) ? (value as string).trim() : undefined;
  if (key === 'envioPorPrenda') return value === true || value === 'true';
  if (key === 'nuevoDropIds') return Array.isArray(value) ? value.map(String).filter(id => /^\d{1,9}$/.test(id)).slice(0, 1000) : undefined;
  if (OBJECTS.includes(key)) return value && typeof value === 'object' ? plain(value) : undefined;
  return undefined;
}
/** The settings to save, or the name of the first one that is not valid. */
export function cleanPatch(patch: Record<string, unknown>): { config: Record<string, unknown>; bad?: string } {
  const config: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    const clean = CONFIG_KEYS.has(key) ? configValue(key, value) : undefined;
    if (clean === undefined) return { config, bad: key.slice(0, 40) };
    config[key] = clean;
  }
  return { config };
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');
const texts = (value: unknown) => (Array.isArray(value) ? value.filter(v => typeof v === 'string').slice(0, 60).map(v => v.slice(0, 120)) : []);
const image = (value: unknown) => (validLink(value) ? (value as string) : '');
function frame(value: unknown) { return value && typeof value === 'object' ? plain(value) : undefined; }

export type Levels = Record<string, number>;
/** 0 agotado · 1 última unidad de la prenda · 2 disponible. Never the count. */
export function levels(stock: Record<string, number> | undefined): Levels | undefined {
  if (!stock) return undefined;
  const total = SIZES.reduce((n, s) => n + Math.max(0, Number(stock[s]) || 0), 0);
  return Object.fromEntries(SIZES.map(s => [s, !(Number(stock[s]) > 0) ? 0 : total === 1 ? 1 : 2]));
}
const isDraft = (product: any) => product?.borrador === true;

function publicProduct(p: any, stock: Record<string, number> | undefined) {
  const out: Record<string, unknown> = {
    id: Number(p.id), codigo: text(p.codigo, 80), nombre: text(p.nombre, 180), precio: Number(p.precio) || 0, categoria: text(p.categoria, 80),
    imagen: image(p.imagen), descripcion: text(p.descripcion, 4000), colores: texts(p.colores), colecciones: texts(p.colecciones), borrador: false,
  };
  const tallas: Record<string, boolean> = {};
  for (const s of SIZES) tallas[s] = stock ? Number(stock[s]) > 0 : p.tallas?.[s] === true;
  out.tallas = tallas;
  for (const key of ['imagen2', 'imagen3', 'imagenRespaldo']) if (image(p[key])) out[key] = p[key];
  for (const [key, max] of [['colorDe', 80], ['etiquetaMasVendido', 60], ['guiaTallas', 4000], ['tipoGuiaTallas', 60]] as const) if (typeof p[key] === 'string') out[key] = p[key].slice(0, max);
  if (p.guiaTallas && typeof p.guiaTallas === 'object') out.guiaTallas = plain(p.guiaTallas);
  for (const key of ['masVendido', 'novedad']) if (typeof p[key] === 'boolean') out[key] = p[key];
  if (Number.isInteger(p.descuento) && p.descuento >= 0 && p.descuento <= 90) out.descuento = p.descuento;
  const encuadre = frame(p.encuadre);
  if (encuadre) out.encuadre = encuadre;
  return out;
}

/** Only what the store needs: no drafts, no counts, no internal fields. */
export function publicCatalog(record: any, inventory: Record<string, Record<string, number>>) {
  if (!record) return { exists: false, config: {}, products: [], version: '' };
  const visible = (Array.isArray(record.products) ? record.products : []).filter((p: any) => p && !isDraft(p) && Number(p.id) > 0);
  const products = visible.map((p: any) => publicProduct(p, inventory[String(p.codigo || '').toUpperCase()]));
  const ids = new Set(products.map((p: any) => String(p.id)));
  const config: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record.config || {})) {
    const clean = CONFIG_KEYS.has(key) ? configValue(key, value) : undefined;
    if (clean !== undefined) config[key] = clean;
  }
  if (Array.isArray(config.nuevoDropIds)) config.nuevoDropIds = (config.nuevoDropIds as string[]).filter(id => ids.has(id));
  return { exists: true, config, products, version: String(record.versionToken || record.savedAt || '').slice(0, 80) };
}
/** By code, visible garments only. */
export function publicAvailability(record: any, inventory: Record<string, Record<string, number>>) {
  const out: Record<string, Levels> = {};
  for (const p of Array.isArray(record?.products) ? record.products : []) {
    if (!p || isDraft(p)) continue;
    const code = String(p.codigo || '').toUpperCase();
    const level = levels(inventory[code]);
    if (code && level) { out[code] = level; if (p.id) out[String(p.id)] = level; }
  }
  return out;
}
