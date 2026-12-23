/** The black screen with the H of public/index.html (web, phone layout). */
const launch = () =>
  typeof document === "undefined"
    ? null
    : (document.getElementById?.("haki-launch") ?? null);

/** Shown at least this long since the page was asked for: less is a flash (ms). */
const LEAST = 700;
/** The black screen going out (ms). */
const FADE = 300;

/** What is left of it (ms). */
export function launchLeft() {
  const el = launch();
  if (!el || getComputedStyle(el).display === "none") return 0;
  // A moment for the screen under it to be painted.
  return Math.max(60, LEAST - performance.now());
}

/** Uncovers the app: the black screen fades and the app, drawn under it
 * meanwhile, is there. The clock's strip takes the app's colour (native-feel.ts
 * listens; no import, as the crash screen uses this too). */
export function leaveLaunch() {
  const el = launch();
  if (!el) return;
  document.documentElement.classList.remove("haki-cargando");
  window.dispatchEvent(new Event("haki-launch-left"));
  el.style.animation = "none";
  el.style.pointerEvents = "none";
  el.style.transition = `opacity ${FADE}ms ease-out`;
  el.style.opacity = "0";
  setTimeout(() => el.remove(), FADE + 40);
}
