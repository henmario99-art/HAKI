// Web only. How a glass control answers to a finger, measured frame by frame on
// the native iOS 26 ones: it swells, lights up from where it is touched, leans
// and stretches towards the finger, and springs back. One set of listeners for
// the whole page: an untouched control costs nothing.
import { DESKTOP_MIN_WIDTH } from "./desktop/use-desktop";
import {
  Spring,
  drawn,
  inSteps,
  rubber,
  type Feel,
} from "./liquid-spring";

/** Mario (31/12): the round buttons answer as the native ones on his two
 * videos: they swell, light up, follow the finger and join their neighbour.
 * `false` brings back what he chose on 17 and 18/12 for all of them: `CALM`. */
const LIKE_NATIVE = true;
/** Points a held round button gains: a 42 pt one becomes 57 pt. */
const GROWTH = { points: 15, most: 0.365 };
const SWELL: Feel = [24.6, 0.64];
/** Let go, it goes 4 pt under its size and comes back. */
const SHRINK: Feel = [15.8, 0.375];
/** How far it leans after the finger, how soon, and how much longer each point
 * of it makes it (it loses the same across), as on Mario's video of 31/12
 * (19:37). The finger is not seen on the videos: how far it goes and how soon
 * is from what he felt (11 and 31/12: less, it was a lot). */
const LEAN = { most: 7, reach: 90, stretch: 0.0136 };
const FOLLOW: Feel = [52, 0.9];
/** The light of the touch: even all over it, icon included, for as long as it is
 * held; once the finger moves (`slack`, pt) it dims to `moved`. On dark glass
 * it is a part of white, more on the side of the finger. On light glass it
 * makes what is seen through it this much brighter (`BRIGHT`), as the native
 * one does: a white over it hid the glass, its edge and the page behind. */
const LIGHT = { dark: { full: 0.29, moved: 0.17 }, light: { full: 1, moved: 0.6 } };
const BRIGHT = 1.36;
/** A glass with a colour of its own (the green "+") lights up in that colour, on
 * a light page and on a dark one: richer, and this much brighter. */
const VIVID = { rich: 1.45, bright: 1.55 };
const LIT = { on: 60, off: 12.1, slack: 10 };
/** Touched, the icon goes at once to this presence, and comes back with the
 * light once let go. Lit (`gain`), a white one on dark glass is whole and a
 * black one on light glass is gone, in 50 ms. */
const DIM = {
  dark: { ink: 0.37, gain: 1.63 },
  light: { ink: 0.23, gain: -0.7 },
  // The sign of the "+" is never gone: it is seen faintly through the light.
  vivid: { dark: { ink: 0.47, gain: 0 }, light: { ink: 0.23, gain: 0 } },
};
/** Two round buttons join when what is between them is less than this (pt).
 * The neck is what two arcs leave, each resting on both (their radius); it is
 * of the glass at rest: the light of the touch ends with the button. Its edge is
 * the line of the buttons, going on from one to the other. */
const NECK = { gap: 5.9, arc: 4.27, tight: 0.9, into: 1.2 };
const NECK_RIM = { dark: "rgba(255,255,255,.2)", light: "rgba(0,0,0,.18)" };
/** That glass: on a dark page, bare and over the glass of the top bar; and on a
 * light one. */
const TONE = { bare: 35, over: 47, light: 247 };

/** The other controls (Mario, 17 and 18/12): they only swell a little, and do
 * not lean, stretch or join anything. */
const CALM = { points: 3, swell: [27, 0.74], shrink: [36, 0.64] } as const;
/** A tap too short to see still swells this long (ms). */
const LEAST = 70;
/** The light of the touch on them: it dims while held (ms). */
const FLASH = { on: 52, off: 8, out: 13, hold: 520 };
/** Finger travel after which letting go no longer presses it (pt). */
const SLACK = 46;
/** A swollen control keeps this far from the edges of the screen (pt). */
const SHORE = 4;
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
// With the app's own growth (15 pt on 42): the CSS is written once.
const FADE = ROOM - SHORE / (1 + 15 / 42);

