/*
  Capas a pantalla completa: menú, buscador, bolsa y hoja de guía de tallas.
  Cada capa abre una entrada de historial, así «atrás» (botón o gesto) la cierra.
  La página de fondo se bloquea sin saltar de posición.
*/
import { tienda } from "../../data/tienda.js";
import { comprobarDisponibilidad } from "../availability.js";
import {
  porCategoria, seccion, buscarTarjetas, variante, precio, precioHtml, urlPrenda, tarjetasDe, todas,
} from "../catalog.js";
import {
  lineas, cantidadTotal, cambiarCantidad, quitar, urlWhatsApp, alCambiar,
  favoritosLista, alternarFavorito, totales, descuento, revisarCodigo, calentarCodigo,
} from "../store.js";
import { irDesdeCapa } from "../router.js";
import { esc, imagen, desplegable, parrafos, tarjetaRejilla, alternarDesplegable, enlacePagina, servicio } from "./components.js";
import { icon } from "./icons.js";
import { puedeInstalar, sistema, pedirInstalar, compartirArriba } from "./instalar.js";
import { t, tn, IDIOMAS, idioma, nombreIdioma, cambiarIdioma } from "../i18n.js";

const EASE = "cubic-bezier(.32,.72,0,1)";
const reducido = matchMedia("(prefers-reduced-motion: reduce)");
const capas = {};
let abierta = null; // { tipo, el }
let yBloqueo = 0;

// ---------- bloqueo del fondo ----------
function bloquear() {
  yBloqueo = window.scrollY;
  const b = document.body.style;
  b.position = "fixed";
  b.top = `${-yBloqueo}px`;
  b.left = "0";
  b.right = "0";
  document.documentElement.classList.add("con-capa");
}
function desbloquear() {
  const b = document.body.style;
  b.position = b.top = b.left = b.right = "";
  document.documentElement.classList.remove("con-capa");
  window.scrollTo(0, yBloqueo);
}

// ---------- animaciones ----------
const MOV = {
  bolsa: [{ transform: "translate3d(100%,0,0)" }, { transform: "translate3d(0,0,0)" }],
  hoja: [{ transform: "translate3d(0,100%,0)" }, { transform: "translate3d(0,0,0)" }],
};

/** App instalada: buscar, carrito y me gusta son pestañas de la barra de abajo. */
const PESTANAS = ["buscar", "bolsa", "gustos"];
const esPestana = (tipo) => document.documentElement.classList.contains("modo-app") && PESTANAS.includes(tipo);

/** Avisa qué capa queda abierta (la barra de la app sigue a la pestaña). Una vez por cambio. */
let aviso = false;
function avisarCapa() {
  if (aviso) return;
  aviso = true;
  queueMicrotask(() => {
    aviso = false;
    document.dispatchEvent(new CustomEvent("haki:capa", { detail: abierta?.tipo || null }));
  });
}

function animar(el, tipo, entrar) {
  // Como las pestañas de iOS: se cambia de una a otra al instante.
  if (esPestana(tipo)) return Promise.resolve();
  if (tipo === "menu") return animarMenu(el, entrar);
  if (tipo === "buscar" || tipo === "gustos") return animarSubida(el, entrar);
  const panel = el.querySelector(".capa__panel");
  const fondo = el.querySelector(".capa__fondo");
  if (reducido.matches) return Promise.resolve();
  const op = { duration: entrar ? 300 : 220, easing: entrar ? EASE : "cubic-bezier(.4,0,1,1)", fill: "both" };
  const k = entrar ? MOV[tipo] : [...MOV[tipo]].reverse();
  const f = fondo?.animate(entrar ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], op);
  const a = panel.animate(k, op);
  const respaldo = new Promise((r) => setTimeout(r, op.duration + 200));
  return Promise.race([a.finished.catch(() => {}), respaldo]).then(() => {
    a.cancel();
    f?.cancel();
  });
}

/*
  Menú (efecto de la grabación de Dior):
  abrir  → las dos líneas de la hamburguesa se juntan, el panel barre desde la izquierda,
           la línea gira hasta formar la «×», aparece «Cerrar» y luego las opciones.
  cerrar → la «×» vuelve a ser una línea, el contenido se apaga, el panel se recoge
           hacia la izquierda y la hamburguesa separa otra vez sus dos líneas.
*/
const cab = () => document.getElementById("cab");
// HAKI: el panel entra con transform (fluido en iPhone); antes era un clip-path lento.
const BARRIDO = [
  { transform: "translate3d(-100%,0,0)" },
  { transform: "translate3d(0,0,0)" },
];

