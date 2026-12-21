// Sin red, ventas ni datos productivos: existencias ficticias y DOM mínimo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { comprobarDisponibilidad } from "../tienda/js/availability.js";

const originalFetch = globalThis.fetch;
const seleccion = [{ codigo: "AOTF-03", talla: "M" }];
const respuesta = (inventory) => ({ ok: true, json: async () => ({ inventory }) });
async function conFetch(fetcher, fn) {
  globalThis.fetch = fetcher;
  try { await fn(); } finally { globalThis.fetch = originalFetch; }
}
test("una talla vendida después de abrir la página se detecta sin reutilizar caché", async () => {
  let llamadas = 0;
  await conFetch(async (url, options) => {
    assert.match(url, /mode=availability$/);
    assert.equal(options.cache, "no-store");
    return respuesta({ "AOTF-03": { M: ++llamadas === 1 ? 2 : 0 } });
  }, async () => {
    assert.equal(await comprobarDisponibilidad(seleccion), "disponible");
    assert.equal(await comprobarDisponibilidad(seleccion), "agotada");
    assert.equal(llamadas, 2);
  });
});
test("consultas simultáneas comparten solo la petición en curso", async () => {
  let llamadas = 0, liberar;
  await conFetch(() => { llamadas++; return new Promise((r) => { liberar = r; }); }, async () => {
    const a = comprobarDisponibilidad(seleccion), b = comprobarDisponibilidad(seleccion);
    await Promise.resolve();
    liberar(respuesta({ "AOTF-03": { M: 1 } }));
    assert.deepEqual(await Promise.all([a, b]), ["disponible", "disponible"]);
    assert.equal(llamadas, 1);
  });
});
test("se comprueban todas las tallas del carrito y se conservan los códigos exactos", async () => {
  await conFetch(async () => respuesta({ "AOTF-03": { M: 2 }, "BDC1:1-01": { S: 0 } }), async () => {
    assert.equal(await comprobarDisponibilidad([...seleccion, { codigo: "BDC1:1-01", talla: "S" }]), "agotada");
  });
});
test("datos ausentes o mal formados no significan talla disponible ni stock cero", async () => {
  for (const data of [{}, { "AOTF-03": {} }, { "AOTF-03": { M: "2" } }, [], null]) {
    await conFetch(async () => respuesta(data), async () =>
      assert.equal(await comprobarDisponibilidad(seleccion), "sin-conexion"));
  }
});
test("HTTP fallido, JSON inválido y timeout se pueden volver a intentar", async () => {
  for (const fetcher of [
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => { throw Error("JSON"); } }),
    async () => { throw new DOMException("timeout", "TimeoutError"); },
  ]) await conFetch(fetcher, async () =>
    assert.equal(await comprobarDisponibilidad(seleccion), "sin-conexion"));
  await conFetch(async () => respuesta({ "AOTF-03": { M: 2 } }), async () =>
    assert.equal(await comprobarDisponibilidad(seleccion), "disponible"));
});
test("con una sola unidad de la prenda no se aceptan dos", async () => {
  await conFetch(async () => respuesta({ "YLAC-01": { S: 0, L: 1 }, "AOTF-03": { S: 2, M: 2 } }), async () => {
    assert.equal(await comprobarDisponibilidad([{ codigo: "YLAC-01", talla: "L", cantidad: 1 }]), "disponible");
    assert.equal(await comprobarDisponibilidad([{ codigo: "YLAC-01", talla: "L", cantidad: 2 }]), "insuficiente");
    // Nivel 2 no dice cuántas quedan: no se bloquea por cantidad.
    assert.equal(await comprobarDisponibilidad([{ codigo: "AOTF-03", talla: "M", cantidad: 5 }]), "disponible");
  });
});
test("una talla agotada pesa más que la cantidad", async () => {
  await conFetch(async () => respuesta({ "YLAC-01": { L: 1 }, "ARG": { M: 0 } }), async () =>
    assert.equal(await comprobarDisponibilidad([
      { codigo: "YLAC-01", talla: "L", cantidad: 3 }, { codigo: "ARG", talla: "M" }]), "agotada"));
});
test("una selección vacía o sin código no consulta ni se acepta", async () => {
  await conFetch(async () => { throw Error("no debe consultar"); }, async () => {
    assert.equal(await comprobarDisponibilidad([]), "sin-conexion");
    assert.equal(await comprobarDisponibilidad([{ talla: "M" }]), "sin-conexion");
  });
});