export const LIQUID_CSS = `
[data-liquid] { touch-action: manipulation; }
[data-liquid="free"] { touch-action: none; }
[data-liquid-shade], [data-liquid-light] { position: absolute; inset: 0; border-radius: inherit; pointer-events: none; opacity: 0; }
[data-liquid-shade] { box-shadow: 0 8px 26px rgba(0,0,0,.16); }
[data-liquid-light] { z-index: 2; }
[data-liquid-light="bright"] { inset: .5px; -webkit-backdrop-filter: brightness(${BRIGHT}); backdrop-filter: brightness(${BRIGHT}); }
[data-liquid-light="vivid"] { -webkit-backdrop-filter: saturate(${VIVID.rich}) brightness(${VIVID.bright}); backdrop-filter: saturate(${VIVID.rich}) brightness(${VIVID.bright}); }
[data-liquid-rim] { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
[data-liquid-neck] { position: absolute; left: 0; top: 0; width: 1px; height: 1px; overflow: visible; pointer-events: none; z-index: 4; }
[data-top-fade] { position: absolute; inset: -${ROOM}px; pointer-events: none; -webkit-mask-image: linear-gradient(to bottom, transparent ${FADE}px, rgba(0,0,0,.2) ${FADE + 12}px, #000 ${FADE + 40}px); mask-image: linear-gradient(to bottom, transparent ${FADE}px, rgba(0,0,0,.2) ${FADE + 12}px, #000 ${FADE + 40}px); }
[data-top-fade]::after { content: ""; position: absolute; inset: ${ROOM}px; border-radius: inherit; box-shadow: var(--shadow); }
[data-liquid-shade][data-top-fade] { inset: -${ROOM}px; box-shadow: none; --shadow: 0 8px 26px rgba(0,0,0,.16); }
@media (min-width: ${DESKTOP_MIN_WIDTH}px) { [data-liquid] { transition: scale .2s; } [data-liquid]:active { scale: .97; } }
`;

/** A round button beside this one, still at rest. */
type Neighbour = { x: number; y: number; radius: number; within: HTMLElement };

/** The round button beside it in its own bar: the screens kept behind have
 * theirs in the same place. */
function neighbourOf(el: HTMLElement, size: DOMRect): Neighbour | null {
  const middle = size.top + size.height / 2;
  for (let within = el.parentElement; within; within = within.parentElement) {
    // As wide as the page, it is the bar: there is nothing further out.
    const last = within.offsetWidth > window.innerWidth * 0.8;
    for (const other of within.querySelectorAll<HTMLElement>(
      '[data-liquid="free"][data-bar-side]',
    )) {
      if (other === el) continue;
      const at = other.getBoundingClientRect();
      const gap = Math.max(at.left - size.right, size.left - at.right);
      if (!at.width || gap < 0 || gap > size.width / 2) continue;
      const x = at.left + at.width / 2;
      const y = at.top + at.height / 2;
      if (Math.abs(y - middle) > 3) continue;
      return { x, y, radius: other.offsetWidth / 2, within };
    }
    if (last) break;
  }
  return null;
}

/** A round button leaning after the finger is an oval: its circle (radius `r`,
 * centre x, y) drawn by the linear part `m` of a CSS matrix. This is the circle
 * that fits it best where it is nearest to its neighbour. */
function fitting(
  m: readonly [number, number, number, number],
  r: number,
  x: number,
  y: number,
  to: Neighbour,
) {
  const [a, b, c, d] = m;
  let nx = to.x - x;
  let ny = to.y - y;
  let shape = { x, y, radius: r };
  for (let i = 0; i < 4; i++) {
    const far = Math.hypot(nx, ny) || 1;
    nx /= far;
    ny /= far;
    // The point of its edge that faces that way, and how round it is there.
    const u = a * nx + b * ny;
    const v = c * nx + d * ny;
    const reach = Math.hypot(u, v);
    const px = x + (r * (a * u + c * v)) / reach;
    const py = y + (r * (b * u + d * v)) / reach;
    const radius = (r * (a * d - b * c) ** 2) / reach ** 3;
    shape = { x: px - nx * radius, y: py - ny * radius, radius };
    nx = to.x - px;
    ny = to.y - py;
  }
  return shape;
}

