// Web only. A menu as liquid: the button swells into it, a finger pulls it out
// of shape, and it flows back into the button. It is one same shape all the
// way, each of its sides going from the button's to the menu's. Outside React:
// nothing renders while it moves.
import { Spring, inSteps, rubber, type Feel } from "./liquid-spring";
import { menuGlass } from "./menu-glass.web";

/** Room around the menu for its shadow and for being pulled (pt). */
const MARGIN = 58;
const RADIUS = 34;
/** It keeps this far from the top of the screen (pt). */
const EDGE = 4;
/** Opening: the height a little ahead of the width, like something poured. */
const OPEN = {
  width: [20, 0.86] as Feel,
  height: [24, 0.84] as Feel,
  radius: [20, 1] as Feel,
};
/** Closing, the same way back. */
const CLOSE = {
  width: [24, 1] as Feel,
  height: [26, 1] as Feel,
  /** This near the button (pt), or this late (s), it melts into it (s). */
  near: 3,
  late: 0.45,
  melt: 0.14,
};
/** The rows come a little smaller and soft, and sharp long before the end. */
const ROWS = { zoom: 0.05, blur: 2.5, from: 0.4, to: 0.85 };
/** How frosted it starts, and how soon it is whole. */
const FROST = { start: 0.85, feel: [30, 1] as Feel };
/** Pulled by a finger: how far it goes, how soon, how much longer it gets. */
const PULL = { most: 26, reach: 90, stretch: 0.13 };
const FOLLOW: Feel = [30, 0.9];
const RETURN: Feel = [24, 0.5];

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

