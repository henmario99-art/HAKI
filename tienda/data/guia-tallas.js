// Guía de tallas de HAKI: las mismas tablas de la web actual (haki-sv.netlify.app, SIZE_GUIDES en app.js).
// Cada prenda trae «guia» (compression, oversized, pants o shorts) desde herramientas/importar-haki.py.
export const guiasTallas = {
  compression: {
    nombre: "Compresión",
    columnas: ["Talla USA", "Pecho (cm)", "Hombro (cm)", "Largo (cm)"],
    filas: [
      ["S", "84–88", "39", "60"],
      ["M", "88–92", "40", "61"],
      ["L", "89–105", "41", "62"],
      ["XL", "93–112", "43", "64"],
    ],
  },
  oversized: {
    nombre: "Oversized",
    columnas: ["Talla", "Hombro (cm)", "Pecho (cm)", "Largo (cm)", "Manga (cm)"],
    filas: [
      ["M", "49", "51", "70", "20"],
      ["L", "51", "53", "72", "20"],
      ["XL", "53", "55", "74", "22"],
      ["XXL", "55", "57", "76", "22"],
      ["XXXL", "57", "59", "78", "24"],
    ],
  },
  pants: {
    nombre: "Pants",
    columnas: ["Talla", "Cintura (in)", "Entrepierna (in)", "Largo (in)"],
    filas: [
      ["S", "30", "27.9", "40"],
      ["M", "32", "28.5", "41"],
      ["L", "34", "29.1", "42"],
      ["XL", "36", "29.8", "43"],
      ["XXL", "38", "30.4", "44"],
    ],
  },
  shorts: {
    nombre: "Shorts",
    columnas: ["Talla", "Cintura (cm)", "Cadera (cm)"],
    filas: [
      ["S", "73–81", "88–96"],
      ["M", "81–89", "96–104"],
      ["L", "89–97", "104–112"],
      ["XL", "97–109", "112–120"],
    ],
    nota: "Las medidas de shorts son una referencia genérica; el ajuste puede variar según el modelo.",
  },
};
