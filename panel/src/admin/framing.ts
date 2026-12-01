/** How a garment's cover photo is framed on the store (saved as `encuadre`).
 * `x`/`y` is the point of the photo that stays in view, in % (50/50 = centre);
 * `zoom` enlarges the photo around that point (1 = no zoom). The store paints
 * it as CSS `object-fit: cover; object-position: x% y%` plus
 * `transform: scale(zoom)` with `transform-origin: x% y%` (see `hakiFrame`). */
export interface Framing {
  x: number;
  y: number;
  zoom: number;
}

export const DEFAULT_FRAMING: Framing = { x: 50, y: 50, zoom: 1 };
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** Store product cards are 3:4 (width:height). */
export const CARD_ASPECT = 3 / 4;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;

/** A saved `encuadre` → Framing, or undefined when missing, invalid or the default. */
export function normalizeFraming(raw: unknown): Framing | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const value = raw as Record<string, unknown>;
  const number = (v: unknown, fallback: number) => {
    const n = Number(v);
    return v === null || v === undefined || v === "" || !Number.isFinite(n) ? fallback : n;
  };
  const framing = {
    x: round(clamp(number(value.x, 50), 0, 100)),
    y: round(clamp(number(value.y, 50), 0, 100)),
    zoom: round(clamp(number(value.zoom, 1), MIN_ZOOM, MAX_ZOOM)),
  };
  return isDefaultFraming(framing) ? undefined : framing;
}

export function isDefaultFraming(framing?: Framing) {
  return !framing || (framing.x === 50 && framing.y === 50 && framing.zoom === 1);
}

/** Where the photo sits inside a frame, exactly as the store's CSS paints it. */
export function framedRect(
  frameWidth: number,
  frameHeight: number,
  imageWidth: number,
  imageHeight: number,
  framing: Framing = DEFAULT_FRAMING,
) {
  const cover = Math.max(frameWidth / imageWidth, frameHeight / imageHeight);
  const width = imageWidth * cover * framing.zoom;
  const height = imageHeight * cover * framing.zoom;
  return {
    // `|| 0` turns -0 (0% of a negative slack) into 0.
    left: (framing.x / 100) * (frameWidth - width) || 0,
    top: (framing.y / 100) * (frameHeight - height) || 0,
    width,
    height,
  };
}

/** The framing after dragging the photo by (dx, dy) points from `start`. */
export function panFraming(
  start: Framing,
  dx: number,
  dy: number,
  frameWidth: number,
  frameHeight: number,
  imageWidth: number,
  imageHeight: number,
): Framing {
  const { width, height } = framedRect(frameWidth, frameHeight, imageWidth, imageHeight, start);
  const move = (value: number, delta: number, slack: number) =>
    Math.abs(slack) < 0.5 ? value : round(clamp(value + (delta / slack) * 100, 0, 100));
  return {
    ...start,
    x: move(start.x, dx, frameWidth - width),
    y: move(start.y, dy, frameHeight - height),
  };
}

export function zoomFraming(framing: Framing, step: number): Framing {
  return { ...framing, zoom: round(clamp(framing.zoom + step, MIN_ZOOM, MAX_ZOOM)) };
}
