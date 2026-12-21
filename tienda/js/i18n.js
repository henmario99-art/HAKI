/*
  Idiomas de la tienda: español (predeterminado) e inglés.
  En español se mantienen en inglés las palabras que ya lo estaban
  (New Arrivals, Best sellers, Explore, Recently viewed, Size chart, Drop 01…).
  Los textos de la interfaz viven aquí; los de la tienda, en data/tienda.js (español)
  y data/tienda.en.js (inglés).
*/
import { tienda } from "../data/tienda.js";
import { tiendaEn } from "../data/tienda.en.js";

// HAKI: solo español por ahora (el inglés de VERUM queda abajo sin usarse).
const CLAVE = "haki.idioma.v1";
export const IDIOMAS = [{ id: "es", nombre: "Español" }];

function leer() {
  try {
    const v = localStorage.getItem(CLAVE);
    if (IDIOMAS.some((i) => i.id === v)) return v;
  } catch {}
  return "es";
}
let actual = leer();

export const idioma = () => actual;
export const nombreIdioma = (id = actual) => IDIOMAS.find((i) => i.id === id)?.nombre || id;

/** Guarda el idioma y recarga en la misma página. */
export function cambiarIdioma(id) {
  if (id === actual) return;
  try {
    localStorage.setItem(CLAVE, id);
  } catch {}
  location.reload();
}

