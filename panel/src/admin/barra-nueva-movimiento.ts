// How the bubble of the new bar moves (barra-nueva.web.tsx). No DOM in here:
// fingers and seconds go in, a pose comes out. Every number was fitted by least
// squares on Mario's videos of the native bar, 60 frames a second ("LQ
// REFERENCIA"); points of a 390 pt wide phone.
import { Spring, inSteps, type Feel } from "./liquid-spring";

export type Rect = { x: number; y: number; hx: number; hy: number };
export type Plan = {
  /** Size of the bar at rest, and how much larger than on a 390 pt phone. */
  width: number;
  height: number;
  scale: number;
  /** Of each tab: the middle, and the width of the capsule at rest on it. */
  centres: number[];
  widths: number[];
  bounds: [number, number][];
  /** From the top of the bar: the middle of the icons, and where names begin. */
  icon: { middle: number; foot: number };
  /** The middle of what the bubble enlarges on each tab and how far that
   * reaches, where it is not simply the tab. */
  faces?: [number, number][];
};

/** Laid out like the native bar: tabs that share it evenly, their capsules
 * overlapping one another by 7.5 pt, 3.4 pt from the ends. Read on Mario's own
 * app with the native bar (31/12): 75.4 pt each on a 390 pt phone, `Inventario`
 * too. Only a name that does not fit (`labels`, its width in pt at scale 1)
 * makes its own wider: 39 pt more than it, as in WhatsApp. */
const TAB = { laps: 7.46, around: 16, wider: 39 };
export function planOf(
  width: number,
  height: number,
  scale: number,
  labels: number[],
  icon: Plan["icon"],
): Plan {
  const even =
    (width - 6.8 * scale + TAB.laps * scale * (labels.length - 1)) / labels.length;
  const widths = labels.map((label) =>
    (label + TAB.around) * scale > even ? (label + TAB.wider) * scale : even,
  );
  const inside = width - 6.8 * scale;
  const total = widths.reduce((sum, w) => sum + w, 0);
  const over = (total - inside) / (widths.length - 1);
  let left = 3.4 * scale;
  const centres = widths.map((w) => {
    const middle = left + w / 2;
    left += w - over;
    return middle;
  });
  const between = (i: number) => (centres[i] + centres[i + 1]) / 2;
  const bounds = centres.map((_, i): [number, number] => [
    i ? between(i - 1) : 0,
    i < centres.length - 1 ? between(i) : width,
  ]);
  return { width, height, scale, centres, widths, bounds, icon };
}
/** All of it from the top left corner of the bar at rest. */
export type Pose = {
  bar: Rect;
  drop: Rect;
  /** The bubble is a capsule drawn out whole by this much each way. */
  stretch: { x: number; y: number };
  /** 0 = grey capsule at rest, 1 = clear glass. */
  lift: number;
  /** 0…1: how much the touch lights the bar up. */
  glow: number;
  /** The icon of this tab is this many times as large as the rest of it. */
  tab: number;
  pop: number;
};

/** The capsule at rest. Held, it is as much larger as the bar, and then by this
 * each way, and wider still by that `part` of its width: about 1.24 times as
 * wide in all, on any tab. And it rises a little. */
export const CAPSULE = { height: 48.8, wider: 6.56, part: 0.129, taller: 17.7, higher: 0.2 };
/** Tied to the finger: 44 ms behind it. */
const HELD: Feel = [40, 0.88];
/** On its own way to a tab. */
const TRAVEL: Feel = [22.3, 1.2];
/** It takes the width of another tab quickly under a finger that runs, and
 * slowly on its own way there. */
const WIDTH: Feel = [27.7, 1.1];
const WIDTH_SENT: Feel = [7.93, 0.412];
/** The bubble swells and settles without a bounce; the bar bounces both ways. */
const SWELL: Feel = [20.6, 1.24];
const SETTLE: Feel = [27.1, 1.09];
const BAR_SWELL: Feel = [20.3, 0.65];
const BAR_SETTLE: Feel = [17.7, 0.61];
/** The grey clears at once and clouds over more slowly. */
const CLEAR: Feel = [21, 1];
const CLOUD: Feel = [19.3, 1];
/** The touch lights the bar up at once; the light goes out slowly. */
const LIGHT: Feel = [32, 1];
const DIM: Feel = [14, 1];
/** It clouds over once it is this near its tab (pt), and no sooner than this
 * after the touch (ms). */
const FLIGHT = { least: 215, near: 37.7 };
/** Drawn out by the finger's pull (pt/ms, never above `most`): its speed less
 * its usual speed of late, so it gives while it speeds up and springs back as
 * it stops. */
