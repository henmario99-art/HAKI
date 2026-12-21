// HAKI: «¿Cambios? Sí…» (#/cambios). Igual a la historia de Instagram de HAKI:
// pasos con iconos en círculo negro y el logo HK abajo.
import { tienda } from "../../data/tienda.js";
import { esc, pie } from "../ui/components.js";
import { marcaV } from "../ui/icons.js";
import { idioma } from "../i18n.js";

const ico = (body) =>
  `<span class="cbs__ico" aria-hidden="true"><svg viewBox="0 0 24 24">${body}</svg></span>`;
const ICONOS = {
  persona: ico(`<circle cx="12" cy="8.2" r="3.6"/><path d="M5 19.5c.6-3.6 3.4-5.8 7-5.8s6.4 2.2 7 5.8"/>`),
  camisa: ico(`<path d="m8.6 4.5-4.6 2.4 1.6 4 1.9-.8V19.5h9V10.1l1.9.8 1.6-4-4.6-2.4c-.4 1.5-1.8 2.5-3.4 2.5s-3-1-3.4-2.5Z"/>`),
  caja: ico(`<path d="m12 3.5 7.5 3.8v9.4L12 20.5l-7.5-3.8V7.3z"/><path d="m4.5 7.3 7.5 3.8 7.5-3.8M12 11.1v9.4M8.2 5.4l7.5 3.8"/>`),
  escudo: ico(`<path d="M12 3.5 5.5 6v5.3c0 4 2.7 7.2 6.5 9.2 3.8-2 6.5-5.2 6.5-9.2V6z"/><path d="m9 12 2.2 2.2L15.3 10"/>`),
  cambio: ico(`<path d="M18.5 9.5A7 7 0 0 0 6 7.2L4.5 9"/><path d="M4.5 4.8V9h4.2"/><path d="M5.5 14.5A7 7 0 0 0 18 16.8l1.5-1.8"/><path d="M19.5 19.2V15h-4.2"/>`),
  info: ico(`<circle cx="12" cy="12" r="8"/><path d="M12 11v5.2"/><path d="M12 7.8v.2"/>`),
};

const TX = {
  es: {
    titulo: "¿Cambios?", si: "Sí…", sub: "Pasos y requisitos",
    pasos: [
      ["persona", "Se hará cambio si:", "El cliente recibe una talla equivocada."],
      ["camisa", "El cliente recibe", "una prenda equivocada."],
      ["caja", "La prenda llega", "dañada."],
      ["escudo", "En cualquiera de estos casos", "Haki se hace cargo de cubrir los costos del cambio."],
    ],
    pregunta: "¿Y si todo está bien, pero quiero cambiarla?",
    puedes: "Sí, puedes realizar el cambio", puedesTxt: "de tu prenda o talla.",
    req: "*Para realizar el cambio la prenda debe estar en perfecto estado, sin daños o mal olor*",
    cliente: "*En este caso el cliente se hace cargo de los costos del cambio*",
    doc: "Cambios",
  },
  en: {
    titulo: "Exchanges?", si: "Yes…", sub: "Steps and requirements",
    pasos: [
      ["persona", "We exchange it if:", "You receive the wrong size."],
      ["camisa", "You receive", "the wrong item."],
      ["caja", "The item arrives", "damaged."],
      ["escudo", "In any of these cases", "Haki covers the cost of the exchange."],
    ],
    pregunta: "And if everything is fine, but I want to exchange it?",
    puedes: "Yes, you can exchange", puedesTxt: "your item or size.",
    req: "*To exchange it, the item must be in perfect condition, with no damage or odor*",
    cliente: "*In this case the customer covers the cost of the exchange*",
    doc: "Exchanges",
  },
};

export function cambiosPagina() {
  const x = TX[idioma()] || TX.es;
  const html = `
    <article class="cbs">
      <h1 class="cbs__titulo">${esc(x.titulo)}<span>${esc(x.si)}</span></h1>
      <p class="cbs__sub">${esc(x.sub)}</p>
      <ol class="cbs__lista">
        ${x.pasos.map(([i, t, d], n) => `
          <li class="cbs__fila">${ICONOS[i]}
            <div class="cbs__txt"><p class="cbs__paso"><b>${n + 1}.</b> ${esc(t)}</p><p>${esc(d)}</p></div>
          </li>`).join("")}
      </ol>
      <h2 class="cbs__pregunta">${esc(x.pregunta)}</h2>
      <div class="cbs__fila">${ICONOS.cambio}
        <div class="cbs__txt"><p class="cbs__paso">${esc(x.puedes)}</p><p>${esc(x.puedesTxt)}</p><p class="cbs__nota">${esc(x.req)}</p></div>
      </div>
      <div class="cbs__fila">${ICONOS.info}
        <div class="cbs__txt"><p class="cbs__nota cbs__nota--may">${esc(x.cliente)}</p></div>
      </div>
      <div class="cbs__pie"><span></span>${marcaV("cbs__logo")}<span></span></div>
    </article>
    ${pie()}`;
  return { html, cabecera: "detalle", nombreCab: x.doc, titulo: `${x.doc} · ${tienda.nombre}` };
}