const TEXTOS = {
  es: {
    // cabecera
    "cab.inicio": "{tienda}, inicio",
    "cab.menu": "Abrir menú",
    "cab.buscar": "Buscar",
    "cab.volver": "Volver",
    "cab.gustos": "Tus me gusta",
    "cab.bolsa": "Carrito",
    "cab.bolsaN": "Carrito, {n} prendas",
    // barra de la app instalada
    "app.secciones": "Secciones",
    "app.inicio": "Inicio",
    "app.buscar": "Buscar",
    "app.bolsa": "Carrito",
    "app.gustos": "Me gusta",
    "app.instalar": "Instalar app",
    "app.instalarTitulo": "Instalar la app",
    "app.instalarIntro": "Queda en la pantalla de inicio de tu celular y se abre como una app, con la barra de abajo.",
    "app.iosPaso1": "Toca {icono} Compartir, abajo en Safari (arriba en el iPad).",
    "app.iosPaso2": "Baja y elige «Agregar a inicio».",
    "app.iosPaso3": "Toca «Agregar».",
    "app.androidPaso1": "Toca el menú ⋮ del navegador, arriba a la derecha.",
    "app.androidPaso2": "Elige «Instalar app» o «Agregar a la pantalla principal».",
    "app.androidPaso3": "Confirma con «Instalar».",
    "app.otroPaso1": "Abre esta página en tu celular.",
    "app.otroPaso2": "Abre el menú ☰ y toca «Instalar app».",
    "app.iosAqui.abajo": "La barra de Safari está aquí abajo",
    "app.iosAqui.arriba": "Compartir está arriba a la derecha",
    "app.iosVisual1.abajo": "Toca Compartir en la barra de Safari, abajo. Si no lo ves, toca ••• y luego Compartir.",
    "app.iosVisual1.arriba": "Toca Compartir, arriba a la derecha.",
    "app.iosFila": "Agregar a inicio",
    "app.iosVisual2": "Baja en la lista y toca esta opción.",
    "app.iosAgregar": "Agregar",
    "app.iosVisual3": "Confírmalo arriba a la derecha. Listo: HAKI queda en tu pantalla de inicio.",
    "app.sugerirTitulo": "Ten HAKI en tu celular",
    "app.sugerirTexto": "Instálala y ábrela como una app desde tu pantalla de inicio.",
    "app.sugerirSi": "Instalar",
    "app.sugerirNo": "Ahora no",
    // comunes
    cerrar: "Cerrar",
    "fav.guardar": "Guardar en me gusta",
    "carr.anterior": "Anterior",
    "carr.siguiente": "Siguiente",
    seguir: "Seguir comprando",
    "guia.titulo": "Guía de tallas",
    idioma: "Idioma",
    // pie
    "pie.servicio": "Servicio al cliente",
    "pie.contacto": "Contáctanos",
    "pie.escribir": "Escribir por WhatsApp",
    "pie.envios": "Envíos y entregas",
    "pie.cambios": "Cambios y devoluciones",
    "pie.redes": "Redes sociales",
    "pie.leerTerminos": "Leer los términos y condiciones",
    "pie.leerPrivacidad": "Leer la política de privacidad",
    "pie.leerCookies": "Leer la política de cookies",
    "pie.reclamos": "Contacto y reclamos",
    "pie.encomiendas": "Encomiendas",
    "pie.domicilios": "Domicilios",
    "pie.leerEnvios": "Leer la política de envíos",
    "pie.leerCambios": "Leer cambios, devoluciones y garantías",
    "pie.pasosCambios": "Ver pasos y requisitos",
    "pie.legal": "Información legal",
    agotada: "Agotada",
    "info.verTodo": "Ver envíos y cambios",
    "pie.terminos": "Términos y condiciones",
    "pie.privacidad": "Política de privacidad",
    "pie.cookies": "Política de cookies",
    "pie.prefCookies": "Preferencias de cookies",
    // inicio
    "portada.pausar": "Pausar video de portada",
    "portada.reproducir": "Reproducir video de portada",
    "inicio.marcas": "Colecciones",
    "inicio.nuevos": "Novedades",
    "inicio.vendidos": "Más vendidos",
    "inicio.explorar": "Explorar",
    "inicio.vistos": "Vistos recientemente",
    "portada.nombre": "Portadas HAKI",
    "portada.comprar": "Comprar: {nombre}",
    "portada.ver": "Ver portada {n}: {nombre}",
    "ficha.guia": "Guía de tallas",
    "envio.falta": "Solo añade {monto} y obtendrás envío gratis",
    "envio.listo": "¡Tienes envío gratis a todo El Salvador!",
    "envio.desde": "Envío gratis desde {meta}",
    "envio.titulo": "Envío estimado",
    "envio.gratis": "GRATIS",
    "envio.total": "Total estimado",
    "codigo.titulo": "Código de descuento",
    "codigo.placeholder": "Escribe tu código",
    "codigo.aplicar": "Aplicar",
    "codigo.revisando": "Revisando…",
    "codigo.aplicado": "Código aplicado: envío gratis",
    "codigo.invalido": "Código no válido. Corrígelo y toca Aplicar.",
    "codigo.espera": "Probaste muchos códigos seguidos. Espera un minuto y vuelve a intentarlo.",
    "codigo.sinConexion": "No se pudo revisar el código. Puedes pedir sin él.",
    "codigo.fila": "Código {codigo}",
    "bolsa.sugeridas": "Añade un poco más",
    "bolsa.cambiosTitulo": "Información del envío",
    "bolsa.cambiosTxt": "7 días para cambios o devoluciones. Si tu talla o prenda llegan mal, los gastos del cambio corren por nuestra cuenta.",
    // colección
    "col.n1": "{n} prenda",
    "col.n": "{n} prendas",
    "col.vacia": "Pronto habrá prendas en esta colección.",
    // ficha
    "ficha.material": "Material",
    "ficha.gramaje": "Gramaje del tejido",
    "ficha.ajuste": "Ajuste",
    "ficha.diseno": "Diseño",
    "ficha.modelo": "Información del modelo",
    "ficha.descPendiente": "Pronto agregaremos la descripción de esta prenda.",
    "ficha.cambios": "Cambios",
    "ficha.sinTallas": "Agotada",
    "ficha.fotos": "Fotos de {nombre}",
    "ficha.foto": "{nombre}, foto {i} de {n}",
    "ficha.color": "Color",
    "ficha.talla": "Talla",
    "ficha.tallaX": "Talla {t}",
    "ficha.agotada": ", agotada",
    "ficha.anadir": "Añadir al carrito",
    "ficha.elige": "Elige una talla",
    "ficha.anadida": "Añadida al carrito",
    "ficha.tallaAgotada": "Talla agotada",
    "stock.revisando": "Comprobando disponibilidad…",
    "stock.sinConexion": "No pudimos verificar las tallas. Vuelve a intentarlo.",
    "stock.carritoAgotado": "Una talla del carrito se agotó. Quita esa prenda o elige otra talla.",
    "stock.carritoCambio": "El carrito cambió. Vuelve a tocar Pedir por WhatsApp.",
    "stock.carritoUltima": "De una prenda del carrito solo queda 1 unidad. Baja su cantidad a 1.",
    "stock.ultimaUnidad": "Solo queda 1 unidad y ya está en tu carrito",
    "stock.confirmado": "Disponibilidad comprobada.",
    "ficha.descripcion": "Descripción de la prenda",
    "ficha.envios": "Envíos",
    "ficha.sugeridas": "Prendas sugeridas",
    // menú
    "menu.nombre": "Menú",
    "menu.cerrar": "Cerrar menú",
    "menu.verTodo": "Ver toda la colección",
    // buscador
    "buscar.placeholder": "¿Qué estás buscando?",
    "buscar.sugerencias": "Sugerencias",
    "buscar.descubre": "Descubre categorías y colecciones",
    "buscar.marcasAntes": "Buscar prendas de ",
    "buscar.marcasY": " o ",
    "buscar.marcasDespues": "",
    "buscar.tambien": "También te puede gustar",
    "buscar.r1": "{n} resultado",
    "buscar.r": "{n} resultados",
    "buscar.nada": "No encontramos prendas para «{q}».",
    "buscar.prueba": "Prueba con el nombre o el color.",
    // me gusta
    "gustos.titulo": "Tus me gusta",
    "gustos.vacio": "Aún no tienes me gusta",
    "gustos.vacioTxt": "Toca el corazón de una prenda para guardarla aquí.",
    // bolsa
    "bolsa.titulo": "Tu carrito",
    "bolsa.vacia": "Tu carrito está vacío.",
    "bolsa.cantidad": "Cantidad",
    "bolsa.menos": "Quitar una",
    "bolsa.mas": "Añadir una",
    "bolsa.quitar": "Quitar",
    "bolsa.subtotal": "Subtotal",
    "bolsa.nota": "Coordinamos la entrega por WhatsApp.",
    "bolsa.pedir": "Pedir por WhatsApp",
    // mensaje de WhatsApp
    "wa.hola": "Hola {tienda}, quiero hacer este pedido:",
    "wa.marca": "Marca",
    "wa.codigo": "Código",
    "wa.color": "Color",
    "wa.talla": "Talla",
    "wa.cantidad": "Cantidad",
    "wa.precio": "Precio",
    "wa.subtotal": "Subtotal",
    "wa.cierre": "¿Me confirman disponibilidad y el envío?",
    // página de envíos y cambios
    "garantia.titulo": "Envíos y cambios",
  },
  en: {
    "cab.inicio": "{tienda}, home",
    "cab.menu": "Open menu",
    "cab.buscar": "Search",
    "cab.volver": "Back",
    "cab.gustos": "Your wishlist",
    "cab.bolsa": "Bag",
    "cab.bolsaN": "Bag, {n} items",
    "app.secciones": "Sections",
    "app.inicio": "Home",
    "app.buscar": "Search",
    "app.bolsa": "Bag",
    "app.gustos": "Wishlist",
    "app.instalar": "Install app",
    "app.instalarTitulo": "Install the app",
    "app.instalarIntro": "It stays on your phone's home screen and opens like an app, with the bar at the bottom.",
    "app.iosPaso1": "Tap {icono} Share, at the bottom in Safari (at the top on iPad).",
    "app.iosPaso2": "Scroll down and choose “Add to Home Screen”.",
    "app.iosPaso3": "Tap “Add”.",
    "app.androidPaso1": "Tap the browser's ⋮ menu, top right.",
    "app.androidPaso2": "Choose “Install app” or “Add to Home screen”.",
    "app.androidPaso3": "Confirm with “Install”.",
    "app.otroPaso1": "Open this page on your phone.",
    "app.otroPaso2": "Open the ☰ menu and tap “Install app”.",
    "app.iosAqui.abajo": "Safari's bar is down here",
    "app.iosAqui.arriba": "Share is at the top right",
    "app.iosVisual1.abajo": "Tap Share in Safari's bar, at the bottom. If you don't see it, tap ••• and then Share.",
    "app.iosVisual1.arriba": "Tap Share, at the top right.",
    "app.iosFila": "Add to Home Screen",
    "app.iosVisual2": "Scroll down the list and tap this option.",
    "app.iosAgregar": "Add",
    "app.iosVisual3": "Confirm at the top right. Done: HAKI is on your home screen.",
    "app.sugerirTitulo": "Get HAKI on your phone",
    "app.sugerirTexto": "Install it and open it like an app from your home screen.",
    "app.sugerirSi": "Install",
    "app.sugerirNo": "Not now",
    cerrar: "Close",
    "fav.guardar": "Save to wishlist",
    "carr.anterior": "Previous",
    "carr.siguiente": "Next",
    seguir: "Continue shopping",
    "guia.titulo": "Size guide",
    idioma: "Language",
    "pie.servicio": "Customer service",
    "pie.contacto": "Contact us",
    "pie.escribir": "Message us on WhatsApp",
    "pie.envios": "Shipping & delivery",
    "pie.cambios": "Exchanges & refunds",
    "pie.garantia": "Authenticity guarantee",
    "pie.legal": "Legal information",
    "pie.terminos": "Terms & conditions",
    "pie.privacidad": "Privacy policy",
    "pie.cookies": "Cookie policy",
    "pie.prefCookies": "Cookie preferences",
    "portada.pausar": "Pause cover video",
    "portada.reproducir": "Play cover video",
    "inicio.marcas": "Brands",
    "col.n1": "{n} item",
    "col.n": "{n} items",
    "col.vacia": "New pieces are coming to this collection soon.",
    "ficha.material": "Material",
    "ficha.gramaje": "Fabric weight",
    "ficha.ajuste": "Fit",
    "ficha.diseno": "Design",
    "ficha.modelo": "Model info",
    "ficha.descPendiente": "Official description coming soon.",
    "ficha.fotos": "Photos of {nombre}",
    "ficha.foto": "{nombre}, photo {i} of {n}",
    "ficha.color": "Colour",
    "ficha.talla": "Size",
    "ficha.tallaX": "Size {t}",
    "ficha.agotada": ", sold out",
    "ficha.anadir": "Add to bag",
    "ficha.elige": "Choose a size",
    "ficha.anadida": "Added to bag",
    "ficha.tallaAgotada": "Size sold out",
    "stock.revisando": "Checking availability…",
    "stock.sinConexion": "We could not verify the sizes. Please try again.",
    "stock.carritoAgotado": "A size in your bag sold out. Remove that item or choose another size.",
    "stock.carritoCambio": "Your bag changed. Tap Order on WhatsApp again.",
    "stock.carritoUltima": "Only 1 unit is left of an item in your bag. Lower its quantity to 1.",
    "stock.ultimaUnidad": "Only 1 left and it's already in your bag",
    "stock.confirmado": "Availability checked.",
    "ficha.descripcion": "Product description",
    "ficha.envios": "Shipping",
    "ficha.sugeridas": "You may also like",
    "menu.nombre": "Menu",
    "menu.cerrar": "Close menu",
    "menu.verTodo": "View the whole collection",
    "buscar.placeholder": "What are you looking for?",
    "buscar.sugerencias": "Suggestions",
    "buscar.descubre": "Discover categories and collections",
    "buscar.marcasAntes": "Search for ",
    "buscar.marcasY": " or ",
    "buscar.marcasDespues": " pieces",
    "buscar.tambien": "You may also like",
    "buscar.r1": "{n} result",
    "buscar.r": "{n} results",
    "buscar.nada": "We couldn't find anything for “{q}”.",
    "buscar.prueba": "Try the name, the brand or the code.",
    "gustos.titulo": "Your wishlist",
    "gustos.vacio": "Your wishlist is empty",
    "gustos.vacioTxt": "Tap the heart on any piece to save it here.",
    "bolsa.titulo": "Your bag",
    "bolsa.vacia": "Your bag is empty.",
    "bolsa.cantidad": "Quantity",
    "bolsa.menos": "Remove one",
    "bolsa.mas": "Add one",
    "bolsa.quitar": "Remove",
    "bolsa.subtotal": "Subtotal",
    "bolsa.nota": "We arrange delivery over WhatsApp.",
    "bolsa.pedir": "Order on WhatsApp",
    "wa.hola": "Hi {tienda}, I'd like to place this order:",
    "wa.marca": "Brand",
    "wa.codigo": "Code",
    "wa.color": "Colour",
    "wa.talla": "Size",
    "wa.cantidad": "Quantity",
    "wa.precio": "Price",
    "wa.subtotal": "Subtotal",
    "wa.cierre": "Could you confirm availability and shipping?",
    "garantia.titulo": "Authenticity guarantee",
  },
};

