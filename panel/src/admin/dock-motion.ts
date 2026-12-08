// Web only. Gesture, frame loop and upkeep of the bottom bar (dock.web.tsx).
// Lives outside React: nothing renders while the capsule moves.
import { DockGlass } from "./dock-glass";
import { Spring, type Feel } from "./liquid-spring";

// Measured on the native iOS 26 tab bar, for a 390 pt wide bar (a 428 pt
// screen). Widths follow the screen; heights shrink only on narrow phones.
export const BAR = { width: 390, height: 62, side: 19, maxWidth: 430 };
export const REST_HEIGHT = 54;
/** The lens, before the bar's swell: a fifth wider than the tab, 75 pt tall. */
const HELD = { grow: 0.2, height: 72.5 };
const INSET = 4;
/** A tab is as wide as its label plus this, and never narrower than that. */
const CELL = { label: 42, min: 84 };
/** The whole bar grows a little while the lens is up, and gives to a pull. */
const SWELL = 0.036;
/** Pulled past the first or last tab, the bar gives this much and the lens,
 * whole, goes this much further: it ends up outside the bar. */
const PULL = { bar: 3, lens: 5 };

type DockLayout = {
  /** Resting width of the capsule on each tab. */
  widths: number[];
  centres: number[];
  /** Left and right of each tab's touch area: halfway to its neighbours. */
  bounds: [number, number][];
};

/** Where the tabs go: wide labels get wider tabs, and they all overlap by the
 * same amount to fit the bar, like the native one. */
export function dockLayout(
  barWidth: number,
  scale: number,
  labels: readonly number[],
): DockLayout {
  const widths = labels.map(
    (label) => Math.max(CELL.min, label + CELL.label) * scale,
  );
  const room = barWidth - INSET * 2;
  const total = widths.reduce((sum, w) => sum + w, 0);
  const overlap = (total - room) / (widths.length - 1);
  const centres: number[] = [];
  widths.forEach((w, i) =>
    centres.push(
      i ? centres[i - 1] + (widths[i - 1] + w) / 2 - overlap : INSET + w / 2,
    ),
  );
  const between = (i: number) => (centres[i] + centres[i + 1]) / 2;
  const bounds = centres.map((_, i): [number, number] => [
    i ? between(i - 1) : 0,
    i < centres.length - 1 ? between(i) : barWidth,
  ]);
  return { widths, centres, bounds };
}

/** How long a still finger waits on another tab before the lens comes to it. */
const HOLD_MS = 90;
const DRAG_START = 5;
/** The page is pictured again at most this often while it scrolls. */
const REFRESH_MS = 110;
/** At rest the rim shows the page too: pictured again this long after
 * anything under it changes. */
const QUIET_MS = 140;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Place: it eases over some 350 ms, without bounce. Let go in motion, the lens
// keeps its speed and may pass its tab a little.
const GLIDE: Feel = [19, 1];
const LAND: Feel = [21, 0.92];
// The capsule takes the width of the tab it is nearest to.
const WIDTH: Feel = [28, 1];
// The glass clears as it sets off, and clouds over as it arrives.
const CLEAR: Feel = [34, 1];
const CLOUD: Feel = [28, 1];
// Growing (about 130 ms) bounces a little; shrinking does not.
const GROW: Feel = [28, 0.66];
const SHRINK: Feel = [25, 1];
// Stretch: it trails the motion, with a soft wobble.
const JELLY: Feel = [24, 0.5];
/** Tapped, the capsule does not rise out of the bar: it turns to glass and flows
 * to the tab, longer and flatter the further it goes, and fills out as it
 * arrives. Times in seconds, `reach` in points. */
const FLOW = {
  /** When it starts to fill out, and when it starts to rest. */
  rise: 0.12,
  fall: 0.25,
  lift: 0.62,
  /** Stretch on the way: 1 at `reach` points, and `most` far away. */
  reach: 135,
  most: 1.9,
};
const FLOW_RISE: Feel = [28, 1];
const FLOW_FALL: Feel = [26, 1];
const FLOW_STRETCH: Feel = [18, 1];
const FLOW_SETTLE: Feel = [24, 1];
/** The lens enlarges what it shows this much. */
const ZOOM = 0.2;
/** The tab opens as the capsule gets halfway, so both arrive together. On a phone where opening
 * sections holds the motion up for longer than `stall` milliseconds, it waits until
 * the capsule is nearly there. */