const SVG = "http://www.w3.org/2000/svg";

/** The neck of glass between a swollen round button and its neighbour. */
class Neck {
  private svg = document.createElementNS(SVG, "svg");
  private fill: SVGPathElement;
  private rim: SVGPathElement;
  private origin: DOMRect;
  private shown = true;
  /** How far it goes on over the edge of the held button (pt): on a light page
   * it covers its line. */
  private back: number;

  constructor(
    private to: Neighbour,
    private dark: boolean,
  ) {
    this.svg.setAttribute("aria-hidden", "true");
    this.svg.dataset.liquidNeck = "";
    const tone = !dark
      ? TONE.light
      : to.within.closest("[data-over-glass]")
        ? TONE.over
        : TONE.bare;
    this.svg.innerHTML = `<path fill="rgb(${tone},${tone},${tone})"/><path fill="none" stroke="${dark ? NECK_RIM.dark : NECK_RIM.light}" stroke-width="${dark ? 0.6 : 0.5}"/>`;
    [this.fill, this.rim] = this.svg.querySelectorAll("path");
    this.origin = to.within.getBoundingClientRect();
    this.back = dark ? 0 : 1;
    to.within.append(this.svg);
  }

  /** How far apart they are (pt) with this button's circle there. */
  gap(x: number, y: number, radius: number) {
    return Math.hypot(this.to.x - x, this.to.y - y) - radius - this.to.radius;
  }

  draw(x: number, y: number, radius: number) {
    const { to } = this;
    const gap = this.gap(x, y, radius);
    const near = Math.max(0, gap) / NECK.gap;
    const arc = NECK.arc - NECK.tight * near ** 4;
    // From this button's centre to the other's; the arcs rest on both circles.
    const far = Math.hypot(to.x - x, to.y - y);
    const a = radius + arc;
    const b = to.radius + arc;
    const along = (a * a + far * far - b * b) / (2 * far);
    const aside = Math.sqrt(Math.max(0, a * a - along * along));
    const joined = near < 1 && aside > arc;
    if (joined !== this.shown) {
      this.shown = joined;
      this.svg.style.display = joined ? "" : "none";
    }
    if (!joined) return;
    const ux = (to.x - x) / far;
    const uy = (to.y - y) / far;
    const ox = x - this.origin.left;
    const oy = y - this.origin.top;
    /** `s` pt towards the neighbour and `t` pt aside. */
    const at = (s: number, t: number) =>
      `${(ox + ux * s - uy * t).toFixed(2)} ${(oy + uy * s + ux * t).toFixed(2)}`;
    const side = (sign: number) => {
      const from = [(along * radius) / a, (sign * aside * radius) / a] as const;
      const end = [
        far - ((far - along) * to.radius) / b,
        (sign * aside * to.radius) / b,
      ] as const;
      return [from, end] as const;
    };
    const [from, end] = side(-1);
    const [low, last] = side(1);
    const bend = `A${arc.toFixed(2)} ${arc.toFixed(2)} 0 0`;
    const over = `M${at(...from)}${bend} 0 ${at(...end)}`;
    const under = `${at(...last)}${bend} 0 ${at(...low)}`;
    // It goes on a little into the other one, over its edge: one piece. On this
    // side it ends where the button does, which is lit; on a light page it covers
    // the dark line of that edge too.
    const { back } = this;
    const round = `A${radius.toFixed(2)} ${radius.toFixed(2)} 0 0 0`;
    this.fill.setAttribute(
      "d",
      `${over}L${at(end[0] + NECK.into, end[1])}L${at(last[0] + NECK.into, last[1])}L${under}L${at(low[0] - back, low[1])}${round} ${at(from[0] - back, from[1])}Z`,
    );
    this.rim.setAttribute("d", `${over}M${under}`);
  }

