// Web only. How a glass control answers to a finger, measured frame by frame on
// the native iOS 26 ones: it swells, lights up from where it is touched, leans
// and stretches towards the finger, and springs back. One set of listeners for
// the whole page: an untouched control costs nothing.
import { DESKTOP_MIN_WIDTH } from "./desktop/use-desktop";
import {
  Spring,
  inSteps,
  rubber,
  stretched,
  type Feel,
} from "./liquid-spring";

/** Points a held control gains: a 44 pt one becomes 60 pt. */
const GROWTH = { points: 16, most: 0.37 };
/** How far it leans, how soon, and how much longer it gets when it does. */
// Mario (11/12): it stretched far too much (up to 1.32 times as long as
// wide); only a little: about 1.13 at most, and less travel.
const LEAN = { most: 7, reach: 60, stretch: 0.035 };
/** Mario (17/12): the "+" only swells a little, about 1.05 times, does not
 * lean or stretch, and no longer melts into the bar. */
const CALM = { points: 3 };
/** Mario (18/12): every button reacts as the "+" does, its most. */
const ALL_CALM = true;
const SWELL: Feel = [27, 0.74];
const SHRINK: Feel = [36, 0.64];
const FOLLOW: Feel = [52, 0.9];
const RETURN: Feel = [30, 0.55];
/** A tap too short to see still swells this long (ms). */
const LEAST = 70;
/** The light of the touch: it covers the icon, then dims while held (ms). */
const FLASH = { on: 52, off: 8, out: 13, hold: 520 };
/** Finger travel after which letting go no longer presses it (pt). */
const SLACK = 46;
/** A swollen control keeps this far from the edges of the screen (pt). */
const SHORE = 4;
/** Glass closer than this to the bottom bar melts into it (pt). */
const MELT = 9;
/** Closer than this to the top of the page, a control's shadow fades out
 * before it. Installed on the phone the page ends under the status bar, which
 * is not part of it: a shadow cannot go on there, it would end in a straight
 * line (pt). */
const ROOF = 40;
/** Letting go of a control that opens a screen: drawn in advance at this rate
 * (frames per second), and over by then at the latest (s). */
const GLIDE = { rate: 60, most: 1.1 };
/** Room around a control for a shadow that fades. */
const ROOM = 44;
/** The shadow ends where the top of the page is for a fully swollen control:
 * SHORE, in the points of the control itself, which is enlarged by then. */
const FADE = ROOM - SHORE / (1 + GROWTH.points / 48);

export const LIQUID_CSS = `
[data-liquid] { touch-action: manipulation; }
[data-liquid="free"] { touch-action: none; }
[data-liquid-shade], [data-liquid-light] { position: absolute; inset: 0; border-radius: inherit; pointer-events: none; opacity: 0; }
[data-liquid-shade] { box-shadow: 0 8px 26px rgba(0,0,0,.16); }
[data-liquid-light] { z-index: 2; }
[data-top-fade] { position: absolute; inset: -${ROOM}px; pointer-events: none; -webkit-mask-image: linear-gradient(to bottom, transparent ${FADE}px, rgba(0,0,0,.2) ${FADE + 12}px, #000 ${FADE + 40}px); mask-image: linear-gradient(to bottom, transparent ${FADE}px, rgba(0,0,0,.2) ${FADE + 12}px, #000 ${FADE + 40}px); }
[data-top-fade]::after { content: ""; position: absolute; inset: ${ROOM}px; border-radius: inherit; box-shadow: var(--shadow); }
[data-liquid-shade][data-top-fade] { inset: -${ROOM}px; box-shadow: none; --shadow: 0 8px 26px rgba(0,0,0,.16); }
@media (min-width: ${DESKTOP_MIN_WIDTH}px) { [data-liquid] { transition: scale .2s; } [data-liquid]:active { scale: .97; } }
`;

class Body {
  private grow = new Spring();
  private x = new Spring();
  private y = new Spring();
  private flash = new Spring();
  private glow = new Spring();
  private shade = document.createElement("div");
  private light = document.createElement("div");
  private ink: HTMLElement | null;
  private neck: SVGSVGElement | null = null;
  private size: DOMRect;
  private from = { x: 0, y: 0, time: 0 };
  private lean: readonly [number, number] = [0, 0];
  private held = true;
  /** On its way back, played by the compositor: each frame of it, as values
   * and speeds of its springs. */
  private glide: { playing: Animation[]; frames: number[][] } | null = null;