const OPEN = { after: 0.05, late: 0.1, stall: 70 };
/** A sudden stop squashes the lens this much, and how long that lasts. */
const BRAKE = { gain: 0.6, time: 0.16 };

export type DockSettings = {
  layout: DockLayout;
  active: number;
  animate: boolean;
  dark: boolean;
  background: string;
  scale: number;
  barWidth: number;
  open: (index: number) => void;
};

type DockParts = {
  /** Never transformed: where the bar is laid out. */
  frame: HTMLElement;
  bar: HTMLElement;
  /** The tabs as the lens shows them. */
  ink: HTMLElement;
  capsule: HTMLElement;
  canvas: HTMLCanvasElement;
};

export class DockMotion {
  private glass: DockGlass | null = null;
  private x: Spring;
  /** The capsule's width at rest, where it is now. */
  private rest: Spring;
  /** How far the lens has risen, and how much of it is glass. */
  private lift = new Spring();
  private clear = new Spring();
  /** Presence of the page's picture in the glass: none from the moment another
   * section opens until that one has been pictured. */
  private seen = new Spring(1);
  private old = false;
  /** Growth of the whole bar. */
  private swell = new Spring();
  private jelly = new Spring();
  private pull = new Spring();
  /** Smoothed speed of the capsule, in points per second. */
  private speed = 0;
  private lastPush = 0;
  /** What is left of the last stops. */
  private brake = 0;
  private frame = 0;
  private lastTime = 0;
  private lastX = 0;
  private pointer: {
    id: number;
    startX: number;
    x: number;
    /** The lens is up and follows this finger. */
    dragging: boolean;
  } | null = null;
  private grab = { offset: 0, time: 0 };
  private settle: {
    index: number;
    to: number;
    open: number | null;
    /** Set on a tap: how much to stretch on the way. */
    stretch: number | null;
    /** Seconds since it set off. */
    age: number;
    /** The longest frame since the section was asked for, once it was. */
    stall: number | null;
  } | null = null;
  /** What that has been lately. */
  private stall = 0;
  private hold = 0;
  private dragged = false;
  private captured = 0;
  private cost = 0;
  private scroll = { from: null as Element | null, top: 0, by: 0 };
  private warmUp = 0;
  /** The page has moved since it was pictured. */
  private stale = true;
  private paint = 0;
  private arrival = 0;
  private later: number[] = [];
  private inkStale = true;
  private quiet = 0;
  private watcher: MutationObserver;
  private plain = window.matchMedia("(prefers-reduced-transparency: reduce)");

  constructor(
    private parts: DockParts,
    private settings: DockSettings,
  ) {
    const { bar } = parts;
    bar.addEventListener("pointerdown", this.onDown);
    bar.addEventListener("pointermove", this.onMove);
    bar.addEventListener("pointerup", this.onUp);
    bar.addEventListener("pointercancel", this.onCancel);
    bar.addEventListener("lostpointercapture", this.onLostCapture);
    // Released outside before the drag (and its capture) began.
    window.addEventListener("pointerup", this.onStray);
    window.addEventListener("pointercancel", this.onStray);
    window.addEventListener("blur", this.onCancel);
    window.addEventListener("keydown", this.onKey);
    document.addEventListener("scroll", this.onScroll, true);
    // The rim shows the page at rest: pictured again when what is under it
    // changes (an order arriving, a photo loading).
    document.addEventListener("load", this.onContent, true);
    window.addEventListener("resize", this.onContent);
    this.watcher = new MutationObserver((changes) => {
      if (changes.some((c) => !parts.frame.contains(c.target))) this.onContent();
    });
    this.watcher.observe(this.page(), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    this.x = new Spring(this.centre(settings.active));
    this.rest = new Spring(settings.layout.widths[settings.active]);
    this.render();
    // At rest the bar is the page's own live glass. Compiling the shader of the
    // lens must not delay the first screen, nor the first touch.
    this.warmUp = window.setTimeout(this.prepare, 900);
  }

  dispose() {
    const { bar } = this.parts;
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.paint);
    cancelAnimationFrame(this.arrival);
    clearTimeout(this.hold);
    clearTimeout(this.warmUp);
    clearTimeout(this.quiet);
    this.watcher.disconnect();
    document.removeEventListener("load", this.onContent, true);
    window.removeEventListener("resize", this.onContent);
    this.later.forEach((id) => clearTimeout(id));
    bar.removeEventListener("pointerdown", this.onDown);
    bar.removeEventListener("pointermove", this.onMove);
    bar.removeEventListener("pointerup", this.onUp);
    bar.removeEventListener("pointercancel", this.onCancel);
    bar.removeEventListener("lostpointercapture", this.onLostCapture);
    window.removeEventListener("pointerup", this.onStray);
    window.removeEventListener("pointercancel", this.onStray);
    window.removeEventListener("blur", this.onCancel);
    window.removeEventListener("keydown", this.onKey);
    document.removeEventListener("scroll", this.onScroll, true);
    this.glass?.dispose();
    this.glass = null;
  }

