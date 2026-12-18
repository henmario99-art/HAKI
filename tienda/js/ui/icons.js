// Iconos en línea (trazo 1.5, color heredado).
const svg = (vb, body, extra = "") =>
  `<svg viewBox="${vb}" aria-hidden="true" focusable="false" ${extra}>${body}</svg>`;

export const icon = {
  // Dos líneas separadas: se juntan al abrir el menú (ver .cab.is-menu).
  menu: svg("0 0 19 19", `<path class="ham-1" d="M3 5.5h13"/><path class="ham-2" d="M3 13.5h13"/>`),
  buscar: svg("0 0 19 19", `<circle cx="8.3" cy="8.3" r="5.6"/><path d="m12.4 12.4 4.3 4.3"/>`),
  bolsa: svg("0 0 19 19", `<path d="M4.4 6.6h10.2l-.7 10.6H5.1z"/><path d="M7 6.6V5.4a2.5 2.5 0 0 1 5 0v1.2"/>`),
  corazon: svg(
    "0 0 22 22",
    `<path d="M11 18.6S3.4 14 3.4 8.6A3.9 3.9 0 0 1 11 6.9a3.9 3.9 0 0 1 7.6 1.7c0 5.4-7.6 10-7.6 10Z"/>`
  ),
  volver: svg("0 0 22 22", `<path d="m13.5 4.5-6.5 6.5 6.5 6.5"/>`),
  check: svg("0 0 16 16", `<path d="m3 8.5 3.2 3.2L13 4.8"/>`),
  flecha: svg("0 0 16 16", `<path d="M2.5 8h11M9.5 4l4 4-4 4"/>`),
  chevron: svg("0 0 12 8", `<path d="m1 1.5 5 5 5-5"/>`),
  cerrar: svg("0 0 14 14", `<path d="m1.5 1.5 11 11M12.5 1.5l-11 11"/>`),
  // Flecha que baja a una bandeja: instalar la app.
  instalar: svg("0 0 18 18", `<path d="M9 2.5v9M5.2 7.9 9 11.7l3.8-3.8M3 12.5v1.8c0 .7.5 1.2 1.2 1.2h9.6c.7 0 1.2-.5 1.2-1.2v-1.8"/>`),
  // Compartir de iPhone: cuadro con flecha hacia arriba.
  compartir: svg("0 0 18 18", `<path d="M9 11V2.3M6 5.1 9 2.1l3 3M6.3 7.6H5.1c-.7 0-1.2.5-1.2 1.2v6c0 .7.5 1.2 1.2 1.2h7.8c.7 0 1.2-.5 1.2-1.2v-6c0-.7-.5-1.2-1.2-1.2h-1.2"/>`),
  // «Agregar a inicio» de iPhone: cuadro con un +.
  masCuadro: svg("0 0 18 18", `<rect x="2.5" y="2.5" width="13" height="13" rx="3"/><path d="M9 6v6M6 9h6"/>`),
  // Flecha larga de la guía de instalar (apunta hacia abajo; CSS la gira).
  flechaGuia: svg("0 0 24 40", `<path d="M12 3v32M4 27l8 8 8-8"/>`),
  pausa: `<svg class="ico-pausa" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="2.5" y="1.5" width="2.2" height="9" rx=".6"/><rect x="7.3" y="1.5" width="2.2" height="9" rx=".6"/></svg>`,
  reproducir: `<svg class="ico-reproducir" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3.3 1.8v8.4c0 .5.5.8.9.5l6.3-4.2a.6.6 0 0 0 0-1L4.2 1.3c-.4-.3-.9 0-.9.5Z"/></svg>`,
  // Globo con cola + auricular relleno (auricular basado en Feather «phone», MIT).
  whatsapp: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 2.6a9.4 9.4 0 0 0-8.1 14.2L2.6 21.4l4.7-1.2A9.4 9.4 0 1 0 12 2.6Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
    <path transform="translate(7.1 7.1) scale(.41)" fill="currentColor" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
  </svg>`,
};

/** Logotipo HAKI: el mismo dibujo de la web actual (símbolo en index.html). */
export const logo = (clase = "") =>
  `<svg class="logo logo-haki ${clase}" role="img" aria-label="HAKI"><use href="#haki-word" width="100%" height="100%"/></svg>`;
/** Marca HAKI (símbolo definido en index.html, el mismo del favicon). */
export const marcaV = (clase = "") =>
  `<svg class="marca-haki ${clase}" aria-hidden="true"><use href="#haki-mark" width="100%" height="100%"/></svg>`;