  constructor(
    private el: HTMLElement,
    x: number,
    y: number,
  ) {
    this.size = el.getBoundingClientRect();
    this.shade.dataset.liquidShade = "";
    this.light.dataset.liquidLight = "";
    this.shade.ariaHidden = this.light.ariaHidden = "true";
    if (this.size.top < ROOF) {
      this.shade.dataset.topFade = "";
      this.shade.style.borderRadius = getComputedStyle(el).borderRadius;
    }
    el.append(this.shade, this.light);
    this.ink = el.querySelector("[data-liquid-ink]");
    this.press(x, y);
  }

  private springs() {
    return [this.grow, this.x, this.y, this.flash, this.glow];
  }

  press(x: number, y: number) {
    this.stopGlide();
    this.held = true;
    this.from = { x, y, time: performance.now() };
    this.lean = [0, 0];
    const { left, top } = this.size;
    const dark = this.el.dataset.liquidDark !== undefined;
    const lit = (part: number) =>
      `rgba(255,255,255,${(dark ? 0.26 : 0.6) * part})`;
    this.light.style.background = `radial-gradient(circle at ${x - left}px ${y - top}px, ${lit(1)} 0%, ${lit(0.8)} 45%, ${lit(0.6)} 100%)`;
  }

  move(x: number, y: number) {
    // Mario (18/12): no button leans after the finger; all of them only
    // swell a little, as the "+" does.
    if (ALL_CALM || this.el.dataset.liquidCalm !== undefined) return;
    this.lean = rubber(
      x - this.from.x,
      y - this.from.y,
      LEAN.most,
      LEAN.reach,
    );
  }

  release() {
    this.held = false;
    this.lean = [0, 0];
    if (
      ALL_CALM ||
      this.el.dataset.liquidMelts !== undefined ||
      this.el.dataset.liquidCalm !== undefined
    )
      this.startGlide();
  }