export class MenuMotion {
  /** How much of the way its sides are: 0 the button, 1 the menu. */
  private wide = new Spring(0);
  private tall = new Spring(0);
  private radius: Spring;
  private frost = new Spring(FROST.start);
  private iconInk = new Spring(1);
  private px = new Spring(0);
  private py = new Spring(0);
  private lean: readonly [number, number] = [0, 0];
  private area: Box;
  private home: Box;
  private frame = 0;
  private last = 0;
  private age = 0;
  private closing = false;
  /** Seconds since it began to melt into the button. */
  private melted = -1;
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
    dark: boolean,
  ) {
    const { rows, stage, button } = parts;
    const r = rows.getBoundingClientRect();
    this.home = { left: r.left, top: r.top, width: r.width, height: r.height };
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
    this.radius = new Spring(Math.min(from.width, from.height) / 2);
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
  letGo() {
    this.lean = [0, 0];
    this.run();
  }

  close(then: () => void) {
    if (this.closing) return;
    this.closing = true;
    this.then = then;
    this.age = 0;
    this.lean = [0, 0];
    this.picture();
    this.run();
  }

  /** From the page's own rows back to their picture. */
  private picture() {
    this.real = false;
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
    const still = this.closing ? this.flowBack(elapsed) : this.grow(elapsed);
    this.render();
    if (!still) this.frame = requestAnimationFrame(this.tick);
    else if (this.closing) {
      const { then } = this;
      this.dispose();
      then?.();
    }
  };

  private give(dt: number) {
    const pulled = this.lean[0] !== 0 || this.lean[1] !== 0;
    this.px.step(this.lean[0], ...(pulled ? FOLLOW : RETURN), dt);
    this.py.step(this.lean[1], ...(pulled ? FOLLOW : RETURN), dt);
  }

  private grow(elapsed: number) {
    const radius = Math.min(RADIUS, this.home.height / 2);
    inSteps(elapsed, (dt) => {
      this.wide.step(1, ...OPEN.width, dt);
      this.tall.step(1, ...OPEN.height, dt);
      this.radius.step(radius, ...OPEN.radius, dt);
      this.iconInk.step(0, 40, 1, dt);
      this.frost.step(1, ...FROST.feel, dt);
      this.give(dt);
    });
    // A picture until it is sharp and in place.
    if (this.rowsIn() > 0.995) this.real = true;
    return (
      this.wide.near(1, 0.0004) &&
      this.tall.near(1, 0.0004) &&
      this.frost.near(1, 0.004) &&
      this.px.near(this.lean[0], 0.05) &&
      this.py.near(this.lean[1], 0.05)
    );
  }

  /** Presence of the rows: only once there is menu enough to hold them. */
  private rowsIn() {
    return smooth(
      Math.min(this.wide.value, this.tall.value),
      ROWS.from,
      ROWS.to,
    );
  }

  private flowBack(elapsed: number) {
    const to = this.morphs ? 0 : 0.6;
    const radius = Math.min(this.back.width, this.back.height) / 2;
    inSteps(elapsed, (dt) => {
      this.wide.step(to, ...CLOSE.width, dt);
      this.tall.step(to, ...CLOSE.height, dt);
      if (this.morphs) this.radius.step(radius, 18, 1, dt);
      this.frost.step(0.8, 20, 1, dt);
      this.iconInk.step(this.age > 0.1 ? 1 : 0, 34, 1, dt);
      this.give(dt);
    });
    if (!this.morphs) return this.age > 0.17;
    if (this.melted >= 0) this.melted += elapsed;
    else if (
      this.age > CLOSE.late ||
      (this.wide.value * (this.home.width - this.back.width) < CLOSE.near &&
        this.tall.value * (this.home.height - this.back.height) < CLOSE.near)
    ) {
      this.melted = 0;
      this.parts.onArrive();
    }
    return this.melted >= CLOSE.melt;
  }

  private render() {
    const { rows, icon } = this.parts;
    const { home } = this;
    const start = this.closing ? this.back : this.from;
    const wide = Math.max(0, this.wide.value);
    const tall = Math.max(0, this.tall.value);
    // Each side from the button's to the menu's.
    const left = mix(start.left, home.left, wide);
    const width = Math.max(
      6,
      mix(start.left + start.width, home.left + home.width, wide) - left,
    );
    const top = mix(start.top, home.top, tall);
    const height = Math.max(
      6,
      mix(start.top + start.height, home.top + home.height, tall) - top,
    );
    const x = left + width / 2 + this.px.value;
    // However far it is pulled, the top of the screen never cuts it.
    const y = Math.max(
      top + height / 2 + this.py.value,
      Math.min(this.back.top, EDGE) + height / 2,
    );
    const lifted = y - top - height / 2;
    // Pulled, it gets longer along its sides, never askew.
    const longer =
      (PULL.stretch * (Math.abs(this.px.value) - Math.abs(this.py.value))) /
      PULL.most;
    const matrix = [1 + longer, 0, 0, 1 - longer] as const;
    const ink = this.rowsIn();
    const fade =
      this.closing && !this.morphs ? Math.max(0, 1 - this.age / 0.16) : 1;
    const arrive = this.morphs ? 1 : Math.min(1, this.age / 0.07);
    const melt = this.melted < 0 ? 0 : Math.min(1, this.melted / CLOSE.melt);
    const alpha = this.closing
      ? fade * (1 - melt * melt * (3 - 2 * melt))
      : arrive;
    // The size of its button, it casts no shadow: the button has its own.
    const shade = this.morphs ? smooth(Math.min(wide, tall), 0.15, 0.9) : 1;
    const middle = centre(home);
    if (this.drawn)
      this.glass.draw({
        x: x - this.area.left,
        y: y - this.area.top,
        width,
        height,
        radius: Math.min(width / 2, height / 2, this.radius.value),
        matrix,
        // The rows stay where they will be read: the glass uncovers them.
        inkX: middle.x + this.px.value - this.area.left,
        inkY: middle.y + lifted - this.area.top,
        zoom: 1 - ROWS.zoom * (1 - ink),
        blur: ROWS.blur * (1 - ink),
        ink: this.real ? 0 : ink,
        frost: Math.min(1, Math.max(0, this.frost.value)),
        shade,
        alpha,
      });
    const [a, b, e, d] = matrix;
    rows.style.transform = this.drawn
      ? `matrix(${a},${b},${e},${d},${this.px.value},${lifted})`
      : "";
    rows.style.opacity = this.drawn
      ? this.real
        ? "1"
        : "0"
      : `${this.closing ? fade * ink : alpha}`;
    if (icon) {
      const shown = Math.min(1, Math.max(0, this.iconInk.value));
      const home = centre(this.closing ? this.back : this.from);
      const near = this.closing ? 0.2 : 0;
      icon.style.opacity = `${shown}`;
      icon.style.filter = shown < 0.98 ? `blur(${(1 - shown) * 2}px)` : "";
      const laid = centre(this.from);
      icon.style.transform = `translate(${(x - home.x) * near + home.x - laid.x}px,${(y - home.y) * near + home.y - laid.y}px)`;
    }
  }
}