/** Texto de la interfaz en el idioma actual; {clave} se reemplaza con vars. */
export function t(clave, vars = {}) {
  const s = TEXTOS[actual][clave] ?? TEXTOS.es[clave] ?? clave;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

/** Plural sencillo: t(n === 1 ? uno : varios). */
export const tn = (n, uno, varios) => t(n === 1 ? uno : varios, { n });

// ---------- textos de la tienda en inglés ----------
function mezclar(destino, origen) {
  for (const [k, v] of Object.entries(origen)) {
    if (v && typeof v === "object" && !Array.isArray(v) && destino[k] && typeof destino[k] === "object" && !Array.isArray(destino[k]))
      mezclar(destino[k], v);
    else destino[k] = v;
  }
}

/** Antes de pintar: si el idioma es inglés, pasa los textos de la tienda a inglés. */
export function aplicarIdioma() {
  document.documentElement.lang = actual;
  if (actual !== "en") return;
  const { descripciones, categorias, ...resto } = tiendaEn;
  mezclar(tienda, resto);
  if (categorias) tienda.categorias.forEach((c) => (c.nombre = categorias[c.slug] ?? c.nombre));
}

/** Descripciones de prenda en inglés (si existen) para el catálogo cargado. */
export function descripcionesEn(prendas) {
  if (actual !== "en") return;
  for (const p of prendas) {
    const d = tiendaEn.descripciones?.[p.id];
    if (d) p.descripcion = d;
  }
}

