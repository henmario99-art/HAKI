// Web only. A menu as liquid: the button swells into it, a finger pulls it out
// of shape, and it flows back into the button, which comes back as a drop that
// swallows it. Every number was measured frame by frame on Mario's iPhone
// videos (31/12): five openings, five closings and six pulls of the native
// menu. Outside React: nothing renders while it moves.
import { Spring, inSteps, rubber, sprung, type Feel } from "./liquid-spring";
import { menuGlass } from "./menu-glass.web";

/** Room around the menu for its shadow and for being pulled (pt). */
const MARGIN = 58;
/** It keeps this far from the top of the screen (pt). */
const EDGE = 4;

/** The button and the menu of the video: their middles and sizes, in its own
 * points. Ours are a little larger. */
const SEEN = {
  button: { x: 37.55, y: 62.55, size: 41.1 },
  menu: { x: 132.2, y: 89.7, width: 229, height: 96.4 },
};
const POINT = 1.02;

/** A spring's curve: from, points per second, to, speed, damping. */
type Curve = readonly [number, number, number, number, number];
interface Law {
  x: Curve;
  y: Curve;
  width: Curve;
  height: Curve;
}
/** Opening. It starts this long after it leaves the button's shape (s). */
const OPEN: Law & { from: number } = {
  from: 0.016,
  x: [51.4, 508, 132.2, 17.68, 0.76],
  y: [60.2, 976, 89.7, 16.32, 0.66],
  width: [35.1, 1405, 229, 16.3, 0.8],
  height: [33.4, 1015, 96.4, 35.11, 0.71],
};
/** Until then it is here, and joins that law in this time (s). */
const BORN = { x: 45.9, y: 66.4, joins: 0.005 };
/** Closing. Where it heads is never seen: the button swallows it before, in
 * `gone` (from, to; s). */
const CLOSE: Law & { gone: readonly [number, number] } = {
  gone: [0.225, 0.275],
  x: [129.3, -207, 55.7, 11.5, 0.48],
  y: [96.1, 622, 70.1, 16.9, 0.57],
  width: [222.8, -637, 58.8, 10.8, 0.47],
  height: [96.5, 249, 59.2, 12.6, 0.05],
};
/** The button coming back, from `from` (s): where, how big, and how far from
 * the menu they melt into each other (pt). */
const DROP = {
  from: 0.15,
  x: [44.8, -93, 37.55, 13.5, 0.82] as Curve,
  y: [59, -30, 62.55, 12.9, 0.78] as Curve,
  /** Before that it is inside the menu, going at this speed (pt/s). */
  drift: { x: -180, y: -150 },
  radius: [
    [0.1, 0.117, 0.133, 0.15, 0.167, 0.183, 0.2, 0.217, 0.233, 0.25, 0.267, 0.283, 0.3, 0.45],
    [0, 5, 8, 10, 12.3, 15.2, 16.6, 17.6, 18.5, 19, 19.4, 19.7, 19.9, 20.55],
  ],
  join: [
    [0.15, 0.167, 0.183, 0.2, 0.217, 0.233],
    [16.5, 12, 8.6, 7.7, 6.4, 4],
  ],
} as const;
/** It is the button again (s), and turns into the real one in this time. */
const BACK = { at: 0.45, melt: 0.1 };
/** The native one is still settling then, a point away. This one is in place, or
 * its icon would be seen twice: it hurries from here on (s). */
const HURRY = 0.3;
/** A menu that opened beside its button does not go back into it (s). */
const BESIDE = { gone: 0.16 };

/** Its shadow. It is born wide and strong, all at once, and gets to the one it
 * rests with in `settles`; closing, it is the first thing to go (s). */
const SHADE = { settles: 0.055, goes: 0.025 };
/** The shade inside its edge comes after the glass itself (s). */
const INNER = 0.03;

/** Its corners: how far they reach (pt) and how square they are (2 = an
 * ellipse). At rest, and as it moves. */
