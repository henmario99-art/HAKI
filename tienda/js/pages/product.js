// Ficha de prenda (todo en Poppins): galería, datos, tallas, bolsa, desplegables, sugeridas y pie.
import { tienda } from "../../data/tienda.js";
import {
  prenda, variante, todas, seccion, precioHtml, tallasOrdenadas, disponible, agotada,
} from "../catalog.js";
import { agregar, lineas } from "../store.js";
import { comprobarDisponibilidad } from "../availability.js";
import { t } from "../i18n.js";
import { icon } from "../ui/icons.js";

const reducirMovimiento = matchMedia("(prefers-reduced-motion: reduce)");
import {
  esc, imagen, botonFavorito, tarjetaSugerida, desplegable, parrafos, pie,
} from "../ui/components.js";

const CAMPOS = ["material", "gramaje", "ajuste", "diseno", "modelo"];

function descripcion(p) {
  const d = p.descripcion;
  if (!d) return `<p class="pendiente">${t("ficha.descPendiente")}</p>`;
  if (d.texto) return parrafos(d.texto.split(/\n+/).filter(Boolean));
  return `<dl class="desc">${CAMPOS.filter((k) => d[k])
    .map((k) => `<div><dt>${t(`ficha.${k}`)}</dt><dd>${esc(d[k])}</dd></div>`)
    .join("")}</dl>`;
}

const galeria = (p, v) => `
  <div class="galeria__pista" data-galeria aria-label="${esc(t("ficha.fotos", { nombre: p.nombre }))}">
    ${v.fotos
      .map(
        (f, i) =>
          `<div class="galeria__foto">${imagen(f, { alt: t("ficha.foto", { nombre: p.nombre, i: i + 1, n: v.fotos.length }), prioridad: i === 0, grande: true })}</div>`
      )
      .join("") || `<div class="galeria__foto">${imagen(null)}</div>`}
  </div>
  ${v.fotos.length > 1
    ? `<div class="galeria__puntos" aria-hidden="true">${v.fotos.map((_, i) => `<span class="${i === 0 ? "is-on" : ""}"></span>`).join("")}</div>`
    : ""}
  ${v.fotos.length > 1
    ? `<button class="galeria__nav galeria__nav--prev" type="button" aria-label="${t("carr.anterior")}" disabled>${icon.flecha}</button>
       <button class="galeria__nav galeria__nav--sig" type="button" aria-label="${t("carr.siguiente")}">${icon.flecha}</button>`
    : ""}
  ${botonFavorito(p, v, "galeria__fav")}`;

const tallas = (v, elegida) =>
  tallasOrdenadas(v)
    .map((tl) => {
      const ok = disponible(v, tl);
      return `<button class="talla ${tl === elegida ? "is-on" : ""} ${ok ? "" : "is-agotada"}" data-talla="${tl}"
        ${ok ? "" : "disabled aria-disabled=\"true\""} aria-pressed="${tl === elegida}"
        aria-label="${t("ficha.tallaX", { t: tl })}${ok ? "" : t("ficha.agotada")}">${tl}</button>`;
    })
    .join("");

const colores = (p, v) =>
  p.variantes.length < 2
    ? ""
    : `<div class="colores">
        <p class="colores__titulo">${t("ficha.color")} <span data-color-nombre>${esc(v.color)}</span></p>
        <div class="colores__lista">${p.variantes
          .map((x) => `<button class="color ${x.id === v.id ? "is-on" : ""}" data-variante="${esc(x.id)}" aria-pressed="${x.id === v.id}">${esc(x.color)}</button>`)
          .join("")}</div>
      </div>`;

// Orden del diseño: primero las novedades, luego el resto del catálogo.
function sugeridas(p) {
  const orden = [...seccion("nuevos"), ...todas()];
  const vistas = new Set([p.id]);
  const lista = orden.filter((x) => !vistas.has(x.id) && vistas.add(x.id));
  return lista.slice(0, 6).map((x) => tarjetaSugerida(x, variante(x)));
}