function animarMenu(el, entrar) {
  const panel = el.querySelector(".capa__panel");
  const [l1, l2] = el.querySelectorAll(".menu__x i");
  panel.getAnimations({ subtree: true }).forEach((x) => x.cancel()); // cambio a mitad de camino

  if (reducido.matches) {
    cab().classList.toggle("is-menu", entrar);
    return Promise.resolve();
  }
  const anims = [];
  const a = (nodo, k, o) => nodo && anims.push(nodo.animate(k, { easing: EASE, fill: "both", ...o }));

  if (entrar) {
    cab().classList.add("is-menu"); // líneas de la hamburguesa se juntan (CSS)
    // Todo a la vez y corto: el panel entra, la línea forma la «×».
    a(panel, BARRIDO, { duration: 300 });
    a(l1, [{ transform: "rotate(0deg)" }, { transform: "rotate(45deg)" }], { duration: 260 });
    a(l2, [{ transform: "rotate(0deg)" }, { transform: "rotate(-45deg)" }], { duration: 260 });
  } else {
    a(l1, [{ transform: "rotate(45deg)" }, { transform: "rotate(0deg)" }], { duration: 180 });
    a(l2, [{ transform: "rotate(-45deg)" }, { transform: "rotate(0deg)" }], { duration: 180 });
    a(panel, [...BARRIDO].reverse(), { duration: 220, easing: "cubic-bezier(.4,0,1,1)" });
  }

  const ultima = anims.reduce((m, x) => Math.max(m, x.effect.getComputedTiming().endTime), 0);
  const respaldo = new Promise((r) => setTimeout(r, ultima + 200));
  return Promise.race([Promise.all(anims.map((x) => x.finished)).catch(() => {}), respaldo]).then(() => {
    // La hamburguesa separa sus líneas (CSS), salvo que el menú se haya vuelto a abrir.
    if (!entrar && abierta?.tipo !== "menu") cab().classList.remove("is-menu");
    anims.forEach((x) => x.cancel());
  });
}