const CORNER = { rest: 41.6, most: 72, square: 3 };

/** The rows as they come: when (s), how large, how blurred (pt), how present
 * and how far behind the glass (pt). They are born small, up where the button
 * is, and come down growing, with a bounce of their own. */
const COMING = {
  at: [0.033, 0.05, 0.066, 0.083, 0.1, 0.116, 0.133, 0.15, 0.166, 0.183, 0.2, 0.216, 0.233, 0.25, 0.283, 0.316, 0.36, 0.42],
  zoom: [0.36, 0.5, 0.74, 1, 1.11, 1.16, 1.19, 1.21, 1.2, 1.17, 1.125, 1.11, 1.085, 1.07, 1.04, 1.02, 1, 1],
  blur: [2, 2.2, 2.7, 3.2, 3, 2.6, 2.3, 1.8, 1.3, 0.9, 0.55, 0.35, 0.15, 0, 0, 0, 0, 0],
  ink: [0, 0.13, 0.3, 0.48, 0.6, 0.7, 0.87, 0.92, 0.92, 0.92, 0.92, 0.94, 0.96, 1, 1, 1, 1, 1],
  late: [-22, -23, -25, -26.3, -22.5, -18, -12.8, -8.2, -4.2, -1.5, 0.4, 1, 1.5, 1.6, 1.5, 1.3, 0.6, 0],
} as const;
/** And as they go. */
const GOING = {
  at: [0, 0.017, 0.033, 0.05, 0.067, 0.083, 0.1, 0.117],
  zoom: [1.07, 1.2, 1.34, 1.39, 1.4, 1.35, 1.3, 1.3],
  blur: [0.1, 0.9, 1.6, 2.1, 2.6, 2.6, 2.6, 2.6],
  ink: [0.82, 0.47, 0.27, 0.16, 0.1, 0.05, 0.02, 0],
} as const;
/** The button's icon: it goes where it was, and comes back with the drop. */
const ICON = {
  going: { at: [0, 0.016, 0.033, 0.05, 0.1], ink: [0.88, 0.55, 0.34, 0.26, 0], blur: [0, 0.8, 1.6, 2.4, 4] },
  coming: {
    at: [0.115, 0.133, 0.15, 0.167, 0.19, 0.217, 0.233, 0.25, 0.28, 0.33],
    ink: [0, 0.45, 0.5, 0.56, 0.63, 0.74, 0.81, 0.9, 1, 1],
    blur: [3, 2.2, 1.5, 1.1, 0.75, 0.55, 0.4, 0.15, 0, 0],
    zoom: [0.87, 0.88, 0.89, 0.9, 0.93, 0.95, 0.955, 0.965, 0.98, 1],
  },
} as const;

/** Pulled by a finger, the side it hangs from stays put: how far it goes at
 * most, how soon, how much longer it gets per point, and how much of a pull to
 * a side moves it. */
const PULL = { most: 21, reach: 90, down: 0.0061, aside: 0.0014, slide: 0.35 };
const FOLLOW: Feel = [30, 0.9];
const RETURN: Feel = [11, 0.53];
/** The light of the finger on the button, that stays behind in the glass: how
 * strong, for how long (s), and how far inside the glass it keeps (pt). */
const EMBER = { light: 0.24, lasts: 0.065, inside: 12 };
/** On a light page it makes the glass this much brighter, and is gone at once
 * (s): the light of a button (liquid-press.web.ts), which is white by then. */
const FLARE = { light: 0.36, lasts: 0.006 };
/** It lights up while a finger is on it. */
const LIT = { on: [45, 1] as Feel, off: [15, 1] as Feel };

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
interface MenuParts {
  /** Where the rows are laid out: the open menu. */
  rows: HTMLElement;
  /** What the glass is drawn on goes in here, under the rows. */
  stage: HTMLElement;
  button: HTMLElement;
  /** A copy of the button's icon, over the glass. */
  icon: HTMLElement | null;
  /** How much of it was left under the finger, as the menu opened. */
  iconSeen: number;
  /** It is over the button: the real one shows through as it melts. */
  onArrive: () => void;
}

