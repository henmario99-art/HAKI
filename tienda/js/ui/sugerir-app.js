/*
  Ofrecer la app en el momento justo (Mario, 18/12): después de guardar un
  «me gusta» o añadir algo a la bolsa, una tarjeta pequeña abajo invita a
  instalar HAKI. Solo en celulares, nunca dentro de Instagram y similares ni
  si ya está instalada, y como mucho una vez cada 14 días.
*/
import { puedeInstalar, sistema, pedirInstalar } from "./instalar.js";
import { abrirInstalar } from "./overlays.js";
import { t } from "../i18n.js";

const CLAVE = "haki.sugerirApp";
const ESPERA = 14 * 24 * 60 * 60 * 1000; // 14 días entre una y otra
const RETRASO = 900; // ms: deja ver primero el «añadida» o el corazón

let tarjeta = null;

function tocaMostrar() {
  if (tarjeta || !puedeInstalar() || sistema() === "otro") return false;
  try {
    const ultima = Number(localStorage.getItem(CLAVE) || 0);
    return Date.now() - ultima > ESPERA;
  } catch {
    return false;
  }
}

function recordar() {
  try {
    localStorage.setItem(CLAVE, String(Date.now()));
  } catch {}
}

function quitarTarjeta() {
  const el = tarjeta;
  tarjeta = null;
  if (!el) return;
  el.classList.add("is-saliendo");
  setTimeout(() => el.remove(), 260);
}

function mostrar() {
  if (!tocaMostrar()) return;
  recordar(); // cuenta como vista aunque no toque nada
  tarjeta = document.createElement("div");
  tarjeta.className = "sugerir-app";
  tarjeta.setAttribute("role", "dialog");
  tarjeta.setAttribute("aria-label", t("app.sugerirTitulo"));
  tarjeta.innerHTML = `
    <img class="sugerir-app__icono" src="/app/icons/icon-192.png?v=3" alt="" width="44" height="44">
    <div class="sugerir-app__texto">
      <p class="sugerir-app__titulo">${t("app.sugerirTitulo")}</p>
      <p class="sugerir-app__sub">${t("app.sugerirTexto")}</p>
    </div>
    <div class="sugerir-app__botones">
      <button class="sugerir-app__si" type="button">${t("app.sugerirSi")}</button>
      <button class="sugerir-app__no" type="button">${t("app.sugerirNo")}</button>
    </div>`;
  tarjeta.querySelector(".sugerir-app__no").addEventListener("click", quitarTarjeta);
  tarjeta.querySelector(".sugerir-app__si").addEventListener("click", () => {
    quitarTarjeta();
    pedirInstalar().then((hecho) => hecho || abrirInstalar());
  });
  document.body.append(tarjeta);
}

export function iniciarSugerirApp() {
  const despues = () => setTimeout(mostrar, RETRASO);
  document.addEventListener("verum:agregado", despues);
  document.addEventListener("verum:favoritos", (e) => e.detail?.on && despues());
}