/*
  Buscador y «Tus me gusta» (grabación de Dior):
  abrir  → la página se oscurece y el panel sube desde abajo ya con su contenido.
  cerrar → el contenido se apaga (queda la barra con la «×») y luego el panel baja.
*/
function animarSubida(el, entrar) {
  const panel = el.querySelector(".capa__panel");
  const fondo = el.querySelector(".capa__fondo");
  el.getAnimations({ subtree: true }).forEach((x) => x.cancel());
  if (reducido.matches) return Promise.resolve();
  const anims = [];
  const a = (nodo, k, o) => nodo && anims.push(nodo.animate(k, { fill: "both", ...o }));
  const abajo = [{ transform: "translate3d(0,100%,0)" }, { transform: "translate3d(0,0,0)" }];
  if (entrar) {
    a(fondo, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease" });
    a(panel, abajo, { duration: 320, easing: EASE });
  } else {
    a(panel, [...abajo].reverse(), { duration: 240, easing: "cubic-bezier(.4,0,1,1)" });
    a(fondo, [{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease" });
  }
  const fin = anims.reduce((m, x) => Math.max(m, x.effect.getComputedTiming().endTime), 0);
  const respaldo = new Promise((r) => setTimeout(r, fin + 200));
  return Promise.race([Promise.all(anims.map((x) => x.finished)).catch(() => {}), respaldo]).then(() =>
    anims.forEach((x) => x.cancel())
  );
}

// ---------- abrir / cerrar ----------
export function abrir(tipo, datos) {
  if (abierta?.tipo === tipo) return;
  // Cambio entre capas (íconos de la barra superior): misma entrada de historial y sin animación.
  const cambio = !!abierta;
  if (abierta) cerrarVisual(true);
  const el = capas[tipo];
  pintar(tipo, datos);
  bloquear();
  el.hidden = false;
  el.setAttribute("aria-hidden", "false");
  abierta = { tipo, el };
  avisarCapa();
  const estado = { ...(history.state || {}), capa: tipo };
  if (cambio && history.state?.capa) history.replaceState(estado, "", location.href);
  else history.pushState(estado, "", location.href);
  if (tipo === "buscar") {
    const input = el.querySelector("input");
    input.value = "";
    pintarResultados("");
    input.focus({ preventScroll: true }); // dentro del toque: iOS abre el teclado
  } else {
    el.querySelector(".capa__panel").focus({ preventScroll: true });
  }
  if (!cambio) animar(el, tipo, true);
}

/** Cierre pedido por la interfaz (X): vuelve atrás en el historial. */
export function cerrar() {
  if (!abierta) return;
  if (history.state?.capa) history.back();
  else cerrarVisual();
}

function cerrarVisual(inmediato = false) {
  if (!abierta) return;
  const { tipo, el } = abierta;
  abierta = null;
  avisarCapa();
  // El campo invisible de la barra de la app guarda el teclado para el buscador.
  if (!document.activeElement?.classList?.contains("dock-app__teclado")) document.activeElement?.blur?.();
  desbloquear();
  const fin = () => {
    if (abierta?.el === el) return; // se volvió a abrir durante el cierre
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    if (tipo === "menu") cab().classList.remove("is-menu");
  };
  if (inmediato) fin();
  else animar(el, tipo, false).then(fin);
}

/** Navegar desde una capa a otra pantalla sin dejar la capa en el historial. */
function navegarDesdeCapa(url) {
  cerrarVisual();
  irDesdeCapa(url);
}

// ---------- contenido ----------
function cabecera(titulo, extra = "") {
  return `<div class="capa__cab"><h2 class="capa__titulo">${titulo}</h2>${extra}
    <button class="capa__cerrar" data-accion="cerrar-capa" aria-label="${t("cerrar")}">${icon.cerrar}</button></div>`;
}

/*
  Barra superior del buscador y de «Tus me gusta» (estilo Dior): «×» a la izquierda,
  íconos a la derecha; el de la capa abierta lleva una línea debajo.
*/
const ICONOS_BARRA = {
  buscar: [icon.buscar, "cab.buscar"],
  gustos: [icon.corazon, "cab.gustos"],
  bolsa: [icon.bolsa, "cab.bolsa"],
};
function barra(activa, tipos) {
  const n = cantidadTotal();
  return `<div class="barra">
    <button class="barra__cerrar" data-accion="cerrar-capa" aria-label="${t("cerrar")}">${icon.cerrar}</button>
    <div class="barra__iconos">${tipos
      .map((tp) => {
        const on = tp === activa;
        const cuenta = tp === "bolsa" && n ? `<span class="barra__cuenta">${n}</span>` : "";
        return `<button class="barra__btn barra__btn--${tp} ${on ? "is-on" : ""}" data-accion="abrir-capa" data-capa="${tp}"
          aria-label="${t(ICONOS_BARRA[tp][1])}" ${on ? 'aria-current="true"' : ""}>${ICONOS_BARRA[tp][0]}${cuenta}</button>`;
      })
      .join("")}</div>
  </div>`;
}

// «Buscar prendas de Batman, Superman o Berserk».
const marcasBuscables = () => {
  const bs = tienda.lineasBusqueda.map((m) => `<button data-accion="sugerencia" data-q="${esc(m)}">${esc(m)}</button>`);
  const lista = bs.length > 1 ? `${bs.slice(0, -1).join(", ")}${t("buscar.marcasY")}${bs.at(-1)}` : bs.join("");
  return `<p class="buscar__marcas">${t("buscar.marcasAntes")}${lista}${t("buscar.marcasDespues")}</p>`;
};

function pintar(tipo, datos) {
  const el = capas[tipo];
  if (tipo === "buscar") el.querySelector(".barra").outerHTML = barra("buscar", ["gustos", "bolsa"]);
  if (tipo === "gustos") pintarGustos();
  if (tipo === "menu") el.querySelector(".capa__cuerpo").innerHTML = contenidoMenu();
  if (tipo === "bolsa") {
    pintarBolsa();
    calentarCodigo();
  }
  if (tipo === "hoja") el.querySelector(".capa__cuerpo").innerHTML = datos?.html || "";
}

function contenidoMenu() {
  const x = tienda.textos;
  const s = servicio("data-cerrar-capa");
  const cats = tienda.categorias
    .map((c) => {
      const lista = porCategoria(c.slug)
        .map((p) => `<li><a href="${urlPrenda(p, variante(p))}" data-cerrar-capa>${esc(p.nombre)}</a></li>`)
        .join("");
      return desplegable(
        c.nombre,
        `<ul class="menu__lista">${lista}<li><a class="menu__todo" href="#/coleccion/${c.slug}" data-cerrar-capa>${t("menu.verTodo")}</a></li></ul>`,
        { estilo: "menu" }
      );
    })
    .join("");
  return `
    <div class="capa__cab capa__cab--menu">
      <button class="menu__cerrar" data-accion="cerrar-capa" aria-label="${t("menu.cerrar")}">
        <span class="menu__x" aria-hidden="true"><i></i><i></i></span><span class="menu__cerrar-txt">${t("cerrar")}</span>
      </button>
    </div>
    <nav class="menu" aria-label="${t("menu.nombre")}">
      ${cats}
      ${desplegable(t("pie.contacto"), s.contacto, { estilo: "menu" })}
      ${desplegable(t("pie.envios"), s.envios, { estilo: "menu" })}
      ${desplegable(t("pie.cambios"), s.cambios, { estilo: "menu" })}
      ${desplegable(t("pie.redes"), s.redes, { estilo: "menu" })}
      ${!puedeInstalar() ? "" : `<button class="menu__instalar" type="button" data-accion="instalar">${t("app.instalar")}${icon.instalar}</button>`}
      <p class="menu__grupo">${t("pie.legal")}</p>
      ${desplegable(t("pie.terminos"), enlacePagina(tienda.legal.terminos, t("pie.leerTerminos")), { estilo: "menu" })}
      ${desplegable(t("pie.privacidad"), enlacePagina(tienda.legal.privacidad, t("pie.leerPrivacidad")), { estilo: "menu" })}
      ${desplegable(t("pie.cookies"), parrafos(x.cookies) + enlacePagina(tienda.legal.cookies, t("pie.leerCookies")), { estilo: "menu" })}
      ${desplegable(t("pie.prefCookies"), parrafos(x.preferenciasCookies), { estilo: "menu" })}
    </nav>`;
}

function contenidoBuscar() {
  return `
    ${barra("buscar", ["gustos", "bolsa"])}
    <form class="buscar__form" role="search" action="#" novalidate>
      <label class="buscar__caja">
        ${icon.buscar}
        <input type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off"
          autocapitalize="off" spellcheck="false" placeholder="${t("buscar.placeholder")}" aria-label="${t("buscar.placeholder")}">
      </label>
      <button class="buscar__ir" type="submit" aria-label="${t("cab.buscar")}">${icon.flecha}</button>
    </form>
    <div class="buscar__resultados" aria-live="polite"></div>`;
}

function pintarResultados(q) {
  const caja = capas.buscar.querySelector(".buscar__resultados");
  const consulta = q.trim();
  const sugerencias = `<section class="buscar__bloque">
      <h3 class="buscar__sub">${t("buscar.sugerencias")}</h3>
      <ul class="buscar__sugerencias">${tienda.sugerenciasBusqueda
        .map((t) => `<li><button data-accion="sugerencia" data-q="${esc(t)}">${esc(t)}</button></li>`)
        .join("")}</ul>
    </section>`;
  const categorias = `<section class="buscar__bloque">
      <h3 class="buscar__sub">${t("buscar.descubre")}</h3>
      <div class="buscar__cats">${tienda.categorias
        .map((c) => {
          const n = tarjetasDe(porCategoria(c.slug)).length;
          return `<a class="buscar__cat" href="#/coleccion/${c.slug}" data-cerrar-capa>
            <span>${esc(c.nombre)}</span><small>${tn(n, "col.n1", "col.n")}</small></a>`;
        })
        .join("")}</div>
      ${marcasBuscables()}
    </section>`;

  if (!consulta) {
    caja.innerHTML = `${sugerencias}${categorias}
      <h3 class="buscar__titulo">${t("buscar.tambien")}</h3>
      <div class="rejilla">${seccion("sugeridosBusqueda").map((p) => tarjetaRejilla(p, variante(p))).join("")}</div>`;
    return;
  }
  const r = buscarTarjetas(consulta);
  caja.innerHTML = r.length
    ? `<p class="buscar__cuenta">${tn(r.length, "buscar.r1", "buscar.r")}</p>
       <div class="rejilla">${r.map(({ p, v }) => tarjetaRejilla(p, v)).join("")}</div>`
    : `<div class="buscar__vacio"><p>${t("buscar.nada", { q: esc(consulta) })}</p><p>${t("buscar.prueba")}</p></div>${sugerencias}`;
}

// ---------- «Tus me gusta» ----------
function pintarGustos() {
  const cuerpo = capas.gustos.querySelector(".capa__cuerpo");
  const ps = favoritosLista();
  cuerpo.innerHTML = `${barra("gustos", ["buscar", "gustos", "bolsa"])}
    ${ps.length
      ? `<h2 class="gustos__titulo">${t("gustos.titulo")} <span>(${ps.length})</span></h2>
         <div class="rejilla">${ps.map(({ p, v }) => tarjetaRejilla(p, v, { fav: true })).join("")}</div>`
      : `<div class="gustos__vacio">
           <p class="gustos__vacio-titulo">${t("gustos.vacio")}</p>
           <p class="gustos__vacio-txt">${t("gustos.vacioTxt")}</p>
           <button class="gustos__seguir" data-accion="cerrar-capa">${t("seguir")}</button>
         </div>
         <div class="gustos__pie">${marcasBuscables()}</div>`}`;
}

/** Corazón tocado dentro de una capa: sincroniza la página y saca la prenda de «Tus me gusta». */
function tocarFavorito(b) {
  const id = b.dataset.id;
  const on = alternarFavorito(id);
  document.querySelectorAll(`.fav[data-id="${CSS.escape(id)}"]`).forEach((f) => {
    f.classList.toggle("is-on", on);
    f.setAttribute("aria-pressed", on);
  });
  if (abierta?.tipo !== "gustos" || on) return;
  const tarjeta = b.closest(".card-r");
  if (!tarjeta || reducido.matches) return pintarGustos();
  tarjeta
    .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: "ease", fill: "forwards" })
    .finished.then(pintarGustos, pintarGustos);
}

let comprobandoPedido = false;
const seleccionBolsa = () => lineas().map((l) => ({
  codigo: l.v.codigo || l.p.codigo, talla: l.talla, cantidad: l.cantidad,
}));
async function pedirConDisponibilidad(boton) {
  if (comprobandoPedido) return;
  const seleccion = seleccionBolsa();
  if (!seleccion.length) return;
  const firma = JSON.stringify(seleccion);
  comprobandoPedido = true;
  boton.disabled = true;
  const avisar = (clave) => {
    const estado = capas.bolsa.querySelector("[data-disponibilidad]");
    if (estado) estado.textContent = t(clave);
  };
  avisar("stock.revisando");
  // Reservar la pestaña durante el gesto evita el bloqueo tras el await.
  // Sigue en blanco y sin opener hasta confirmar las tallas.
  let ventana = null;
  try {
    ventana = window.open("about:blank", "_blank");
    if (ventana) ventana.opener = null;
  } catch { /* con ventanas bloqueadas, usar la pestaña actual */ }
  try {
    const estado = await comprobarDisponibilidad(seleccion);
    const cambio = firma !== JSON.stringify(seleccionBolsa());
    if (estado !== "disponible" || cambio) {
      if (ventana && !ventana.closed) ventana.close();
      const aviso = { agotada: "stock.carritoAgotado", insuficiente: "stock.carritoUltima" }[estado];
      avisar(cambio ? "stock.carritoCambio" : aviso || "stock.sinConexion");
      return;
    }
    const url = urlWhatsApp();
    if (ventana) {
      if (!ventana.closed) ventana.location.replace(url);
    } else window.location.assign(url);
    avisar("stock.confirmado");
  } finally {
    comprobandoPedido = false;
    if (boton.isConnected) boton.disabled = false;
  }
}

function pintarBolsa() {
  const el = capas.bolsa;
  const ls = lineas();
  const n = cantidadTotal();
  const cuerpo = el.querySelector(".capa__cuerpo");
  if (!ls.length) {
    cuerpo.innerHTML = `${cabecera(t("bolsa.titulo"))}
      <div class="bolsa__vacia"><p>${t("bolsa.vacia")}</p>
      <button class="enlace" data-accion="cerrar-capa">${t("seguir")}</button></div>`;
    return;
  }
  const tt = totales();
  // Al volver a pintar (código revisado, cantidad…) no se pierde dónde estabas:
  // la lista se queda en su lugar y el campo del código conserva lo que escribías.
  const antes = {
    lista: cuerpo.querySelector(".bolsa__lista")?.scrollTop || 0,
    sug: cuerpo.querySelector(".bsug__fila")?.scrollLeft || 0,
    campo: cuerpo.querySelector("#codigo-descuento"),
  };
  const enFoco = antes.campo && document.activeElement === antes.campo;
  const sel = enFoco ? [antes.campo.selectionStart, antes.campo.selectionEnd] : null;
  cuerpo.innerHTML = `
    ${cabecera(`${t("bolsa.titulo")} (${n})`)}
    ${barraEnvio(tt)}
    <ul class="bolsa__lista">
      ${avisoCambios()}
      ${ls
        .map(
          (l) => `
        <li class="linea" data-clave="${esc(l.clave)}">
          <a class="linea__foto" href="${urlPrenda(l.p, l.v)}" data-cerrar-capa aria-label="${esc(l.p.nombre)}">${imagen(l.v.fotos[0], { alt: "", sizes: "120px" })}</a>
          <div class="linea__info">
            <p class="linea__nombre">${esc(l.p.nombre)}</p>
            <p class="linea__detalle">${l.v.color ? `${esc(l.v.color)} · ` : ""}${t("ficha.tallaX", { t: esc(l.talla) })} · ${precioHtml(l.v)}</p>
            <div class="linea__acciones">
              <div class="paso" role="group" aria-label="${t("bolsa.cantidad")}">
                <button data-accion="menos" aria-label="${t("bolsa.menos")}" ${l.cantidad <= 1 ? "disabled" : ""}>–</button>
                <span aria-live="polite">${l.cantidad}</span>
                <button data-accion="mas" aria-label="${t("bolsa.mas")}" ${l.cantidad >= 10 ? "disabled" : ""}>+</button>
              </div>
              <button class="linea__quitar" data-accion="quitar">${t("bolsa.quitar")}</button>
            </div>
          </div>
        </li>`
        )
        .join("")}
      ${sugeridasBolsa(ls)}
      ${campoCodigo()}
    </ul>
    <div class="bolsa__pie">
      <div class="bolsa__total bolsa__total--chico"><span>${t("bolsa.subtotal")}</span><span>${precio(tt.subtotal)}</span></div>
      <div class="bolsa__total bolsa__total--chico"><span>${t("envio.titulo")}</span><span class="${tt.gratis ? "is-gratis" : ""}">${tt.gratis ? t("envio.gratis") : precio(tt.envio)}</span></div>
      ${descuento.valido ? `<div class="bolsa__total bolsa__total--chico"><span>${esc(t("codigo.fila", { codigo: descuento.codigo }))}</span><span class="is-gratis">${t("envio.gratis")}</span></div>` : ""}
      <div class="bolsa__total"><span>${t("envio.total")}</span><strong>${precio(tt.total)}</strong></div>
      <p class="bolsa__estado" data-disponibilidad role="status" aria-live="polite"></p>
      <button class="bolsa__pedir" type="button" data-accion="pedir">${icon.whatsapp}<span>${t("bolsa.pedir")}</span></button>
    </div>`;
  const lista = cuerpo.querySelector(".bolsa__lista");
  if (lista) lista.scrollTop = antes.lista;
  const fila = cuerpo.querySelector(".bsug__fila");
  if (fila) fila.scrollLeft = antes.sug;
  const campo = cuerpo.querySelector("#codigo-descuento");
  if (campo && antes.campo) {
    campo.value = antes.campo.value; // lo que está escrito ahora, aunque aún no se haya revisado
    if (enFoco) {
      campo.focus({ preventScroll: true });
      campo.setSelectionRange(sel[0], sel[1]);
    }
  }
}

// Barra de envío gratis (como la web actual): cuánto falta para llegar a la meta.
function barraEnvio(tt) {
  const txt = tt.gratis ? t("envio.listo") : t("envio.falta", { monto: precio(tt.falta) });
  return `<div class="envio ${tt.gratis ? "is-listo" : ""}" role="status">
      <p class="envio__txt">${esc(txt)}</p>
      <div class="envio__barra" aria-hidden="true"><span style="width:${tt.gratis ? 100 : tt.progreso.toFixed(1)}%"></span></div>
      <p class="envio__meta">${esc(t("envio.desde", { meta: precio(tt.meta) }))}</p>
    </div>`;
}

// «Completa tu pedido»: prendas disponibles que no están en el carrito (más vendidas y novedades primero).
function sugeridasBolsa(ls) {
  const enCarrito = new Set(ls.map((l) => l.p.id));
  const vistos = new Set();
  const lista = [...seccion("masVendidos"), ...seccion("nuevos"), ...todas()]
    .filter((p) => !enCarrito.has(p.id) && !vistos.has(p.id) && vistos.add(p.id))
    .slice(0, 8);
  if (!lista.length) return "";
  return `<li class="bsug">
      <p class="bsug__titulo">${t("bolsa.sugeridas")}</p>
      <div class="bsug__fila">${lista
        .map((p) => {
          const v = variante(p);
          return `<a class="bsug__item" href="${urlPrenda(p, v)}" data-cerrar-capa>
            <span class="bsug__foto">${imagen(v.fotos[0], { alt: "", sizes: "130px" })}</span>
            <span class="bsug__nombre">${esc(p.nombre)}</span>
            <span class="bsug__precio">${precioHtml(v)}</span>
          </a>`;
        })
        .join("")}</div>
    </li>`;
}

// «!» Información del envío: el texto solo aparece al pasar sobre el icono (o al tocarlo en el celular).
const avisoCambios = () => `<li class="baviso">
    <button class="baviso__btn" type="button" data-accion="aviso" aria-expanded="false" aria-controls="baviso-txt">
      <span class="baviso__icono" aria-hidden="true">!</span><span class="baviso__titulo">${t("bolsa.cambiosTitulo")}</span>
    </button>
    <p class="baviso__globo" id="baviso-txt" role="tooltip">${t("bolsa.cambiosTxt")}</p>
  </li>`;

// Código de descuento: la web lo revisa y, si vale, el envío es gratis.
const campoCodigo = () => `<li class="bcodigo">
    <label class="bcodigo__titulo" for="codigo-descuento">${t("codigo.titulo")}</label>
    <form class="bcodigo__fila" data-codigo>
      <input id="codigo-descuento" name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false"
        maxlength="30" placeholder="${t("codigo.placeholder")}" value="${esc(descuento.escrito)}">
      <button type="submit">${t("codigo.aplicar")}</button>
    </form>
    ${descuento.estado ? `<p class="bcodigo__estado ${descuento.ok ? "is-ok" : ""}" role="status">${esc(descuento.estado)}</p>` : ""}
  </li>`;

// ---------- instalar la app (cuando el navegador no ofrece su aviso) ----------
/*
  iPhone/iPad (Mario, 18/12): guía visual. Cada paso muestra el botón tal como
  se ve en Safari, y una flecha que se mueve señala dónde está Compartir
  (abajo en Safari del iPhone; arriba en el iPad y en Chrome).
*/
function guiaIos() {
  const arriba = compartirArriba();
  const flecha = `<div class="instalar__flecha instalar__flecha--${arriba ? "arriba" : "abajo"}" aria-hidden="true">
      ${icon.flechaGuia}<span>${t(arriba ? "app.iosAqui.arriba" : "app.iosAqui.abajo")}</span></div>`;
  const pasos = [
    `<span class="instalar__boton">${icon.compartir}</span><span>${t(arriba ? "app.iosVisual1.arriba" : "app.iosVisual1.abajo")}</span>`,
    `<span class="instalar__fila"><span>${t("app.iosFila")}</span>${icon.masCuadro}</span><span>${t("app.iosVisual2")}</span>`,
    `<span class="instalar__agregar">${t("app.iosAgregar")}</span><span>${t("app.iosVisual3")}</span>`,
  ];
  return `${arriba ? flecha : ""}
    <ol class="instalar__pasos instalar__pasos--visual">${pasos.map((p) => `<li>${p}</li>`).join("")}</ol>
    ${arriba ? "" : flecha}`;
}

export function abrirInstalar() {
  const so = sistema();
  const pasos = {
    android: [t("app.androidPaso1"), t("app.androidPaso2"), t("app.androidPaso3")],
    otro: [t("app.otroPaso1"), t("app.otroPaso2")],
  }[so];
  abrir("hoja", {
    html: `${cabecera(t("app.instalarTitulo"))}
      <div class="instalar">
        <p class="instalar__intro">${t("app.instalarIntro")}</p>
        ${so === "ios" ? guiaIos() : `<ol class="instalar__pasos">${pasos.map((p) => `<li>${p}</li>`).join("")}</ol>`}
      </div>`,
  });
}

// ---------- idioma ----------
export function abrirIdiomas() {
  abrir("hoja", {
    html: `${cabecera(t("idioma"))}
      <div class="idiomas" role="radiogroup" aria-label="${t("idioma")}">${IDIOMAS.map((i) => {
        const on = i.id === idioma();
        return `<button class="idiomas__op ${on ? "is-on" : ""}" role="radio" aria-checked="${on}"
          data-accion="elegir-idioma" data-id="${i.id}" lang="${i.id}"><span>${esc(i.nombre)}</span>${on ? icon.check : ""}</button>`;
      }).join("")}</div>`,
  });
}

// ---------- montaje ----------
export function iniciarCapas() {
  const raiz = document.getElementById("capas");
  const crear = (tipo, interior, clase = "") => {
    const el = document.createElement("div");
    el.className = `capa capa--${tipo} ${clase}`;
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    const conFondo = ["hoja", "buscar", "gustos", "bolsa"].includes(tipo);
    el.innerHTML = `${conFondo ? `<div class="capa__fondo" data-accion="cerrar-capa"></div>` : ""}
      <div class="capa__panel" tabindex="-1"><div class="capa__cuerpo">${interior}</div></div>`;
    raiz.appendChild(el);
    capas[tipo] = el;
  };
  crear("menu", "");
  crear("buscar", contenidoBuscar());
  crear("bolsa", "");
  crear("gustos", "");
  crear("hoja", "");

  const input = capas.buscar.querySelector("input");
  let raf = 0;
  input.addEventListener("input", () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => pintarResultados(input.value));
  });
  capas.buscar.querySelector("form").addEventListener("submit", (e) => {
    e.preventDefault();
    input.blur();
  });

  raiz.addEventListener("click", (e) => {
    const enlace = e.target.closest("a[data-cerrar-capa]");
    if (enlace) {
      e.preventDefault();
      navegarDesdeCapa(enlace.getAttribute("href"));
      return;
    }
    const b = e.target.closest("[data-accion]");
    if (!b) return;
    const accion = b.dataset.accion;
    if (accion === "pedir") { pedirConDisponibilidad(b); return; }
    if (accion === "cerrar-capa") cerrar();
    if (accion === "acc") alternarDesplegable(b);
    if (accion === "abrir-capa") abrir(b.dataset.capa);
    if (accion === "idioma") abrirIdiomas();
    // El aviso del navegador si lo hay (Android, Chrome); si no, los pasos.
    if (accion === "instalar") pedirInstalar().then((hecho) => (hecho ? cerrar() : abrirInstalar()));
    if (accion === "elegir-idioma") {
      if (b.dataset.id === idioma()) return cerrar();
      return cambiarIdioma(b.dataset.id);
    }
    if (accion === "fav") tocarFavorito(b);
    if (accion === "aviso") {
      // En el celular no hay «pasar encima»: tocar el «!» muestra u oculta el texto.
      const abierto = b.closest(".baviso").classList.toggle("is-abierto");
      b.setAttribute("aria-expanded", abierto);
    }
    if (accion === "sugerencia") {
      if (abierta?.tipo !== "buscar") abrir("buscar");
      input.value = b.dataset.q;
      pintarResultados(input.value);
      input.blur();
    }
    const linea = b.closest(".linea")?.dataset.clave;
    if (accion === "menos") cambiarCantidad(linea, -1);
    if (accion === "mas") cambiarCantidad(linea, 1);
    if (accion === "quitar") {
      const li = b.closest(".linea");
      li.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translate3d(24px,0,0)" }], {
        duration: 200,
        easing: "ease-in",
        fill: "forwards",
      }).finished.then(() => quitar(linea));
    }
  });

  // Atrás del navegador o gesto: cierra la capa abierta.
  document.addEventListener("verum:popstate", (e) => {
    if (abierta && !e.detail?.capa) cerrarVisual();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && abierta) cerrar();
  });

  alCambiar(() => {
    if (abierta?.tipo === "bolsa") pintarBolsa();
  });

  // Código de descuento: «Aplicar» o Enter.
  capas.bolsa.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-codigo]");
    if (!form) return;
    e.preventDefault();
    const campo = form.querySelector("input");
    campo.blur();
    revisarCodigo(campo.value);
  });
  // Si el código no sirvió, al tocar el campo queda todo seleccionado para escribir encima.
  capas.bolsa.addEventListener("focusin", (e) => {
    if (e.target.id === "codigo-descuento" && !descuento.ok && descuento.estado && e.target.value)
      setTimeout(() => e.target.setSelectionRange(0, e.target.value.length), 0);
  });
}

export const capaAbierta = () => abierta?.tipo || null;