const productSource = readFileSync(new URL("../tienda/js/pages/product.js", import.meta.url), "utf8")
  .replace(/^import\b[\s\S]*?;\r?\n/gm, "").replace(/^export /gm, "");
function montarFicha(consultar, enCarrito = []) {
  const clase = { remove() {}, add() {}, toggle() {} };
  const txt = { textContent: "" }, handlers = {}, sizes = {};
  const btn = { classList: clase, offsetWidth: 0, disabled: false, querySelector: () => txt,
    addEventListener: (k, v) => { handlers[k] = v; } };
  const tallaM = { dataset: { talla: "M" }, classList: clase, setAttribute() {} };
  const tallaS = { dataset: { talla: "S" }, classList: clase, setAttribute() {} };
  const caja = { addEventListener: (k, v) => { sizes[k] = v; }, querySelectorAll: () => [tallaM, tallaS] };
  const el = { querySelector: (s) => s === "[data-agregar]" ? btn : s === "[data-tallas]" ? caja : null,
    querySelectorAll: () => [] };
  const v = { id: "aotf-03", codigo: "AOTF-03", tallas: { S: 1, M: 1 }, fotos: [] };
  const p = { id: "aotf-03", codigo: "AOTF-03", nombre: "Prenda de prueba", variantes: [v] };
  const agregadas = [];
  const deps = {
    tienda: { nombre: "HAKI", textos: { envios: [], cambios: [] } }, prenda: () => p,
    variante: () => v, todas: () => [], seccion: () => [], precioHtml: () => "", tallasOrdenadas: () => ["S", "M"],
    disponible: () => true, agotada: () => false, agregar: (...args) => { agregadas.push(args); return true; },
    comprobarDisponibilidad: consultar, lineas: () => enCarrito, t: (k) => k, icon: {}, esc: String, imagen: () => "",
    botonFavorito: () => "", tarjetaSugerida: () => "", desplegable: () => "", parrafos: () => "", pie: () => "",
    matchMedia: () => ({ matches: true }), document: { dispatchEvent() {} }, CustomEvent: class {},
    setTimeout: () => 1, clearTimeout() {},
  };
  const { ficha } = new Function(...Object.keys(deps), productSource + "\nreturn { ficha };")(...Object.values(deps));
  ficha({ id: p.id, query: new URLSearchParams() }).montar(el);
  const elegir = (talla) => sizes.click({ target: { closest: () => talla === "M" ? tallaM : tallaS } });
  elegir("M");
  return { tocar: () => handlers.click(), elegir, agregadas, txt, btn };
}
test("la ficha no añade una talla agotada aunque la copia inicial la tuviera", async () => {
  const ui = montarFicha(async () => "agotada");
  await ui.tocar();
  assert.equal(ui.agregadas.length, 0);
  assert.equal(ui.txt.textContent, "ficha.tallaAgotada");
  assert.equal(ui.btn.disabled, false);
});
test("la ficha permite la talla verificada y evita doble toque durante la consulta", async () => {
  let resolver, consultas = 0;
  const ui = montarFicha(() => { consultas++; return new Promise((r) => { resolver = r; }); });
  const a = ui.tocar(), b = ui.tocar();
  resolver("disponible");
  await Promise.all([a, b]);
  assert.equal(consultas, 1);
  assert.equal(ui.agregadas.length, 1);
  assert.equal(ui.agregadas[0][2], "M");
});
test("la ficha suma lo que ya está en el carrito y avisa si era la última unidad", async () => {
  let pedida;
  const ui = montarFicha(async (sel) => { pedida = sel[0]; return "insuficiente"; },
    [{ p: { codigo: "AOTF-03" }, v: { codigo: "AOTF-03" }, talla: "S", cantidad: 1 }]);
  await ui.tocar();
  assert.equal(pedida.cantidad, 2);
  assert.equal(ui.agregadas.length, 0);
  assert.equal(ui.txt.textContent, "stock.ultimaUnidad");
});
test("cambiar de talla mientras se verifica cancela la selección anterior", async () => {
  let resolver;
  const ui = montarFicha(() => new Promise((r) => { resolver = r; }));
  const espera = ui.tocar();
  ui.elegir("S");
  resolver("disponible");
  await espera;
  assert.equal(ui.agregadas.length, 0);
});
const overlaySource = readFileSync(new URL("../tienda/js/ui/overlays.js", import.meta.url), "utf8");
const checkoutSource = overlaySource.slice(overlaySource.indexOf("let comprobandoPedido = false;"),
  overlaySource.indexOf("function pintarBolsa() {"));