  update(settings: DockSettings) {
    const before = this.settings;
    this.settings = settings;
    this.inkStale = true;
    if (
      settings.barWidth !== before.barWidth ||
      settings.scale !== before.scale
    ) {
      // A turn of the phone ends the gesture: its picture no longer fits.
      this.pointer = null;
      this.settle = null;
      for (const s of [
        this.lift,
        this.clear,
        this.swell,
        this.jelly,
        this.pull,
      ])
        s.set(0);
      clearTimeout(this.hold);
      this.x.set(this.centre(settings.active));
      this.rest.set(settings.layout.widths[settings.active]);
      this.stale = true;
      this.render();
      return;
    }
    if (
      settings.dark !== before.dark ||
      settings.background !== before.background
    )
      this.stale = true;
    if (settings.active === before.active) return;
    // Another section shows through from its first frame on, and may still be
    // arriving. Pictured once that frame is out: never together with it.
    this.stale = true;
    this.forget();
    cancelAnimationFrame(this.arrival);
    this.refreshSoon(90, 220, 420);
    this.arrival = requestAnimationFrame(() => {
      this.later.push(window.setTimeout(this.arrive));
    });
    if (!this.frame) this.render();
    if (this.pointer?.dragging) return;
    const place = this.centre(settings.active);
    if (this.settle ? this.settle.to !== place : this.x.value !== place)
      this.glide(settings.active);
  }

  /** True once when a click is only the end of a drag. */
  endedDrag() {
    const ended = this.dragged;
    this.dragged = false;
    return ended;
  }

  /** Takes the capsule to a tab and, on the way, opens it if asked. */
  glide(index: number, open: number | null = null) {
    if (!this.settings.animate) {
      this.settle = null;
      this.x.set(this.centre(index));
      this.rest.set(this.settings.layout.widths[index]);
      this.render();
      if (open !== null) this.settings.open(open);
      return;
    }
    this.settle = {
      index,
      to: this.centre(index),
      open,
      stretch: null,
      age: 0,
      stall: null,
    };
    this.run();
  }

  /** A tap: the capsule turns to glass and flows to the tab. */
  tap(index: number) {
    const { animate, active, open, scale } = this.settings;
    if (!animate || index === active) {
      this.glide(index);
      open(index);
      return;
    }
    this.raise();
    this.glide(index, index);
    if (!this.settle) return;
    const far = Math.abs(this.settle.to - this.x.value);
    this.settle.stretch = Math.min(FLOW.most, far / (FLOW.reach * scale));
  }

  // ---- Pictures of the page -------------------------------------------

  private page() {
    return document.getElementById("root") ?? document.body;
  }

  /** On screen, and not while a screen slides over it. */
  private visible() {
    return (
      document.documentElement.dataset.paging === undefined &&
      !this.parts.frame.closest("[data-page-below]") &&
      this.parts.frame.getClientRects().length > 0
    );
  }

  private capture = () => {
    const { background, dark } = this.settings;
    const { frame, canvas } = this.parts;
    const start = performance.now();
    this.glass ??= new DockGlass(canvas, () => (this.stale = this.inkStale = true));
    this.glass.capturePage(
      frame.getBoundingClientRect(),
      this.page(),
      frame.parentElement,
      background,
      dark,
    );
    this.stale = this.old = false;
    // With nothing moving there is no one to bring it in little by little.
    if (!this.frame) this.seen.set(1);
    this.captured = performance.now();
    this.cost = this.captured - start;
    this.scroll.by = 0;
    this.scroll.top = this.scroll.from?.scrollTop ?? 0;
  };

  /** Another section: what was pictured of the last one is never shown again. */
  private forget() {
    this.old = true;
    this.seen.set(0);
  }
  /** The first picture of a section cannot wait, however long it takes. */
  private arrive = () => {
    if (!this.old || !this.live() || !this.visible()) return;
    this.capture();
    if (!this.frame) this.render();
  };