const centre = (box: Box) => ({
  x: box.left + box.width / 2,
  y: box.top + box.height / 2,
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (v: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** What a table says at `t`. */
function read(at: readonly number[], values: readonly number[], t: number) {
  let i = 0;
  while (i < at.length - 1 && at[i + 1] <= t) i++;
  if (t <= at[0] || i === at.length - 1) return values[i];
  return mix(values[i], values[i + 1], (t - at[i]) / (at[i + 1] - at[i]));
}

/** How much of the way from the button to the menu its size is, and how far
 * its middle is from where that size alone would put it (pt). */
interface Way {
  wide: number;
  tall: number;
  slide: number;
  drop: number;
}
function follow(law: Law, t: number): Way {
  const { button, menu } = SEEN;
  const wide =
    (sprung(t, law.width) - button.size) / (menu.width - button.size);
  const tall =
    (sprung(t, law.height) - button.size) / (menu.height - button.size);
  return {
    wide,
    tall,
    slide: (sprung(t, law.x) - mix(button.x, menu.x, wide)) * POINT,
    drop: (sprung(t, law.y) - mix(button.y, menu.y, tall)) * POINT,
  };
}
/** From `a` to `b`: before `a`, by the points of the video, as it does not
 * shrink more for being about to grow more. */
function between(a: number, b: number, t: number, seen: number) {
  if (t >= 0) return mix(a, b, t);
  return a + Math.sign(b - a) * Math.min(Math.abs(b - a), seen * POINT) * t;
}

export class MenuMotion {
  private px = new Spring(0);
  private py = new Spring(0);
  private lit = new Spring(0);
  private lean: readonly [number, number] = [0, 0];
  private finger = { x: 0, y: 0, on: false };
  private area: Box;
  private home: Box;
  /** It hangs from its left or its right, and opens down or up. */
  private side: number;
  private down: number;
  private frame = 0;
  private last = 0;
  /** Seconds since it began to open, or to close. */
  private age = 0;
  private closing = false;
  /** Where it was, and how it looked, as it began to close. */
  private way: Way = { wide: 0, tall: 0, slide: 0, drop: 0 };
  private left: Way | null = null;
  private corner = CORNER.most;
  private square = 2;
  private ink = 0;
  private iconInk = 1;
  private shade = 0;
  private was = { corner: 0, square: 0, ink: 1, iconInk: 0, shade: 1 };
  private arrived = false;
  private then: (() => void) | null = null;
  /** The rows are the page's own again, not a picture. */
  private real = false;
  private readonly glass = menuGlass();
  private readonly drawn: boolean;

  constructor(
    private parts: MenuParts,
    private from: Box,
    /** The button at rest: where it flows back to. */
    private back: Box,
    /** It grows out of the button itself, not from beside it. */
    private morphs: boolean,
    background: string,
    private dark: boolean,
  ) {
    const { rows, stage, button } = parts;
    const r = rows.getBoundingClientRect();
    this.home = { left: r.left, top: r.top, width: r.width, height: r.height };
    this.side = centre(this.home).x < centre(back).x ? -1 : 1;
    this.down = centre(this.home).y < centre(back).y ? -1 : 1;
    const left = Math.min(r.left, from.left) - MARGIN;
    const top = Math.min(r.top, from.top) - MARGIN;
    this.area = {
      left,
      top,
      width: Math.max(r.right, from.left + from.width) + MARGIN - left,
      height: Math.max(r.bottom, from.top + from.height) + MARGIN - top,
    };
    this.drawn = this.glass.capture(
      this.area,
      button,
      stage,
      rows,
      background,
      dark,
    );
    const { canvas } = this.glass;
    canvas.style.cssText = `position:absolute;left:${left}px;top:${top}px;width:${this.area.width}px;height:${this.area.height}px;pointer-events:none`;
    if (this.drawn) stage.prepend(canvas);
    else rows.dataset.plain = "";
    // At once: the button is hidden by now, and the page would be seen bare.
    this.render();
    this.run();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.glass.canvas.remove();
  }

  /** A finger pulls from where it took the menu. */
  pull(x: number, y: number) {
    this.lean = rubber(x, y, PULL.most, PULL.reach);
    this.run();
  }
  /** A finger is on it, here. */
  light(x: number, y: number) {
    this.finger = { x, y, on: true };
    this.run();
  }
  letGo() {
    this.lean = [0, 0];
    this.finger.on = false;
    this.run();
  }

  close(then: () => void) {
    if (this.closing) return;
    this.closing = true;
    this.then = then;
    this.age = 0;
    this.left = this.way;
    this.was = {
      corner: this.corner,
      square: this.square,
      ink: this.real ? 1 : this.ink,
      iconInk: this.iconInk,
      shade: this.shade,
    };
    // From the page's own rows back to their picture.
    this.real = false;
    this.letGo();
  }

  private run() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    const time = performance.now();
    const elapsed = Math.min(34, Math.max(1, time - this.last)) / 1000;
    this.last = time;
    this.age += elapsed;
    const pulled = this.lean[0] !== 0 || this.lean[1] !== 0;
    const feel = pulled ? FOLLOW : RETURN;
    const lit = this.finger.on ? 1 : 0;
    inSteps(elapsed, (dt) => {
      this.px.step(this.lean[0], ...feel, dt);
      this.py.step(this.lean[1], ...feel, dt);
      this.lit.step(lit, ...(lit ? LIT.on : LIT.off), dt);
    });
    this.move();
    this.render();
    const calm =
      this.px.near(this.lean[0], 0.05) &&
      this.py.near(this.lean[1], 0.05) &&
      this.lit.near(lit, 0.01);
    if (!this.closing) {
      if (this.age < 0.75 || !calm) this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (this.morphs && this.age >= BACK.at && !this.arrived) {
      this.arrived = true;
      this.parts.onArrive();
    }
    if (this.age < (this.morphs ? BACK.at + BACK.melt : BESIDE.gone)) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const { then } = this;
    this.dispose();
    then?.();
  };

  private move() {
    const { age, left } = this;
    if (!left) {
      const since = Math.max(0, age - OPEN.from);
      this.way = follow(OPEN, since);
      const born = Math.exp(-since / BORN.joins) * POINT;
      this.way.slide += (BORN.x - OPEN.x[0]) * born;
      this.way.drop += (BORN.y - OPEN.y[0]) * born;
      const soft = 1 - smooth(age, 0.19, 0.4);
      this.corner = mix(CORNER.rest, CORNER.most, soft);
      this.square =
        1.95 +
        0.4 * smooth(age, 0, 0.13) +
        (CORNER.square - 2.35) * smooth(age, 0.23, 0.31);
      return;
    }
    // Closed before it was whole, it goes back from there.
    const start = follow(CLOSE, 0);
    const now = follow(CLOSE, age);
    const near = Math.exp(-age / 0.008);
    const far = Math.exp(-age / 0.02);
    const part = (from: number, seen: number, at: number) => {
      const share = Math.min(1, Math.max(0, from / seen));
      return at * share + (from - seen * share) * near;
    };
    this.way = {
      wide: part(left.wide, start.wide, now.wide),
      tall: part(left.tall, start.tall, now.tall),
      slide: now.slide + (left.slide - start.slide) * far,
      drop: now.drop + (left.drop - start.drop) * far,
    };
    const soft = smooth(age, 0, 0.035);
    this.corner = mix(this.was.corner, CORNER.most, soft);
    this.square = mix(
      this.was.square,
      2.45 - 0.45 * smooth(age, 0.06, 0.185),
      smooth(age, 0, 0.045),
    );
  }

  private render() {
    const { rows, icon } = this.parts;
    const { home, back, way, closing, age, morphs, area } = this;
    const { button, menu } = SEEN;
    const small = centre(back);
    const middle = centre(home);
    // As the finger left the button: swollen, for an instant.
    const swollen = closing ? 0 : Math.exp(-age / 0.01);
    let width =
      between(back.width, home.width, way.wide, menu.width - button.size) +
      (this.from.width - back.width) * swollen;
    let height =
      between(back.height, home.height, way.tall, menu.height - button.size) +
      (this.from.height - back.height) * swollen;
    const { side, down } = this;
    let x =
      between(small.x, middle.x, way.wide, menu.x - button.x) +
      side * way.slide;
    let y =
      between(small.y, middle.y, way.tall, menu.y - button.y) + down * way.drop;

    // The button coming back out of it.
    const t = age - DROP.from;
    const early = Math.min(0, t);
    const off = 1 - smooth(age, HURRY, BACK.at);
    const drop =
      closing && morphs
        ? {
            x:
              small.x +
              side *
                POINT *
                off *
                (sprung(Math.max(0, t), DROP.x) +
                  DROP.drift.x * early -
                  button.x),
            y:
              small.y +
              POINT *
                off *
                (sprung(Math.max(0, t), DROP.y) +
                  DROP.drift.y * early -
                  button.y),
            radius:
              read(...DROP.radius, age) * (back.width / 2 / (button.size / 2)),
          }
        : null;
    if (drop) {
      const gone = smooth(age, ...CLOSE.gone);
      x = mix(x, drop.x, gone);
      y = mix(y, drop.y, gone);
      width = mix(width, 0, gone);
      height = mix(height, 0, gone);
    }

    // Pulled, it gets longer and thinner without changing its area.
    const [px, py] = [this.px.value, this.py.value];
    const longer = Math.exp(
      (PULL.down * -py * down + PULL.aside * Math.abs(px)) / POINT,
    );
    const matrix = [longer, 0, 0, 1 / longer] as const;
    x += px * PULL.slide + (side * (longer - 1) * width) / 2;
    y += py;
    // However far it is pulled, the top of the screen never cuts it.
    y = Math.max(y, Math.min(back.top, EDGE) + height / longer / 2);

    const table = closing ? GOING : COMING;
    const ink = read(table.at, table.ink, age) * (closing ? this.was.ink : 1);
    this.ink = ink;
    // Taller than the one of the video, its rows spread as much as there.
    const spread = Math.min(1, (menu.height * POINT) / home.height);
    const larger = read(table.at, table.zoom, age) - 1;
    const zoom = 1 + larger * (larger > 0 ? spread : 1);
    const late = closing ? 0 : read(COMING.at, COMING.late, age) * down;
    // A picture until it is sharp and in place.
    if (!closing && age > 0.36) this.real = true;
    const fade =
      closing && !morphs ? Math.max(0, 1 - age / BESIDE.gone) : 1;
    const melt = closing
      ? smooth(age, BACK.at, BACK.at + BACK.melt)
      : 0;
    const alpha = closing
      ? morphs
        ? 1 - melt
        : fade
      : morphs
        ? 1
        : Math.min(1, age / 0.07);
    // What is left of the button goes along with the glass.
    const inside = EMBER.inside;
    const spot = {
      x:
        side > 0
          ? Math.max(small.x, x - width / 2 + inside)
          : Math.min(small.x, x + width / 2 - inside),
      y: down > 0 ? Math.max(small.y, y - height / 2 + inside) : small.y,
    };
    const since = Math.max(0, age - OPEN.from);
    const shade = morphs ? 1 - Math.exp(-since / SHADE.settles) : 1;
    if (!closing) this.shade = shade;
    if (this.drawn)
      this.glass.draw({
        x: x - area.left,
        y: y - area.top,
        width: Math.max(0, width),
        height: Math.max(0, height),
        corner: [
          Math.min(width / 2, this.corner),
          Math.min(height / 2, this.corner),
        ],
        square: this.square,
        matrix,
        drop: drop && {
          x: drop.x - area.left,
          y: drop.y - area.top,
          radius: drop.radius,
          join: read(...DROP.join, age) * POINT,
        },
        inkX: x - area.left,
        inkY: y + late - area.top,
        zoom,
        // As seen on the screen, however large they are.
        blur: read(table.at, table.blur, age) / zoom,
        ink: this.real ? 0 : ink,
        // Its edge bends the rows too, until they are in place.
        inkBend: closing ? 0 : 1 - smooth(age, 0.17, 0.27),
        bend: closing
          ? mix(1, 0.3, smooth(age, 0, 0.05))
          : mix(0.2, 1.25, smooth(age, 0.05, 0.13)) - 0.3 * smooth(age, 0.28, 0.5),
        // While it takes shape the page behind melts more than at rest (pt).
        melt: closing ? 0 : 2 * (smooth(age, 0.1, 0.17) - smooth(age, 0.28, 0.5)),
        ember: {
          x: spot.x - area.left,
          y: spot.y - area.top,
          // On a light page all of it is lit, swollen as it is.
          radius: this.dark ? back.width / 2 : this.from.width / 2 + 4,
          light:
            closing || !morphs
              ? 0
              : this.dark
                ? EMBER.light * Math.exp(-age / EMBER.lasts)
                : FLARE.light *
                  (1 - this.parts.iconSeen) *
                  Math.exp(-age / FLARE.lasts),
        },
        frost: closing
          ? mix(1, 0.35, smooth(age, 0, 0.03))
          : mix(0.7, 1, smooth(age, 0.05, 0.17)),
        // As it lets go the glass thins, and the page shows more through it.
        thin: closing ? smooth(age, 0, 0.025) - smooth(age, 0.09, 0.15) : 0,
        shade: closing ? this.was.shade * Math.exp(-age / SHADE.goes) : shade,
        halo: closing ? 0 : 1 - shade,
        inner: closing ? 1 : 1 - Math.exp(-since / INNER),
        touch: {
          x: this.finger.x - area.left,
          y: this.finger.y - area.top,
          lit: Math.min(1, Math.max(0, this.lit.value)),
        },
        alpha,
      });
    const [tx, ty] = [x - middle.x, y + late - middle.y];
    rows.style.transform = this.drawn
      ? `matrix(${matrix.join(",")},${tx},${ty})`
      : "";
    rows.style.opacity = this.drawn
      ? this.real
        ? "1"
        : "0"
      : `${closing ? fade * ink : alpha}`;
    if (icon) this.renderIcon(icon, drop ?? spot);
  }

  private renderIcon(icon: HTMLElement, at: { x: number; y: number }) {
    const { age } = this;
    const laid = centre(this.back);
    let ink: number, blur: number;
    let zoom = 1;
    if (this.closing) {
      const { coming } = ICON;
      ink = Math.max(
        read(coming.at, coming.ink, age),
        this.was.iconInk * Math.exp(-age / 0.03),
      );
      blur = read(coming.at, coming.blur, age);
      zoom = read(coming.at, coming.zoom, age);
    } else {
      ink = read(ICON.going.at, ICON.going.ink, age);
      // On a light page the light of the finger had already covered it.
      if (!this.dark)
        ink *= Math.max(0, 1 - (1 - this.parts.iconSeen) * (1 + FLARE.light));
      blur = read(ICON.going.at, ICON.going.blur, age);
    }
    this.iconInk = ink;
    icon.style.opacity = `${ink}`;
    icon.style.filter = blur > 0.05 ? `blur(${blur}px)` : "";
    icon.style.transform = `translate(${at.x - laid.x}px,${at.y - laid.y}px) scale(${zoom})`;
  }
}