const PULL = { most: 1.86, speed: 9.04, damping: 0.538, slow: 2.87, gain: 0.705 };
/** It gives slowly and springs back twice as fast: what changes while it is let
 * go, as many times as much. `down`, for a pull that would make it taller. */
const BACK = { speed: 2.29, damping: 1.17, slow: 2.39, down: 0.524 };
/** Sent to a tab by a touch, by how its speed changes: flat as it sets off,
 * tall as it brakes. Let go, it keeps the shape it was taking until it is
 * there: a quick tap arrives flat, a longer one tall. Next door it hardly gives:
 * its speed counts for less the nearer it is to `shy` (pt/ms). */
const SENT = { gain: 4, slow: 40, shy: 0.251 };
/** Chosen without a finger it goes like a tap this long (ms). */
const TAP = 50;
/** Tapped, not dragged to (`still`, pt), the icon of a tab jumps by itself: `by`
 * this part of its size for this long (ms), while its name does not. */
const POP = { by: 0.126, lasts: 229, still: 10 };
const POP_OUT: Feel = [74, 1.3];
const POP_BACK: Feel = [28.8, 0.74];
/** Lower by `flat` at most, taller by `tall`. Lower, it gets longer by about half
 * of that (1 would keep it the same size); taller, shorter by a little more than
 * all of it. While it runs it is shorter still, by `runs` for each pt/ms. */
const SHAPE = { flat: 0.313, tall: 0.45, longer: 0.513, shorter: 1.23, runs: 0.0344 };
/** Its front end stays where it is as it gets shorter, and it is the back that
 * gives; as it gets longer both do. It has a new front after
 * about this way (pt) in the other direction. */
const FRONT = { shorter: 0.834, longer: 0.325, turn: 11.4 };
/** The whole bar: how much it swells, and how it goes after the finger, to the
 * sides and up or down alike: `follows` of its way at first, less and less, and
 * never past `most` points. With the finger at the top of the screen it is 6 pt
 * up. For each point it goes it is drawn out that way and gets thinner across:
 * up or down, `reach` taller (half as much once it has gone `eases` points) and
 * `thins` narrower; to the sides, `spreads` wider and `flattens` lower. Read on
 * its icons and its outline in Mario's videos; pulled all the way up (31/12),
 * 334 x 66 pt. */
const BAR = {
  wider: 0.0378,
  taller: 0.0313,
  follows: 0.0142,
  most: 6.7,
  reach: 0.026,
  eases: 10.5,
  thins: 0.0156,
  spreads: 0.0025,
  flattens: 0.001,
};
const BAR_FOLLOW: Feel = [30, 0.75];
/** Past the last tab the bubble gives this much (pt), harder and harder: a wall,
 * however far the finger goes. Its outer end never crosses it, not even drawn
 * out by a quick finger; it is the inner end that gives. */
const EDGE = { most: 3, reach: 25 };

const clamp = (v: number, low: number, high: number) =>
  Math.min(high, Math.max(low, v));
/** Straight for small amounts, never past either end. */
const bound = (v: number, most: number, least: number) =>
  v > 0 ? most * Math.tanh(v / most) : least * Math.tanh(v / least);

export class Movimiento {
  /** On its way to a tab, and how far the finger has taken it from there: the
   * bubble is at the sum of both. */
  private way = new Spring();
  private drag = new Spring();
  private width = new Spring();
  private lift = new Spring();
  /** The bubble grows while it is glass; the bar, while it is touched. */
  private swell = new Spring();
  private barSwell = new Spring();
  private glow = new Spring();
  /** How much it is drawn out, and what for; `pulled` and `sent` are its usual
   * speeds of late, with the finger and on its own (pt/ms). */
  private pull = new Spring();
  private draws = 0;
  private pulled = 0;
  private sent = 0;
  /** How fast it runs now (pt/ms, never above `PULL.most`). */
  private runs = 0;
  /** Where its front is: -1 left, 1 right. */
  private front = 0;
  private barX = new Spring();
  private barY = new Spring();
  private finger: {
    x: number;
    y: number;
    fromX: number;
    fromY: number;
    /** Where the bubble goes while the finger is where it landed. */
    home: number;
  } | null = null;
  /** Milliseconds of its own clock; until then it stays glass. */
  private time = 0;
  private until = 0;
  /** On its own way: touched elsewhere, or let go. */
  private alone = true;
  /** Until then it answers to its speed with no finger on it. */
  private gives = 0;
  /** The jump of the icon just tapped, and until when. */
  private pop = new Spring();
  private pops = 0;
  /** Less motion: the grey capsule alone, straight to its place. */
  still = false;

  constructor(
    private plan: Plan,
    private selected: number,
  ) {
    this.rest();
  }

