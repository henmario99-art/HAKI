/*
  HAKI — configuración de la tienda (diseño tomado de la tienda de VERUM).
  Todo lo que cambia sin tocar el diseño vive aquí.
  Textos tomados de la configuración actual de HAKI (catálogo público).
*/
export const tienda = {
  nombre: "HAKI",
  // Envío por encomienda: $1 por prenda; gratis desde $79.99 en prendas o con código de descuento.
  envio: { meta: 79.99, porPrenda: 1 },
  lema: "Ropa deportiva",

  // Número de WhatsApp con código de país, sin «+», espacios ni guiones.
  whatsapp: "50375727369", // +503 7572 7369

  moneda: "USD",
  pais: "El Salvador",

  // Las mismas redes de la web anterior (pie y menú).
  redes: [
    { nombre: "Instagram @haki__sv", url: "https://www.instagram.com/haki__sv/" },
    { nombre: "Instagram @hakisv1", url: "https://www.instagram.com/hakisv1/" },
    { nombre: "TikTok", url: "https://www.tiktok.com/@haki_sv?_r=1&_t=ZS-99eKwTohZ3d" },
    { nombre: "Facebook", url: "https://www.facebook.com/share/1C2Wz9s9Gy/?mibextid=wwXIfr" },
    { nombre: "WhatsApp", url: "https://wa.me/50375727369" },
  ],

  // Portada igual a la de la web actual: en el celular, carrusel cuadrado
  // (imágenes de images/mobile-carousel, botón aparte); en la computadora, la horizontal.
  portada: {
    diapositivas: [
      { nombre: "Disponible", imagen: "img/portada/disponible.webp", boton: "img/portada/disponible-boton.png", enlace: "#/coleccion/manga-corta" },
      { nombre: "Colección Onyx", imagen: "img/portada/onyx.webp", boton: "img/portada/onyx-boton.png", enlace: "#/prenda/gscv1-01" },
      { nombre: "Colección Bat", imagen: "img/portada/bat.webp", boton: "img/portada/bat-boton.png", enlace: "#/prenda/batc1-01?color=batc-05" },
    ],
    escritorio: { src: "img/portada/escritorio.webp", w: 4096, h: 1536 },
  },

  // Página «Envíos y cambios» (#/envios). Textos de la web actual de HAKI.
  infoPagina: {
    antetitulo: "HAKI",
    titulo: "Envíos y cambios",
    texto: "Envíos desde $1 a todo El Salvador.",
    puntos: [
      {
        titulo: "Encomiendas",
        texto: [
          "Encomiendas a todo el país desde $1 por prenda, por medio de Pedidos Express.",
          "El paquete se envía a una agencia o dirección establecida y te compartimos una fotografía del paquete.",
          "Llegas a la agencia o dirección, muestras la foto, cancelas y retiras tu paquete. Puedes pagar por transferencia o en efectivo al recibir.",
        ],
      },
      {
        titulo: "Domicilios",
        texto: [
          "Envíos a domicilio por $4 con C807.",
          "El paquete se envía a la dirección exacta que elijas. Se cancela por transferencia antes de realizar el envío.",
        ],
      },
      {
        titulo: "Cambios",
        texto: [
          "Tienes 7 días para cambios o devoluciones.",
          "Si la talla o la prenda llegó mal, los costos del cambio corren por nuestra cuenta.",
        ],
      },
    ],
  },

  // Colecciones (las mismas 4 de la portada de la web actual).
  categorias: [
    { slug: "manga-corta", nombre: "Manga corta y centros", corto: "Manga corta" },
    { slug: "manga-larga", nombre: "Manga larga", corto: "Manga larga" },
    { slug: "pants-shorts", nombre: "Joggers y shorts", corto: "Joggers" },
    { slug: "oversized", nombre: "Oversized", corto: "Oversized" },
  ],

  // Pestañas de la sección «Explore» (la marcada abre seleccionada).
  explore: ["manga-corta", "manga-larga", "pants-shorts", "oversized"],
  exploreInicial: "manga-corta",

  // Buscador: términos sugeridos y líneas que se pueden tocar.
  sugerenciasBusqueda: ["Batman", "Onyx", "Breathe"],
  lineasBusqueda: ["Batman", "Superman", "Berserk"],

  textos: {
    contacto:
      "Escríbenos por WhatsApp y te respondemos con disponibilidad, tallas y entrega.",
    envios: [
      "Encomiendas a todo el país desde $1 por prenda con Pedidos Express.",
      "Domicilios por $4 con C807.",
      "Te confirmamos costo y fecha por WhatsApp antes de cerrar el pedido.",
    ],
    cambios: [
      "Tienes 7 días para cambios o devoluciones.",
      "Si la talla o la prenda llegó mal, los costos del cambio corren por nuestra cuenta.",
    ],
    cookies:
      "Este sitio no usa cookies de seguimiento ni de publicidad. Solo guarda en este dispositivo tu carrito, tus me gusta, el código de descuento y una copia del catálogo.",
    preferenciasCookies: "No hay cookies opcionales que activar o desactivar.",
    guiaTallas: "Escríbenos por WhatsApp con tu altura y peso y te recomendamos la talla.",
  },

  // Páginas de información de la web anterior: se publican tal cual, sin cambios.
  legal: {
    terminos: "/terminos.html",
    privacidad: "/privacidad.html",
    cookies: "/cookies.html",
    envios: "/envios.html",
    cambios: "/cambios-devoluciones.html",
    reclamos: "/reclamaciones.html",
    encomiendas: "/encomiendas",
    domicilios: "/domicilios",
  },
};