function montarPedido(consultar, { bloqueada = false } = {}) {
  let ls = [{ p: { codigo: "AOTF-03" }, v: { codigo: "AOTF-03" }, talla: "M", cantidad: 1 }];
  const navegaciones = [], estado = { textContent: "" };
  const ventana = { closed: false, opener: {}, close() { this.closed = true; },
    location: { replace: (url) => navegaciones.push(url) } };
  const window = { open: () => bloqueada ? null : ventana, location: { assign: (url) => navegaciones.push(url) } };
  const deps = { lineas: () => ls, comprobarDisponibilidad: consultar, window,
    t: (k) => k, urlWhatsApp: () => "https://wa.me/000000000",
    capas: { bolsa: { querySelector: () => estado } } };
  const pedir = new Function(...Object.keys(deps), checkoutSource + "\nreturn pedirConDisponibilidad;")(...Object.values(deps));
  return { pedir: () => pedir({ disabled: false, isConnected: true }), ventana, estado, navegaciones,
    cambiar: () => { ls = [...ls, { p: {}, v: { codigo: "OTRA" }, talla: "L", cantidad: 1 }]; } };
}
test("el pedido agotado o sin conexión no abre WhatsApp y cierra la pestaña reservada", async () => {
  for (const resultado of ["agotada", "sin-conexion"]) {
    const ui = montarPedido(async () => resultado);
    await ui.pedir();
    assert.equal(ui.navegaciones.length, 0);
    assert.equal(ui.ventana.closed, true);
  }
});
test("el pedido con más unidades de las que quedan no abre WhatsApp y lo explica", async () => {
  let pedida;
  const ui = montarPedido(async (sel) => { pedida = sel; return "insuficiente"; });
  await ui.pedir();
  assert.equal(pedida[0].cantidad, 1);
  assert.equal(ui.navegaciones.length, 0);
  assert.equal(ui.ventana.closed, true);
  assert.equal(ui.estado.textContent, "stock.carritoUltima");
});
test("el pedido disponible navega una vez y quita el opener de la pestaña", async () => {
  const ui = montarPedido(async () => "disponible");
  await ui.pedir();
  assert.equal(ui.navegaciones.length, 1);
  assert.equal(ui.ventana.opener, null);
});
test("si el carrito cambia durante la consulta se exige volver a pedir", async () => {
  let resolver;
  const ui = montarPedido(() => new Promise((r) => { resolver = r; }));
  const espera = ui.pedir();
  ui.cambiar();
  resolver("disponible");
  await espera;
  assert.equal(ui.navegaciones.length, 0);
  assert.equal(ui.estado.textContent, "stock.carritoCambio");
});
test("con ventanas bloqueadas solo se navega tras verificar la disponibilidad", async () => {
  const ui = montarPedido(async () => "disponible", { bloqueada: true });
  await ui.pedir();
  assert.equal(ui.navegaciones.length, 1);
});
test("el pedido usa un botón, sin enlace alternativo que salte la comprobación", () => {
  assert.match(overlaySource, /class="bolsa__pedir" type="button" data-accion="pedir"/);
  assert.doesNotMatch(overlaySource, /<a class="bolsa__pedir"/);
});