  /** Straight to its tab, nothing moving. */
  rest() {
    this.finger = null;
    this.way.set(this.plan.centres[this.selected]);
    this.width.set(this.plan.widths[this.selected]);
    for (const s of [
      this.drag,
      this.lift,
      this.swell,
      this.barSwell,
      this.glow,
      this.pull,
      this.pop,
      this.barX,
      this.barY,
    ])
      s.set(0);
    this.draws = 0;
    this.pulled = 0;
    this.sent = 0;
    this.runs = 0;
  }
  setPlan(plan: Plan) {
    const same =
      plan.width === this.plan.width && plan.height === this.plan.height;
    this.plan = plan;
    if (!same) this.rest();
  }
  private get at() {
    return this.way.value + this.drag.value;
  }
  get held() {
    return !!this.finger;
  }
  get tab() {
    return this.selected;
  }

  nearest(x: number) {
    const { bounds } = this.plan;
    const i = bounds.findIndex(([, right]) => x < right);
    return i < 0 ? bounds.length - 1 : i;
  }
  /** Chosen without a finger: the keyboard, a reader, the app. */
  go(tab: number) {
    if (tab === this.selected) return;
    this.selected = tab;
    if (this.still) this.rest();
    else if (!this.finger) {
      this.until = this.time + FLIGHT.least;
      this.gives = this.time + TAP;
      this.jump();
    }
  }
  down(x: number, y: number) {
    const { centres } = this.plan;
    const own = Math.abs(x - this.at) < this.width.value / 2;
    const under = this.still
      ? centres[this.nearest(x)]
      : clamp(x, centres[0], centres[centres.length - 1]);
    this.join();
    this.finger = {
      x,
      y,
      fromX: x,
      fromY: y,
      // Taken by any point of it, the bubble does not jump under the finger;
      // touched elsewhere it goes there, and to its tab when it is let go.
      home: own ? this.at : under,
    };
    this.alone = !own;
    this.until = this.time + FLIGHT.least;
  }
  /** What the finger did becomes part of the way, speed and all. */
  private join() {
    this.way.value += this.drag.value;
    this.way.velocity += this.drag.velocity;
    this.drag.set(0);
  }
  move(x: number, y: number) {
    if (!this.finger) return;
    this.finger.x = x;
    this.finger.y = y;
  }
  /** Let go: the tab under the finger, or the same one if it was cancelled. */
  up(cancelled = false) {
    if (!this.finger) return this.selected;
    const { x, fromX } = this.finger;
    if (!cancelled) this.selected = this.nearest(x);
    if (!cancelled && this.alone && Math.abs(x - fromX) < POP.still) this.jump();
    this.finger = null;
    this.alone = true;
    this.join();
    if (this.still) this.rest();
    return this.selected;
  }

  private jump() {
    this.pop.set(0);
    this.pops = this.time + POP.lasts;
  }