  /** What it opens keeps the page busy: its way back is drawn beforehand, and
   * does not depend on it. */
  private startGlide() {
    const bar = this.barBelow();
    const looks: ReturnType<Body["looks"]>[] = [this.looks(bar)];
    const frames: number[][] = [];
    const now = performance.now();
    for (let t = 0; t < GLIDE.most; t += 1 / GLIDE.rate) {
      const rest = this.advance(now + t * 1000, 1 / GLIDE.rate);
      frames.push(this.springs().flatMap((s) => [s.value, s.velocity]));
      looks.push(this.looks(bar));
      if (rest) break;
    }
    const timing: KeyframeAnimationOptions = {
      duration: ((looks.length - 1) * 1000) / GLIDE.rate,
      fill: "forwards",
    };
    const play = (
      el: HTMLElement,
      look: (of: (typeof looks)[number]) => Keyframe,
    ) => el.animate(looks.map(look), timing);
    const playing = [
      play(this.el, ({ transform }) => ({ transform })),
      play(this.shade, ({ shade }) => ({ opacity: shade })),
      play(this.light, ({ light }) => ({ opacity: light })),
    ];
    if (this.ink) playing.push(play(this.ink, ({ ink }) => ({ opacity: ink })));
    this.neck?.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 90,
      fill: "forwards",
    });
    this.glide = { playing, frames };
  }

  /** Touched again on its way: it goes on from where it is. */
  private stopGlide() {
    const glide = this.glide;
    if (!glide) return;
    this.glide = null;
    const at = Math.round(
      (Number(glide.playing[0].currentTime ?? 0) / 1000) * GLIDE.rate,
    );
    const frame = glide.frames[Math.min(at, glide.frames.length) - 1];
    this.springs().forEach((spring, i) => {
      if (!frame) return;
      spring.value = frame[i * 2];
      spring.velocity = frame[i * 2 + 1];
    });
    this.render();
    glide.playing.forEach((animation) => animation.cancel());
    this.neck?.remove();
    this.neck = null;
  }

  /** Moves everything on. True once it is at rest. */
  private advance(time: number, elapsed: number) {
    const held = this.held || time - this.from.time < LEAST;
    const fresh = held && time - this.from.time < FLASH.hold;
    const fade = held ? FLASH.off : FLASH.out;
    inSteps(elapsed, (dt) => {
      this.grow.step(held ? 1 : 0, ...(held ? SWELL : SHRINK), dt);
      this.x.step(this.lean[0], ...(held ? FOLLOW : RETURN), dt);
      this.y.step(this.lean[1], ...(held ? FOLLOW : RETURN), dt);
      this.flash.step(fresh ? 1 : 0, fresh ? FLASH.on : fade, 1, dt);
      this.glow.step(held ? 1 : 0, held ? FLASH.on : fade, 1, dt);
    });
    return (
      !held &&
      this.grow.near(0, 0.003) &&
      this.x.near(0, 0.04) &&
      this.y.near(0, 0.04) &&
      this.glow.near(0, 0.01)
    );
  }

  /** One frame. False once it is at rest. */
  step(time: number, elapsed: number) {
    const rest = this.glide
      ? this.glide.playing[0].playState !== "running"
      : this.advance(time, elapsed);
    if (rest || !this.el.isConnected) {
      this.dispose();
      return false;
    }
    if (!this.glide) this.render();
    return true;
  }

  /** How it looks right now. */
  private looks(bar: DOMRect | undefined) {
    const { width, height } = this.size;
    const calm = ALL_CALM || this.el.dataset.liquidCalm !== undefined;
    const gain = Math.min(calm ? CALM.points : GROWTH.points, GROWTH.most * Math.min(width, height));
    const scale = 1 + (gain / Math.max(width, height)) * this.grow.value;
    let x = this.x.value;
    let y = this.y.value;
    const pull = Math.min(1.2, Math.hypot(x, y) / LEAN.most);
    const [a, b, c, d] = stretched(x, y, LEAN.stretch * pull);
    const half = (height / 2) * scale * d;
    // Never past the edge of the screen: the status bar would cut it.
    const inside = (at: number, reach: number, centre: number, end: number) => {
      const low = reach + SHORE - centre;
      const high = end - SHORE - reach - centre;
      return low > high ? at : Math.min(high, Math.max(low, at));
    };
    const wide = (width / 2) * scale * a;
    if (width < window.innerWidth * 0.6) {
      const { left, top } = this.size;
      const across = (width / 2) * scale * Math.hypot(a, c);
      const down = (height / 2) * scale * Math.hypot(b, d);
      x = inside(x, across, left + width / 2, window.innerWidth);
      y = inside(y, down, top + height / 2, window.innerHeight);
    }
    // It rests against the bar below, never over it.
    if (bar) {
      const centre = this.size.top + height / 2;
      y = Math.min(y, bar.top - 1.5 - half - centre);
    }
    const glow = Math.min(1, Math.max(0, this.glow.value));
    const flash = Math.min(1, Math.max(0, this.flash.value));
    return {
      transform: `matrix(${a * scale},${b * scale},${c * scale},${d * scale},${x},${y})`,
      shade: glow,
      light: Math.max(flash, glow * 0.3),
      ink: 1 - flash * 0.3,
      shape: { wide, half, x, y, flash },
    };
  }

  private render() {
    const melts = !ALL_CALM && this.el.dataset.liquidMelts !== undefined;
    const bar = melts ? this.barBelow() : undefined;
    const { transform, shade, light, ink, shape } = this.looks(bar);
    this.el.style.transform = transform;
    this.shade.style.opacity = `${shade}`;
    this.light.style.opacity = `${light}`;
    if (this.ink) this.ink.style.opacity = `${ink}`;
    const { wide, half, x, y, flash } = shape;
    if (bar) this.melt(bar, wide, half, x, y, flash);
  }

  /** The glass bar this control can melt into. */
  private barBelow() {
    return [...document.querySelectorAll('[data-testid="liquid-dock"]')]
      .map((el) => el.getBoundingClientRect())
      .find((r) => r.width > 0);
  }

  /** The neck between a swollen round control and the bar below it. */
  private melt(
    edge: DOMRect,
    radius: number,
    half: number,
    dx: number,
    dy: number,
    flash: number,
  ) {
    const { width, height, left, top } = this.size;
    const cx = left + width / 2 + dx;
    // The circle that fits its lower end.
    const cy = top + height / 2 + dy + half - radius;
    const gap = edge.top - (cy + radius);
    const near = Math.min(1, Math.max(0, 1 - gap / MELT));
    if (near <= 0) {
      if (this.neck) this.neck.style.display = "none";
      return;
    }
    const neck = (this.neck ??= this.makeNeck());
    neck.style.display = "";
    // Fillets of radius f touch the circle and the bar's edge, leaving a waist.
    const waist = 1 + 12 * near;
    const distance = Math.max(radius + 0.5, edge.top - cy);
    const k = waist - radius - distance;
    const q = waist * waist - radius * radius + distance * distance;
    const f = Math.max(2, -k - Math.sqrt(Math.max(0, k * k - q)));
    const side = f + waist;
    const tx = (side * radius) / (radius + f);
    const ty = cy + ((distance - f) * radius) / (radius + f);
    const at = (n: number) => n.toFixed(2);
    const base = cy + distance;
    const depth = 13;
    const arc = `A${at(f)} ${at(f)} 0 0 1`;
    neck
      .querySelector("path")
      ?.setAttribute(
        "d",
        `M${at(cx - tx)} ${at(ty)}${arc} ${at(cx - side)} ${at(base)}H${at(cx + side)}${arc} ${at(cx + tx)} ${at(ty)}A${at(radius)} ${at(radius)} 0 0 1 ${at(cx - tx)} ${at(ty)}Z`,
      );
    // Its colour runs a little way into the bar.
    const spread = side + 5;
    neck
      .querySelector("ellipse")
      ?.setAttribute(
        "transform",
        `translate(${at(cx)} ${at(base)}) scale(${at(spread)} ${depth})`,
      );
    // The colour of the glass it comes from, brighter under the touch.
    const dark = document.documentElement.hasAttribute("data-theme-dark");
    const tone = Math.round((dark ? 30 : 236) + (dark ? 30 : 14) * flash);
    const color = `rgb(${tone},${tone + 3},${tone})`;
    neck.querySelector("path")?.setAttribute("fill", color);
    for (const stop of neck.querySelectorAll("stop"))
      stop.setAttribute("stop-color", color);
  }

  private makeNeck() {
    const neck = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    neck.setAttribute("aria-hidden", "true");
    neck.style.cssText =
      "position:fixed;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:3";
    neck.innerHTML = `<defs><radialGradient id="haki-neck"><stop offset=".15"/><stop offset=".5" stop-opacity=".45"/><stop offset="1" stop-opacity="0"/></radialGradient><clipPath id="haki-neck-bar"><rect x="-1" y="0" width="2" height="1"/></clipPath></defs><path/><ellipse rx="1" ry="1" fill="url(#haki-neck)" clip-path="url(#haki-neck-bar)"/>`;
    document.body.append(neck);
    return neck;
  }

  dispose() {
    this.glide?.playing.forEach((animation) => animation.cancel());
    this.shade.remove();
    this.light.remove();
    this.neck?.remove();
    this.el.style.transform = "";
    if (this.ink) this.ink.style.opacity = "";
  }
}