  /** Fresh pictures before the lens goes up. Taken as the finger lands, so a
   * tap does not wait for them. */
  private raise() {
    if (!this.settings.animate || this.clear.value > 0) return;
    if (this.stale || this.old || performance.now() - this.captured > 400) this.capture();
    if (!this.inkStale) return;
    const { frame, bar, ink } = this.parts;
    // Measured as laid out, not as swollen.
    const swollen = bar.style.transform;
    bar.style.transform = "none";
    this.glass?.captureInk(frame.getBoundingClientRect(), ink);
    bar.style.transform = swollen;
    this.inkStale = false;
  }

  private refreshSoon(...delays: number[]) {
    this.later.forEach((id) => clearTimeout(id));
    this.later = delays.map((ms) => window.setTimeout(this.refresh, ms));
  }
  /** While the glass shows the picture: in the lens, or in the rim at rest. */
  private refresh = () => {
    if (!this.live() || !this.visible()) return;
    // On a slow phone a picture would make the motion stumble: after it.
    if (this.frame && this.cost > 8 && !this.old) {
      this.later.push(window.setTimeout(this.refresh, 80));
      return;
    }
    this.capture();
    if (!this.frame) this.render();
  };

  private showing() {
    return this.clear.value > 0;
  }
  /** The rim refracts the page at rest too, unless motion or transparency is
   * turned down. */
  private rimOn() {
    return this.settings.animate && !this.plain.matches;
  }
  /** The picture is on screen: in the lens or in the rim. */
  private live() {
    return this.showing() || this.rimOn();
  }

  private prepare = () => {
    if (this.glass || !this.settings.animate) return;
    this.glass = new DockGlass(this.parts.canvas, () => (this.stale = this.inkStale = true));
    this.refresh();
  };

  private onContent = () => {
    if (!this.glass) return;
    clearTimeout(this.quiet);
    this.quiet = window.setTimeout(() => {
      this.refresh();
      // Whatever appeared may still be fading in or moving.
      this.quiet = window.setTimeout(this.refresh, 600);
    }, QUIET_MS);
  };

  private onScroll = (event: Event) => {
    const el =
      event.target instanceof Element
        ? event.target
        : document.scrollingElement;
    if (!el) return;
    this.stale = true;
    if (!this.glass || !this.live()) return;
    if (el !== this.scroll.from) {
      // A row sliding sideways elsewhere does not move what is under the bar.
      const r = el.getBoundingClientRect();
      const bar = this.parts.frame.getBoundingClientRect();
      if (r.bottom < bar.top || el.scrollHeight <= el.clientHeight) return;
      this.scroll.from = el;
      this.scroll.top = el.scrollTop;
    }
    this.scroll.by = el.scrollTop - this.scroll.top;
    // The picture slides with the page; a new one is taken now and then.
    if (!this.paint)
      this.paint = requestAnimationFrame(() => {
        this.paint = 0;
        // On a slow phone the slide alone must do until it stops.
        if (this.cost < 10 && performance.now() - this.captured > REFRESH_MS)
          this.capture();
        if (!this.frame) this.render();
      });
    this.onContent();
  };

  // ---- Gesture ---------------------------------------------------------

  private centre(index: number) {
    return this.settings.layout.centres[index];
  }
  private nearest(x: number) {
    const { bounds } = this.settings.layout;
    const index = bounds.findIndex(([, right]) => x < right);
    return index < 0 ? bounds.length - 1 : index;
  }
  private onDown = (event: PointerEvent) => {
    if (this.pointer || (event.pointerType === "mouse" && event.button !== 0))
      return;
    this.dragged = false;
    this.pointer = {
      id: event.pointerId,
      startX: event.clientX,
      x: event.clientX,
      dragging: false,
    };
    clearTimeout(this.hold);
    if (!this.settings.animate) return;
    this.raise();
    // Touching the capsule lifts it at once; elsewhere a quick tap must still
    // be a tap, so the lens waits a moment before coming to the finger.
    const own = this.nearest(this.finger()) === this.nearest(this.x.value);
    if (own && !this.settle) this.begin();
    else this.hold = window.setTimeout(this.begin, HOLD_MS);
  };

