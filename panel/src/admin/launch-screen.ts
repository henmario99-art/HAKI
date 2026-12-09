/** The white screen with the mark of public/index.html (web, phone layout). */
const launch = () =>
  typeof document === "undefined"
    ? null
    : (document.getElementById?.("haki-launch") ?? null);

/** Shown at least this long since the page was asked for: less is a flash (ms). */
const LEAST = 700;
/** The mark and the word going out, as WhatsApp's do (ms). */
const FADE = 300;

/** What is left of it (ms). */
export function launchLeft() {
  const el = launch();
  if (!el || getComputedStyle(el).display === "none") return 0;
  // A moment for the screen under it to be painted.
  return Math.max(60, LEAST - performance.now());
}

/** Uncovers the app, as WhatsApp does: the mark and the word fade into the
 * white, then the white goes at once and the app, drawn under it meanwhile,
 * is simply there. */
export function leaveLaunch() {
  const el = launch();
  if (!el) return;
  el.style.animation = "none";
  el.style.pointerEvents = "none";
  for (const part of Array.from(el.children) as HTMLElement[]) {
    part.style.transition = `opacity ${FADE}ms ease-out`;
    part.style.opacity = "0";
  }
  setTimeout(() => el.remove(), FADE + 40);
}
