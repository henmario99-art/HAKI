import { useEffect } from "react";
import { Platform } from "react-native";
import { ENTRANCE_CSS } from "./entrance";
import { LIQUID_CSS, installLiquidPress } from "./liquid-press";
import { PAGE_CSS, installPageStack } from "./page-stack";

/** Makes the web build behave like an installed iPhone app: nothing can be
 * selected or dragged (except what is typed in), no tap flash, no rubber-band
 * page, no long-press menu and no pinch zoom. Runs once, web only.
 * Phone layout: on the web every visited tab stays mounted, stacked under the
 * visible one and still laid out and painted. A tab that is not selected
 * (`Screen` marks it) skips rendering while the navigator also hides it
 * (aria-hidden, set in the same render as the switch, so the new tab is never
 * blank). `content-visibility: hidden` keeps its state and scroll position. */
const CSS = `
html, body, #root { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; overscroll-behavior: none; -webkit-font-smoothing: antialiased; text-size-adjust: 100%; }
input, textarea, [contenteditable="true"] { -webkit-user-select: text; user-select: text; caret-color: currentColor; }
input, input:focus, input:focus-visible, textarea, textarea:focus, textarea:focus-visible, [contenteditable="true"]:focus { outline: none !important; -webkit-appearance: none; appearance: none; box-shadow: none; }
img, svg { -webkit-user-drag: none; user-drag: none; }
* { -webkit-tap-highlight-color: transparent; }
body { touch-action: manipulation; }
@media (max-width: 1023px) { ::-webkit-scrollbar { display: none; } * { scrollbar-width: none; } }
@media (max-width: 1023px) { [aria-hidden="true"] [data-haki-hidden="tab"] { content-visibility: hidden; visibility: hidden; } }
[data-press] { transition: scale .34s cubic-bezier(.3,1.5,.5,1); }
[data-press]:active { transition: scale .09s ease-out; }
[data-press="control"]:active { scale: .97; }
[data-press="card"]:active { scale: .985; }
[data-press="icon"]:active { scale: 1.06; }
@media (prefers-reduced-motion: reduce) { [data-press]:active { scale: 1; } }
`;
const noop = () => {};

export function useNativeFeel() {
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const style = document.createElement("style");
    style.textContent = CSS + ENTRANCE_CSS + LIQUID_CSS + PAGE_CSS;
    document.head.appendChild(style);
    const viewport = document.querySelector('meta[name="viewport"]');
    viewport?.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover");
    for (const [name, content] of [["apple-mobile-web-app-capable", "yes"], ["mobile-web-app-capable", "yes"]]) {
      const meta = document.createElement("meta");
      meta.name = name;
      meta.content = content;
      document.head.appendChild(meta);
    }
    const uninstall = [installLiquidPress(), installPageStack()];
    // Without a touch listener Safari ignores :active.
    document.addEventListener("touchstart", noop, { passive: true });
    const noMenu = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.("input, textarea")) event.preventDefault();
    };
    const noSelect = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest?.("input, textarea")) event.preventDefault();
    };
    document.addEventListener("contextmenu", noMenu);
    document.addEventListener("selectstart", noSelect);
    document.addEventListener("dragstart", noSelect);
    return () => {
      style.remove();
      uninstall.forEach((off) => off());
      document.removeEventListener("touchstart", noop);
      document.removeEventListener("contextmenu", noMenu);
      document.removeEventListener("selectstart", noSelect);
      document.removeEventListener("dragstart", noSelect);
    };
  }, []);
}

/** iOS 26 blurs the first 40 pt of an installed page, over the header. WebKit
 * turns that off while a fixed strip with a background (wider than 90 % of the
 * page, over 10 px tall) touches the top edge, and fills the status bar with
 * its colour over the page's. This one is imperceptible and takes no touches. */
function clearTopEdge(color: string) {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!hex) return;
  const [red, green, blue] = hex.slice(1).map((part) => parseInt(part, 16));
  // A new strip for each colour: WebKit keeps the one it read from the old.
  document.getElementById("haki-top-edge")?.remove();
  const strip = document.createElement("div");
  strip.id = "haki-top-edge";
  strip.setAttribute("aria-hidden", "true");
  strip.style.cssText = `position:fixed;top:0;left:0;width:100%;height:12px;z-index:2147483647;pointer-events:none;background-color:rgba(${red},${green},${blue},.02)`;
  document.body.appendChild(strip);
}

/** The colour at the very top of the screen being shown (its black header, or
 * its page colour). Safari tints and fades the status bar from the page's
 * background: with a black page under a white screen it shows a dark haze. */
export function setTopColor(color: string) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  topColor = color;
  // What lights up under a finger does it the other way round on dark.
  const [red, green, blue] = channels(color) ?? [255, 255, 255];
  document.documentElement.toggleAttribute(
    "data-theme-dark",
    red + green + blue < 384,
  );
  paintTop();
}

let topColor = "#FFFFFF";
let topPainted = "";
/** What is laid over the page, and how much of it (0 to 1). */
const veils = new Map<string, { color: string; amount: number }>();

/** A panel dims the page below it, but not the status bar, which is outside
 * the page: it takes the same shade as the page under it. */
export function setTopVeil(id: string, color: string, amount: number) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  if (amount > 0) veils.set(id, { color, amount });
  else if (!veils.delete(id)) return;
  paintTop();
}

/** Red, green, blue and opacity of "#RRGGBB" or "rgba(…)". */
function channels(color: string) {
  const hex = /^#(..)(..)(..)$/.exec(color);
  if (hex) return [...hex.slice(1).map((part) => parseInt(part, 16)), 1];
  const parts = color.match(/[\d.]+/g)?.map(Number);
  return parts && parts.length > 2 ? [...parts.slice(0, 3), parts[3] ?? 1] : null;
}

function paintTop() {
  let mixed = channels(topColor)?.slice(0, 3);
  if (!mixed) return;
  for (const { color, amount } of veils.values()) {
    const veil = channels(color);
    if (!veil) continue;
    const part = veil[3] * Math.min(1, amount);
    mixed = mixed.map((value, i) => value + (veil[i] - value) * part);
  }
  const color = `#${mixed
    .map((value) => Math.round(value).toString(16).padStart(2, "0"))
    .join("")}`;
  if (color === topPainted) return;
  // Black while the launch screen shows (public/index.html); painted when it goes.
  if (document.documentElement.classList.contains("haki-cargando")) {
    window.addEventListener("haki-launch-left", paintTop, { once: true });
    return;
  }
  topPainted = color;
  document.documentElement.style.backgroundColor = color;
  document.body.style.backgroundColor = color;
  clearTopEdge(color);
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", color);
}