  /** It is gone by then (ms), however busy the page is. */
  goes(ms: number) {
    // The compositor draws the button on its way back, and this one may be a
    // frame behind it: its line, or the page, would be seen between them.
    this.back = this.dark ? 1 : 3;
    this.svg.animate([{ opacity: 1 }, { opacity: 1, offset: 0.99 }, { opacity: 0 }], {
      duration: Math.max(1, ms),
      fill: "forwards",
    });
  }

  remove() {
    this.svg.remove();
  }
}

class Body {
  private grow = new Spring();
  private x = new Spring();
  private y = new Spring();
  private flash = new Spring();
  private glow = new Spring();
  /** How dimmed its icon is, and whether its light covers it. */
  private dim = new Spring();
  private covers: boolean;
  private shade = document.createElement("div");
  private light = document.createElement("div");
  private ink: HTMLElement | null;
  /** The line of its edge, when it is a layer over the light. */
  private rim: HTMLElement | null;
  private neck: Neck | null = null;
  private beside: Neighbour | null;
  private size: DOMRect;
  /** A round one, which answers as the native ones do. */
  private free: boolean;
  private dark: boolean;
  /** Its glass has a colour of its own. */
  private vivid: boolean;
  /** Its light brightens what is under it; otherwise it is a white over it. */
  private bright: boolean;
  private from = { x: 0, y: 0, time: 0 };
  private lean: readonly [number, number] = [0, 0];
  /** Where it last leaned to: it swings along it once let go. */
  private way: readonly [number, number] = [1, 0];
  private held = true;
  private moved = false;
  /** On its way back, played by the compositor: each frame of it, as values
   * and speeds of its springs. */
  private glide: { playing: Animation[]; frames: number[][] } | null = null;

  constructor(
    private el: HTMLElement,
    x: number,
    y: number,
  ) {
    this.size = el.getBoundingClientRect();
    this.free = LIKE_NATIVE && el.dataset.liquid === "free";
    this.dark = el.dataset.liquidDark !== undefined;
    this.vivid = this.free && el.dataset.liquidVivid !== undefined;
    this.bright = this.free && (this.vivid || !this.dark);
    this.beside =
      this.free && el.dataset.barSide ? neighbourOf(el, this.size) : null;
    this.shade.dataset.liquidShade = "";
    this.light.dataset.liquidLight = "";
    this.shade.ariaHidden = this.light.ariaHidden = "true";
    if (this.size.top < ROOF) {
      this.shade.dataset.topFade = "";
      this.shade.style.borderRadius = getComputedStyle(el).borderRadius;
    }
    el.append(this.shade, this.light);
    this.ink = el.querySelector("[data-liquid-ink]");
    this.rim = el.querySelector("[data-liquid-rim]");
    if (this.bright)
      this.light.dataset.liquidLight = this.vivid ? "vivid" : "bright";
    // The light hides the icon of a bar's button and of the "+", as in the
    // native ones; never that of an X or of a small button on a card.
    this.covers =
      el.dataset.barSide !== undefined || el.dataset.liquidCalm !== undefined;
    if (this.free && !this.covers && this.ink) this.ink.style.zIndex = "3";
    this.press(x, y);
  }

  private springs() {
    return [this.grow, this.x, this.y, this.flash, this.glow, this.dim];
  }

  press(x: number, y: number) {
    this.stopGlide();
    this.held = true;
    this.moved = false;
    this.from = { x, y, time: performance.now() };
    this.lean = [0, 0];
    if (this.free) {
      if (!this.bright) this.light.style.background = "#FFF";
      this.dim.value = this.covers ? 1 : 0;
      this.dim.velocity = 0;
      return;
    }
    const { left, top } = this.size;
    const lit = (part: number) =>
      `rgba(255,255,255,${(this.dark ? 0.26 : 0.6) * part})`;
    this.light.style.background = `radial-gradient(circle at ${x - left}px ${y - top}px, ${lit(1)} 0%, ${lit(0.8)} 45%, ${lit(0.6)} 100%)`;
  }