  /** Moves on; true while there is something to move. */
  step(seconds: number) {
    let busy = false;
    inSteps(seconds, (dt) => (busy = this.advance(dt)));
    return busy;
  }
  private advance(dt: number) {
    const { plan, finger } = this;
    const { centres, widths, scale } = plan;
    this.time += dt * 1000;
    const home = centres[this.selected];
    let by = 0;
    if (finger) {
      const at = finger.home + finger.x - finger.fromX;
      const inside = clamp(at, centres[0], centres[centres.length - 1]);
      const past = at - inside;
      const most = EDGE.most * scale;
      const gives = most * (1 - Math.exp(-Math.abs(past) / (EDGE.reach * scale)));
      by = inside + Math.sign(past) * gives - finger.home;
    }
    if (this.still) {
      this.way.set(finger ? finger.home + by : home);
      this.width.set(widths[finger ? this.nearest(finger.x) : this.selected]);
      return !!finger;
    }
    this.way.step(finger ? finger.home : home, ...TRAVEL, dt);
    this.drag.step(by, ...HELD, dt);
    const away = Math.abs(this.at - home);
    const up = !!finger || away > FLIGHT.near * scale || this.time < this.until;
    // It is as wide as the tab under the finger, wherever the bubble is.
    const wide = widths[finger ? this.nearest(finger.x) : this.selected];
    this.width.step(wide, ...(this.alone ? WIDTH_SENT : WIDTH), dt);
    this.lift.step(up ? 1 : 0, ...(up ? CLEAR : CLOUD), dt);
    this.swell.step(up ? 1 : 0, ...(up ? SWELL : SETTLE), dt);
    this.barSwell.step(finger ? 1 : 0, ...(finger ? BAR_SWELL : BAR_SETTLE), dt);
    this.glow.step(finger ? 1 : 0, ...(finger ? LIGHT : DIM), dt);
    const jumps = this.time < this.pops;
    this.pop.step(jumps ? 1 : 0, ...(jumps ? POP_OUT : POP_BACK), dt);
    const speed = (v: number) => Math.abs(v) / 1000 / scale;
    const most = (v: number) => PULL.most * Math.tanh(v / PULL.most);
    const drawn = most(speed(this.drag.velocity));
    const own = speed(this.way.velocity);
    const goes = (own * own) / (own + SENT.shy);
    if (finger || this.time < this.gives)
      this.draws = drawn - this.pulled + SENT.gain * (goes - this.sent);
    else if (!up) this.draws = 0;
    const slow = PULL.slow * (drawn < this.pulled ? BACK.slow : 1);
    this.pulled += (drawn - this.pulled) * (1 - Math.exp(-slow * dt));
    this.sent += (goes - this.sent) * (1 - Math.exp(-SENT.slow * dt));
    const draws = this.draws * (this.draws < 0 ? BACK.down : 1);
    const eases = draws < this.pull.value;
    this.pull.step(
      draws,
      PULL.speed * (eases ? BACK.speed : 1),
      PULL.damping * (eases ? BACK.damping : 1),
      dt,
    );
    this.runs = most(speed(this.way.velocity + this.drag.velocity));
    const heads = (this.way.velocity + this.drag.velocity) / scale;
    this.front +=
      (Math.sign(heads) - this.front) * (1 - Math.exp((-Math.abs(heads) * dt) / FRONT.turn));
    const goesMost = BAR.most * scale;
    const along = (way: number) => goesMost * Math.tanh((way * BAR.follows) / goesMost);
    this.barX.step(finger ? along(finger.x - finger.fromX) : 0, ...BAR_FOLLOW, dt);
    this.barY.step(finger ? along(finger.y - finger.fromY) : 0, ...BAR_FOLLOW, dt);
    const calm =
      !up &&
      this.way.near(home, 0.05) &&
      this.width.near(wide, 0.05) &&
      !jumps &&
      [this.lift, this.swell, this.barSwell, this.glow, this.pull, this.pop].every(
        (s) => s.near(0, 0.002),
      ) &&
      this.barX.near(0, 0.02) &&
      this.barY.near(0, 0.02);
    if (calm) this.rest();
    return !calm;
  }

  pose(): Pose {
    const { width: W, height: H, scale } = this.plan;
    const swell = this.barSwell.value;
    const dx = this.barX.value;
    const dy = this.barY.value;
    const up = Math.abs(dy) / scale;
    const aside = Math.abs(dx) / scale;
    const held = 1 + BAR.wider * swell;
    const kx = held - BAR.thins * up + BAR.spreads * aside;
    const taller = (BAR.reach * up) / (1 + up / BAR.eases);
    const ky = 1 + BAR.taller * swell + taller - BAR.flattens * aside;
    const s = PULL.gain * this.pull.value;
    const grown = scale * this.swell.value;
    // Pulled, the bubble gets as much narrower as the bar.
    const capsule = (width: number) =>
      (width * (held + CAPSULE.part * this.swell.value) + CAPSULE.wider * grown) * (kx / held);
    const wide = capsule(this.width.value);
    const tall = CAPSULE.height * scale * ky + CAPSULE.taller * grown;
    const y = 1 - bound(s, SHAPE.flat, SHAPE.tall);
    const x = y ** -(y < 1 ? SHAPE.longer : SHAPE.shorter) * (1 - SHAPE.runs * this.runs);
    const back = ((x < 1 ? FRONT.shorter : FRONT.longer) * wide * (1 - x)) / 2;
    // On the bar, which is larger now: it moves out with its tabs.
    const on = (at: number) => W / 2 + dx + (at - W / 2) * kx;
    const middle = on(this.at) + this.front * back;
    const wall = (tab: number, side: number) =>
      on(this.plan.centres[tab] + side * EDGE.most * scale) +
      (side * capsule(this.plan.widths[tab])) / 2;
    const left = Math.max(middle - (wide * x) / 2, wall(0, -1));
    const right = Math.min(middle + (wide * x) / 2, wall(this.plan.centres.length - 1, 1));
    return {
      bar: { x: W / 2 + dx, y: H / 2 + dy, hx: (W / 2) * kx, hy: (H / 2) * ky },
      drop: {
        x: (left + right) / 2,
        y: H / 2 + dy - CAPSULE.higher * grown,
        hx: (right - left) / 2,
        hy: (tall * y) / 2,
      },
      stretch: { x: (right - left) / wide, y },
      lift: clamp(this.lift.value, 0, 1),
      glow: clamp(this.glow.value, 0, 1),
      tab: this.selected,
      pop: 1 + POP.by * this.pop.value,
    };
  }
}