  private onMove = (event: PointerEvent) => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    pointer.x = event.clientX;
    if (Math.abs(event.clientX - pointer.startX) >= DRAG_START) this.begin();
  };

  /** The lens takes the finger. */
  private begin = () => {
    const pointer = this.pointer;
    clearTimeout(this.hold);
    if (!pointer || pointer.dragging) return;
    pointer.dragging = true;
    this.dragged = true;
    try {
      this.parts.bar.setPointerCapture(pointer.id);
    } catch {
      // The pointer is already gone: its up or cancel event follows.
    }
    // Grabbed while settling: that release is no longer a choice.
    this.settle = null;
    this.raise();
    // The capsule eases under the finger instead of jumping there.
    this.grab = {
      offset: this.x.value - this.finger(),
      time: performance.now(),
    };
    this.run();
  };

  private onUp = (event: PointerEvent) => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    pointer.x = event.clientX;
    // Where the capsule is headed, even if it is still catching up.
    const next = this.nearest(this.finger());
    clearTimeout(this.hold);
    this.pointer = null;
    if (pointer.dragging) this.glide(next, next);
  };

  private onCancel = (event: Event) => {
    const pointer = this.pointer;
    if (!pointer) return;
    if (event instanceof PointerEvent && event.pointerId !== pointer.id) return;
    clearTimeout(this.hold);
    this.pointer = null;
    if (pointer.dragging) this.glide(this.settings.active);
  };

  private onLostCapture = (event: PointerEvent) => {
    // A touch is first captured by the button it lands on; handing it over
    // to the bar also reports a loss, from that button.
    if (event.target === this.parts.bar) this.onCancel(event);
  };

  private onStray = (event: PointerEvent) => {
    if (this.pointer?.id !== event.pointerId || this.pointer.dragging) return;
    clearTimeout(this.hold);
    this.pointer = null;
  };

  private onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.onCancel(event);
  };

  /** The finger's place along the bar, free. */
  private reach() {
    const left = this.parts.frame.getBoundingClientRect().left;
    return (this.pointer?.x ?? 0) - left;
  }
  /** Within the first and last tab. */
  private finger() {
    return clamp(
      this.reach(),
      this.centre(0),
      this.centre(this.settings.layout.centres.length - 1),
    );
  }

  // ---- Frames ----------------------------------------------------------

  private run() {
    if (this.frame) return;
    this.lastTime = performance.now();
    this.lastX = this.x.value;
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    const time = performance.now();
    // After a freeze (a section rendering) the motion resumes where it was.
    const elapsed = clamp(time - this.lastTime, 1, 34) / 1000;
    const { animate, scale, layout } = this.settings;
    const dragging = !!this.pointer?.dragging;
    const { settle } = this;
    let past = 0;

    if (settle) {
      settle.age += elapsed;
      if (settle.stall !== null)
        settle.stall = Math.max(settle.stall, time - this.lastTime);
    }
    if (dragging) {
      const held = (28 * Math.max(0, time - this.grab.time)) / 1000;
      const lag = animate ? this.grab.offset * (1 + held) * Math.exp(-held) : 0;
      const over = this.reach() - this.finger();
      past = Math.sign(over) * (1 - Math.exp(-Math.abs(over) / 30));
      this.x.value = this.finger() + lag;
      // Let go in motion, the capsule keeps its speed.
      this.x.velocity = clamp(this.speed, -900 * scale, 900 * scale);
    }
    // Tapped, it flows on its own; otherwise it answers to the finger.
    const flow = dragging ? null : (settle?.stretch ?? null);
    const early = flow !== null && settle!.age < FLOW.fall;
    const up = dragging && animate;
    const push = clamp(this.speed / (800 * scale), -1, 1);
    const drop = Math.max(0, Math.abs(this.lastPush) - Math.abs(push));
    this.lastPush = push;
    this.brake =
      flow !== null
        ? 0
        : this.brake * Math.exp(-elapsed / BRAKE.time) + drop * BRAKE.gain;

    const clear = up || early ? 1 : 0;
    const cloud = clear ? CLEAR : CLOUD;
    const place = flow !== null ? GLIDE : LAND;
    let lift = up ? 1 : 0;
    let grow = up ? GROW : SHRINK;
    // Only braking squashes it: held still at either end it is whole.
    let stretch = Math.abs(push) - this.brake;
    let bend = JELLY;
    if (flow !== null) {
      const filling = early && settle!.age > FLOW.rise;
      lift = filling ? FLOW.lift : 0;
      grow = filling ? FLOW_RISE : FLOW_FALL;
      stretch = early ? flow : 0;
      bend = early ? FLOW_STRETCH : FLOW_SETTLE;
    }
    const width =
      layout.widths[settle ? settle.index : this.nearest(this.x.value)];
    // Small steps keep the springs exact at any frame rate.
    const steps = Math.ceil(elapsed / 0.004);
    const dt = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      if (settle) this.x.step(settle.to, ...place, dt);
      this.rest.step(width, ...WIDTH, dt);
      this.lift.step(lift, ...grow, dt);
      this.clear.step(clear, ...cloud, dt);
      this.swell.step(up ? 1 : 0, ...(up ? GROW : SHRINK), dt);
      this.jelly.step(stretch, ...bend, dt);
      this.pull.step(past, 20, 0.8, dt);
      this.seen.step(this.old ? 0 : 1, 46, 1, dt);
    }
    const low = this.lift.value < 0.012 && this.clear.value < 0.012;
    if (!clear && !lift && low)
      [this.lift, this.clear].forEach((s) => s.set(0));
    if (!up && this.swell.value < 0.004) this.swell.set(0);

    const pace = (this.x.value - this.lastX) / elapsed;
    this.speed += (pace - this.speed) * (1 - Math.exp(-elapsed / 0.04));
    this.lastX = this.x.value;
    this.lastTime = time;

    let opens: number | null = null;
    let moving = dragging;
    if (settle) {
      const wait = this.stall > OPEN.stall ? OPEN.late : OPEN.after;
      if (settle.open !== null && settle.age > wait) {
        opens = settle.open;
        settle.open = null;
        settle.stall = 0;
      }
      const there =
        Math.abs(settle.to - this.x.value) < 0.3 &&
        Math.abs(this.x.velocity) < 12 &&
        Math.abs(width - this.rest.value) < 0.3;
      const still = this.lift.value + this.clear.value + this.swell.value === 0;
      moving = !there || !still || settle.open !== null;
      if (!moving) {
        this.x.set(settle.to);
        this.rest.set(width);
        this.stall = Math.max(settle.stall ?? 0, this.stall * 0.8);
        this.settle = null;
      }
    }
    if (!moving) {
      this.speed = this.lastPush = this.brake = 0;
      for (const s of [this.jelly, this.pull, this.swell]) s.set(0);
    }
    this.render();
    if (moving) this.frame = requestAnimationFrame(this.tick);
    // Last: rendering a section holds the capsule still for a moment.
    if (opens === null) return;
    if (opens !== this.settings.active) this.forget();
    this.settings.open(opens);
  };

  private render() {
    const { scale: s, barWidth, layout } = this.settings;
    const { capsule, canvas, bar, frame } = this.parts;
    const lift = Math.max(0, this.lift.value);
    const clear = clamp(this.clear.value, 0, 1);
    const x = this.x.value + PULL.lens * s * this.pull.value;
    const rest = this.rest.value;
    const lens = clear > 0 && !!this.glass?.lensReady;
    const grown = Math.max(0, this.swell.value);
    const swell = 1 + SWELL * grown;
    const shift = PULL.bar * s * this.pull.value;
    bar.style.transform =
      grown > 0 || shift
        ? `translate3d(${shift}px,0,0) scale(${swell})`
        : "none";
    bar.toggleAttribute("data-held", lens);
    capsule.style.width = `${rest}px`;
    capsule.style.transform = `translate3d(${x - rest / 2}px,0,0)`;
    capsule.style.opacity = lens ? "0" : "1";
    // At rest only the rim is drawn from the picture; the middle is live glass.
    const rim = this.rimOn() && !!this.glass?.ready;
    canvas.style.opacity = lens || rim ? "1" : "0";
    if (!lens && !rim) return;
    // Like jelly: what it gains in length it loses in height, and back.
    const jelly =
      clamp(this.jelly.value, -1.05, FLOW.most) * Math.min(1, 3 * clear);
    this.glass?.draw({
      x,
      width: rest * (1 + HELD.grow * lift) * (1 + 0.14 * jelly),
      height: mix(REST_HEIGHT, HELD.height, lift) * s * (1 - 0.15 * jelly),
      lift: lens ? clear : 0,
      rim: rim ? 1 : 0,
      zoom: 1 + ZOOM * clear,
      motion: clamp(this.speed / (800 * s), -1, 1),
      swell,
      shift,
      page: clamp(this.seen.value, 0, 1),
      scroll: this.scroll.by,
      bar: { width: barWidth, height: frame.clientHeight },
      tabs: layout.centres.flatMap((c, i) => [c, ...layout.bounds[i]]),
    });
  }
}
