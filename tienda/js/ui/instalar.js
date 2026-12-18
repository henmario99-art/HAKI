/*
  «Instalar app» del menú (Mario, 14/12).
  - Android y computadoras con Chrome/Edge: el navegador ofrece su propio aviso
    (beforeinstallprompt); lo guardamos y lo mostramos al tocar el botón.
  - iPhone/iPad, o cuando el navegador no lo ofrece: una hoja con los pasos.
  - Ya instalada (abierta desde el ícono): el botón no aparece.
*/
let aviso = null;
let instalada = false;

/** Va al arrancar: el aviso del navegador llega una sola vez, temprano. */
export function iniciarInstalar() {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // sin la franja automática de Chrome: solo al tocar el botón
    aviso = e;
  });
  addEventListener("appinstalled", () => {
    aviso = null;
    instalada = true;
    document.querySelectorAll(".menu__instalar").forEach((b) => b.remove());
  });
}

/*
  Abierta desde el ícono. En Android la app va a pantalla completa (Mario,
  14/12: sin los botones del sistema; manifest display_override). La pantalla
  completa solo cuenta en Android: en la computadora F11 también la activa.
*/
export const abiertaComoApp = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (matchMedia("(display-mode: fullscreen)").matches && /Android/i.test(navigator.userAgent)) ||
  navigator.standalone === true;

export const yaInstalada = () => instalada || abiertaComoApp();

/*
  Navegador propio de Instagram (y de Facebook, Messenger y TikTok): desde ahí
  no se puede instalar en ningún teléfono, así que no se ofrece (Mario, 18/12).
*/
export const navegadorInterno = () =>
  /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Messenger|musical_ly|BytedanceWebview|TikTok/i.test(navigator.userAgent);

/** Se puede ofrecer instalar: no está instalada y no estamos dentro de Instagram y similares. */
export const puedeInstalar = () => !yaInstalada() && !navegadorInterno();

/** En el iPhone/iPad: dónde está el botón Compartir. Chrome y el iPad lo tienen arriba. */
export function compartirArriba() {
  const ua = navigator.userAgent;
  return /CriOS|FxiOS|EdgiOS/.test(ua) || /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}


/** El aviso propio del navegador. false si no hay (entonces van los pasos). */
export async function pedirInstalar() {
  if (!aviso) return false;
  const a = aviso;
  aviso = null; // se puede usar una sola vez
  try {
    await a.prompt();
    const { outcome } = await a.userChoice;
    if (outcome === "accepted") instalada = true;
  } catch {
    return false;
  }
  return true;
}

/** ios, android u otro: qué pasos mostrar. */
export function sistema() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "otro";
}
