/** The white screen with the mark of public/index.html (web, phone layout). */
const launch = () =>
  typeof document === "undefined"
    ? null
    : (document.getElementById?.("haki-launch") ?? null);

/** Shown at least this long since the page was asked for: less is a flash (ms). */
const LEAST = 700;
const FADE = 180;

/** What is left of it (ms). */
export function launchLeft() {
  const el = launch();
  if (!el || getComputedStyle(el).display === "none") return 0;
  // A moment for the screen under it to be painted.
  return Math.max(60, LEAST - performance.now());
}

/** Uncovers the app. The mark stays still: only the white fades. */
export function leaveLaunch() {
  const el = launch();
  if (!el) return;
  el.style.animation = "none";
  el.style.pointerEvents = "none";
  el.style.transition = `opacity ${FADE}ms ease-out`;
  el.style.opacity = "0";
  setTimeout(() => el.remove(), FADE + 60);
}
