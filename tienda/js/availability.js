// Consulta puntual de existencias al añadir o pedir; sin sondeos ni caché persistente.
const URL = "https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-operations?mode=availability";
let pendiente = null;
function inventarioActual() {
  if (!pendiente) {
    pendiente = Promise.resolve().then(() => fetch(URL, {
      cache: "no-store", signal: AbortSignal.timeout(8000),
    })).then(async (r) => {
      if (!r.ok) throw new Error("disponibilidad no disponible");
      const inventario = (await r.json())?.inventory;
      if (!inventario || typeof inventario !== "object" || Array.isArray(inventario))
        throw new Error("disponibilidad no verificada");
      return inventario;
    }).finally(() => { pendiente = null; });
  }
  return pendiente;
}
/**
  Los niveles públicos 0/1/2 indican disponibilidad, no cantidades exactas:
  0 agotada, 1 queda una sola unidad de toda la prenda, 2 hay más de una.
  Con nivel 1, pedir más de una unidad de ese código (sumando tallas) devuelve «insuficiente».
*/
export async function comprobarDisponibilidad(lineas) {
  const seleccion = lineas.map(({ codigo, talla, cantidad }) => ({
    codigo, talla, cantidad: Number.isInteger(cantidad) && cantidad > 0 ? cantidad : 1,
  }));
  if (!seleccion.length || seleccion.some((l) => !l.codigo || !l.talla)) return "sin-conexion";
  try {
    const inventario = await inventarioActual();
    const niveles = seleccion.map(({ codigo, talla }) =>
      Object.hasOwn(inventario, codigo) && Object.hasOwn(inventario[codigo] || {}, talla)
        ? inventario[codigo][talla] : null);
    // Una respuesta incompleta nunca equivale a stock cero ni a talla disponible.
    if (niveles.some((n) => n !== 0 && n !== 1 && n !== 2)) return "sin-conexion";
    if (niveles.some((n) => n === 0)) return "agotada";
    const pedidas = new Map();
    seleccion.forEach(({ codigo, cantidad }, i) => {
      if (niveles[i] === 1) pedidas.set(codigo, (pedidas.get(codigo) || 0) + cantidad);
    });
    return [...pedidas.values()].some((n) => n > 1) ? "insuficiente" : "disponible";
  } catch {
    return "sin-conexion";
  }
}