  move(x: number, y: number) {
    // Mario (18/12): the others do not lean after the finger.
    if (!this.free) return;
    const dx = x - this.from.x;
    const dy = y - this.from.y;
    const far = Math.hypot(dx, dy);
    if (!this.moved && far > LIT.slack) {
      this.moved = true;
      if (this.bright) return this.leanTo(dx, dy);
      const side = (part: number) => `${50 + (50 * part) / far}%`;
      this.light.style.background = `radial-gradient(circle at ${side(dx)} ${side(dy)}, #FFF, rgba(255,255,255,.65))`;
    }
    this.leanTo(dx, dy);
  }

  private leanTo(dx: number, dy: number) {
    this.lean = rubber(dx, dy, LEAN.most, LEAN.reach);
    if (Math.hypot(...this.lean) > 0.2) this.way = this.lean;
  }

  release() {
    this.held = false;
    this.lean = [0, 0];
    this.startGlide();
  }

  /** What it opens keeps the page busy: its way back is drawn beforehand, and
   * does not depend on it. */
  private startGlide() {
    const looks: ReturnType<Body["looks"]>[] = [this.looks()];
    const state = () =>
      this.springs().flatMap((s) => [s.value, s.velocity]);
    const frames = [state()];
    const now = performance.now();
    for (let t = 0; t < GLIDE.most; t += 1 / GLIDE.rate) {
      const rest = this.advance(now + t * 1000, 1 / GLIDE.rate);
      frames.push(state());
      looks.push(this.looks());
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
    if (this.rim) playing.push(play(this.rim, ({ rim }) => ({ opacity: rim })));
    const { neck } = this;
    if (neck) {
      const apart = looks.findIndex(
        ({ shape }) => neck.gap(shape.x, shape.y, shape.radius) >= NECK.gap,
      );
      neck.goes(((apart < 0 ? looks.length - 1 : apart) * 1000) / GLIDE.rate);
    }
    this.glide = { playing, frames };
  }

  /** Its springs as they are on this frame of its way back. */
  private seek(glide: NonNullable<Body["glide"]>) {
    const { frames, playing } = glide;
    const at = Math.min(
      frames.length - 1,
      (Number(playing[0].currentTime ?? 0) / 1000) * GLIDE.rate,
    );
    const from = frames[Math.floor(at)];
    const to = frames[Math.ceil(at)];
    const part = at % 1;
    const between = (i: number) => from[i] + (to[i] - from[i]) * part;
    this.springs().forEach((spring, i) => {
      spring.value = between(i * 2);
      spring.velocity = between(i * 2 + 1);
    });
  }

  /** Touched again on its way: it goes on from where it is. */
  private stopGlide() {
    const glide = this.glide;
    if (!glide) return;
    this.glide = null;
    this.seek(glide);
    this.neck?.remove();
    this.neck = null;
    this.render();
    glide.playing.forEach((animation) => animation.cancel());
  }

  /** Moves everything on. True once it is at rest. */
  private advance(time: number, elapsed: number) {
    const held = this.held || time - this.from.time < LEAST;
    const { free } = this;
    const fresh =
      held && (free ? !this.moved : time - this.from.time < FLASH.hold);
    const on = free ? LIT.on : FLASH.on;
    const fade = free ? LIT.off : held ? FLASH.off : FLASH.out;
    const swell = free ? SWELL : CALM.swell;
    const shrink = free ? SHRINK : CALM.shrink;
    inSteps(elapsed, (dt) => {
      this.grow.step(held ? 1 : 0, ...(held ? swell : shrink), dt);
      this.x.step(this.lean[0], ...(held ? FOLLOW : SHRINK), dt);
      this.y.step(this.lean[1], ...(held ? FOLLOW : SHRINK), dt);
      this.flash.step(fresh ? 1 : 0, fresh ? on : fade, 1, dt);
      this.glow.step(held ? 1 : 0, held ? on : fade, 1, dt);
      this.dim.step(fresh && this.covers ? 1 : 0, LIT.off, 1, dt);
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
    const { glide } = this;
    const rest = glide
      ? glide.playing[0].playState !== "running"
      : this.advance(time, elapsed);
    if (rest || !this.el.isConnected) {
      this.dispose();
      return false;
    }
    if (!glide) this.render();
    else if (this.neck) {
      this.seek(glide);
      this.join();
    }
    return true;
  }

  /** How it looks right now. */
  private looks() {
    const { width, height, left, top } = this.size;
    const { free } = this;
    const gain = free
      ? Math.min(GROWTH.points, GROWTH.most * Math.min(width, height))
      : Math.min(CALM.points, GROWTH.most * Math.min(width, height));
    const scale = 1 + (gain / Math.max(width, height)) * this.grow.value;
    let x = this.x.value;
    let y = this.y.value;
    const [ux, uy] = this.way;
    const pull = (x * ux + y * uy) / Math.hypot(ux, uy);
    const [a, b, c, d] = drawn(ux, uy, LEAN.stretch * pull);
    const across = (width / 2) * scale * Math.hypot(a, c);
    const down = (height / 2) * scale * Math.hypot(b, d);
    // Never past the edge of the screen: the status bar would cut it.
    const inside = (at: number, reach: number, centre: number, end: number) => {
      const low = reach + SHORE - centre;
      const high = end - SHORE - reach - centre;
      return low > high ? at : Math.min(high, Math.max(low, at));
    };
    if (width < window.innerWidth * 0.6) {
      x = inside(x, across, left + width / 2, window.innerWidth);
      y = inside(y, down, top + height / 2, window.innerHeight);
    }
    const glow = Math.min(1, Math.max(0, this.glow.value));
    const flash = Math.min(1, Math.max(0, this.flash.value));
    const lit = this.bright ? LIGHT.light : LIGHT.dark;
    const light = free
      ? lit.moved * glow + (lit.full - lit.moved) * flash
      : Math.max(flash, glow * 0.3);
    const centre = { x: left + width / 2 + x, y: top + height / 2 + y };
    return {
      transform: `matrix(${a * scale},${b * scale},${c * scale},${d * scale},${x},${y})`,
      // The native ones cast the same shadow, held or not.
      shade: free ? 0 : glow,
      light,
      ink: free ? this.icon(flash) : 1 - flash * 0.3,
      // The line does not get heavier as it swells.
      rim: Math.min(1, 1 / scale),
      shape: this.beside
        ? fitting(
            [a, b, c, d],
            (width / 2) * scale,
            centre.x,
            centre.y,
            this.beside,
          )
        : { ...centre, radius: (width / 2) * scale },
    };
  }

  /** The presence of its icon, under the light. */
  private icon(flash: number) {
    const kinds = this.vivid ? DIM.vivid : DIM;
    const { ink, gain } = this.dark ? kinds.dark : kinds.light;
    const dim = Math.min(1, Math.max(0, this.dim.value));
    const left = 1 - (1 - ink) * dim;
    // Dimmed only: an icon the light does not cover is never touched by it.
    return Math.min(1, left * (1 + gain * flash * (this.dark ? 1 : dim)));
  }

  private render() {
    const { transform, shade, light, ink, rim } = this.looks();
    this.el.style.transform = transform;
    this.shade.style.opacity = `${shade}`;
    this.light.style.opacity = `${light}`;
    if (this.ink) this.ink.style.opacity = `${ink}`;
    if (this.rim) this.rim.style.opacity = `${rim}`;
    this.join();
  }

  /** Near enough, it and its neighbour are one piece of glass. */
  private join() {
    if (!this.beside) return;
    const { shape } = this.looks();
    this.neck ??= new Neck(this.beside, this.dark);
    this.neck.draw(shape.x, shape.y, shape.radius);
  }

  dispose() {
    this.glide?.playing.forEach((animation) => animation.cancel());
    this.shade.remove();
    this.light.remove();
    this.neck?.remove();
    this.neck = null;
    this.el.style.transform = "";
    if (this.ink) this.ink.style.opacity = this.ink.style.zIndex = "";
    if (this.rim) this.rim.style.opacity = "";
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