export function ficha({ id, query }) {
  const p = prenda(id);
  if (!p) return null;
  let v = variante(p, query.get("color"));

  const html = `
    <div class="producto">
      <section class="galeria">${galeria(p, v)}</section>
      <section class="ficha">
        <div class="ficha__compra">
          <h1 class="ficha__nombre">${esc(p.nombre)}</h1>
          <p class="ficha__precio" data-precio>${precioHtml(v)}</p>
          ${colores(p, v)}
          <div class="ficha__talla-fila">
            <span>${t("ficha.talla")}</span>
            ${p.guia ? `<button class="ficha__guia" data-accion="guia-tallas" data-guia="${esc(p.guia)}">${t("ficha.guia")}</button>` : ""}
          </div>
          <div class="tallas" data-tallas role="group" aria-label="${t("ficha.talla")}">${tallas(v, null)}</div>
          <button class="ficha__agregar" data-agregar ${agotada(v) ? "disabled" : ""}><span class="ficha__agregar-txt">${t(agotada(v) ? "ficha.sinTallas" : "ficha.anadir")}</span></button>
          <div class="ficha__info">
            ${desplegable(t("ficha.descripcion"), descripcion(p), { estilo: "ficha" })}
            ${desplegable(t("ficha.envios"), parrafos(tienda.textos.envios), { estilo: "ficha" })}
            ${desplegable(t("ficha.cambios"), parrafos(tienda.textos.cambios), { estilo: "ficha" })}
          </div>
          <button class="ficha__seguir" data-accion="seguir">${t("seguir")}</button>
        </div>
        <div class="ficha__recomendadas">
          <h2 class="ficha__sug-titulo">${t("ficha.sugeridas")}</h2>
          <div class="sug" tabindex="0" aria-label="${t("ficha.sugeridas")}">${sugeridas(p).join("")}</div>
        </div>
      </section>
    </div>
    ${pie()}`;

  function montar(el) {
    let talla = null;
    const btn = el.querySelector("[data-agregar]");
    const txt = btn.querySelector(".ficha__agregar-txt");
    const cajaTallas = el.querySelector("[data-tallas]");
    let temporizador;

    const avisar = (mensaje, clase) => {
      clearTimeout(temporizador);
      btn.classList.remove("is-ok", "is-aviso");
      void btn.offsetWidth; // reinicia la animación
      btn.classList.add(clase);
      txt.textContent = mensaje;
      temporizador = setTimeout(() => {
        btn.classList.remove("is-ok", "is-aviso");
        ponerBoton();
      }, 1600);
    };
    // Color sin ninguna talla: el botón dice «Agotada» y no se puede tocar.
    const ponerBoton = () => {
      btn.disabled = agotada(v);
      txt.textContent = t(btn.disabled ? "ficha.sinTallas" : "ficha.anadir");
    };

    cajaTallas.addEventListener("click", (e) => {
      const b = e.target.closest("[data-talla]");
      if (!b || b.disabled) return;
      talla = b.dataset.talla;
      cajaTallas.querySelectorAll(".talla").forEach((x) => {
        const on = x === b;
        x.classList.toggle("is-on", on);
        x.setAttribute("aria-pressed", on);
      });
    });

    let comprobando = false;
    btn.addEventListener("click", async () => {
      if (comprobando) return;
      if (!talla) return avisar(t("ficha.elige"), "is-aviso");
      const codigo = v.codigo || p.codigo;
      // Lo que ya hay en el carrito de esta prenda cuenta: con una sola unidad no se añade otra.
      const enCarrito = lineas().filter((l) => (l.v.codigo || l.p.codigo) === codigo)
        .reduce((n, l) => n + l.cantidad, 0);
      const seleccion = { codigo, talla, variante: v.id, cantidad: enCarrito + 1 };
      comprobando = true;
      clearTimeout(temporizador);
      btn.disabled = true;
      txt.textContent = t("stock.revisando");
      try {
        const estado = await comprobarDisponibilidad([seleccion]);
        // Cambiar de color o talla durante la consulta cancela la selección anterior.
        if (v.id !== seleccion.variante || talla !== seleccion.talla) {
          ponerBoton();
          return;
        }
        if (estado !== "disponible") {
          const aviso = { agotada: "ficha.tallaAgotada", insuficiente: "stock.ultimaUnidad" }[estado];
          avisar(t(aviso || "stock.sinConexion"), "is-aviso");
        } else if (agregar(p.id, seleccion.variante, seleccion.talla)) {
          avisar(t("ficha.anadida"), "is-ok");
          document.dispatchEvent(new CustomEvent("verum:agregado"));
        } else avisar(t("ficha.tallaAgotada"), "is-aviso");
      } finally {
        comprobando = false;
        btn.disabled = agotada(v);
      }
    });

    // Galería: indicador activo al deslizar.
    montarGaleria(el);

    // Cambio de color: fotos, precio y disponibilidad sin recargar la pantalla.
    el.querySelector(".colores")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-variante]");
      if (!b || b.dataset.variante === v.id) return;
      v = variante(p, b.dataset.variante);
      el.querySelectorAll(".color").forEach((x) => {
        const on = x === b;
        x.classList.toggle("is-on", on);
        x.setAttribute("aria-pressed", on);
      });
      el.querySelector("[data-color-nombre]").textContent = v.color;
      el.querySelector("[data-precio]").innerHTML = precioHtml(v);
      clearTimeout(temporizador);
      btn.classList.remove("is-ok", "is-aviso");
      ponerBoton();
      if (talla && !disponible(v, talla)) talla = null;
      cajaTallas.innerHTML = tallas(v, talla);
      const gal = el.querySelector(".galeria");
      gal.innerHTML = galeria(p, v);
      montarGaleria(el);
      history.replaceState(history.state, "", `#/prenda/${encodeURIComponent(p.id)}?color=${encodeURIComponent(v.id)}`);
    });
  }

  return { html, cabecera: "detalle", nombreCab: p.nombre, titulo: `${p.nombre} · ${tienda.nombre}`, montar };
}

function montarGaleria(el) {
  const pista = el.querySelector("[data-galeria]");
  const puntos = el.querySelectorAll(".galeria__puntos span");
  if (!pista || puntos.length < 2) return;
  const anterior = el.querySelector(".galeria__nav--prev");
  const siguiente = el.querySelector(".galeria__nav--sig");
  let actual = 0;
  let pendiente = false;
  const mover = (paso) => pista.scrollBy({
    left: paso * pista.clientWidth,
    behavior: reducirMovimiento.matches ? "instant" : "smooth",
  });
  anterior.addEventListener("click", () => mover(-1));
  siguiente.addEventListener("click", () => mover(1));
  pista.addEventListener(
    "scroll",
    () => {
      if (pendiente) return;
      pendiente = true;
      requestAnimationFrame(() => {
        pendiente = false;
        const i = Math.round(pista.scrollLeft / pista.clientWidth);
        if (i !== actual && puntos[i]) {
          puntos[actual].classList.remove("is-on");
          puntos[i].classList.add("is-on");
          actual = i;
          anterior.disabled = i === 0;
          siguiente.disabled = i === puntos.length - 1;
        }
      });
    },
    { passive: true }
  );
}