/** Glass controls answer to touches anywhere on the page. */
export function installLiquidPress() {
  const bodies = new Map<HTMLElement, Body>();
  let current: { id: number; body: Body; x: number; y: number } | null = null;
  /** The press that just ended went too far to count. */
  let strayed = false;
  let frame = 0;
  let last = 0;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");

  const tick = () => {
    const time = performance.now();
    const elapsed = Math.min(34, Math.max(1, time - last)) / 1000;
    last = time;
    for (const [el, body] of bodies)
      if (!body.step(time, elapsed)) bodies.delete(el);
    frame = bodies.size ? requestAnimationFrame(tick) : 0;
  };
  const run = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const onDown = (event: PointerEvent) => {
    strayed = false;
    if (window.innerWidth >= DESKTOP_MIN_WIDTH) return;
    if (current || still.matches || !(event.target instanceof Element)) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const el = event.target.closest<HTMLElement>("[data-liquid]");
    if (!el || el.ariaDisabled === "true") return;
    let body = bodies.get(el);
    if (body) body.press(event.clientX, event.clientY);
    else {
      body = new Body(el, event.clientX, event.clientY);
      bodies.set(el, body);
    }
    current = { id: event.pointerId, body, x: event.clientX, y: event.clientY };
    run();
  };
  const onMove = (event: PointerEvent) => {
    if (current?.id !== event.pointerId) return;
    current.body.move(event.clientX, event.clientY);
    const far = Math.hypot(
      event.clientX - current.x,
      event.clientY - current.y,
    );
    strayed ||= far > SLACK;
    run();
  };
  const onUp = (event: PointerEvent) => {
    if (current?.id !== event.pointerId) return;
    current.body.release();
    current = null;
    run();
  };
  const onClick = (event: MouseEvent) => {
    if (!strayed || !event.detail || !(event.target instanceof Element)) return;
    strayed = false;
    if (!event.target.closest("[data-liquid]")) return;
    event.preventDefault();
    event.stopPropagation();
  };
  document.addEventListener("pointerdown", onDown, true);
  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerup", onUp, true);
  document.addEventListener("pointercancel", onUp, true);
  document.addEventListener("click", onClick, true);
  return () => {
    cancelAnimationFrame(frame);
    bodies.forEach((body) => body.dispose());
    bodies.clear();
    document.removeEventListener("pointerdown", onDown, true);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp, true);
    document.removeEventListener("pointercancel", onUp, true);
    document.removeEventListener("click", onClick, true);
  };
}
