// Web only. Fingers, scroll and pictures of the new bar (barra-nueva.web.tsx):
// joins how it moves (barra-nueva-movimiento.ts) with its glass
// (barra-nueva-motor.ts). Outside React: nothing renders while it moves.
import type { Area } from "./dock-paint";
import { MARGIN, Motor } from "./barra-nueva-motor";
import { Movimiento, type Plan } from "./barra-nueva-movimiento";
import { ScrollGlide } from "./scroll-glide";

export type Parts = {
  /** The bar at rest: never moves, takes the fingers. */
  frame: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Names and icons to picture: as they are, and as when chosen. */
  plain: HTMLElement;
  full: HTMLElement;
};
export type Settings = {
  plan: Plan;
  active: number;
  animate: boolean;
  dark: boolean;
  background: string;
  /** Its names and icons are pictured again when this changes. */
  look?: string;
  /** Bends the page at rest too, as in the videos. */
  bendsAtRest: boolean;
  choose: (index: number) => void;
};

/** How far the picture of the page reaches past the bar (pt). Taking it costs
 * 5 to 9 ms and more the taller it is, so never as a finger lands: it is taken
 * before, while nothing moves; only NEAR the bar if the page changes under the
 * moving bubble; and as the page scrolls, only what comes in, every STRIP. */
const REACH = 420;
const NEAR = 70;
const STRIP = 66;
/** A new picture this long after the page stops (ms). */
const CALM = 120;
/** And this long after the last a list told of its scroll (ms): at its slowest
 * it says nothing for more than CALM, and the picture was taken as it moved. */
const REST = 300;
/** What changes how the page looks without changing the page. */
const LATE = ["load", "transitionend", "animationend"];
const clamp = (v: number, low: number, high: number) =>
  Math.min(high, Math.max(low, v));

export class Control {
  readonly motor: Motor;
  readonly motion: Movimiento;
  private frame = 0;
  private last = 0;
  private pointer: number | null = null;
  private origin = { left: 0, top: 0 };
  private frameAt = { left: 0, top: 0 };
  private scroll = { from: null as Element | null, top: 0, at: 0 };
  private captured = 0;
  private cost = 0;
  /** Nothing right to show until it is taken again. */
  private pageStale = true;
  private reach = 0;
  private inkStale = true;
  private later = 0;
  private lastUp = -1e6;
  private scrolled = -1e6;
  /** Where the list is between what the browser tells, while it moves. */
  private glide = new ScrollGlide();
  private gliding = false;
  private changes: MutationObserver | null = null;
  private gone = false;

  constructor(
    private parts: Parts,
    private settings: Settings,
  ) {
    this.motion = new Movimiento(settings.plan, settings.active);
    this.motor = new Motor(parts.canvas, () => {
      this.pageStale = this.inkStale = true;
      this.wake();
    });
    const { frame } = parts;
    frame.addEventListener("pointerdown", this.onDown);
    frame.addEventListener("pointermove", this.onMove);
    frame.addEventListener("pointerup", this.onUp);
    frame.addEventListener("pointercancel", this.onCancel);
    frame.addEventListener("lostpointercapture", this.onCancel);
    window.addEventListener("blur", this.onCancel);
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("resize", this.onResize);
    document.addEventListener("visibilitychange", this.wake);
    document.addEventListener("scroll", this.onScroll, true);
    for (const type of LATE) document.addEventListener(type, this.onLate, true);
    this.update(settings);
    this.watch();
    void document.fonts.ready.then(() => {
      this.inkStale = this.pageStale = true;
      this.wake();
    });
  }
  dispose() {
    this.gone = true;
    const { frame } = this.parts;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.later);
    this.changes?.disconnect();
    frame.removeEventListener("pointerdown", this.onDown);
    frame.removeEventListener("pointermove", this.onMove);
    frame.removeEventListener("pointerup", this.onUp);
    frame.removeEventListener("pointercancel", this.onCancel);
    frame.removeEventListener("lostpointercapture", this.onCancel);
    window.removeEventListener("blur", this.onCancel);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("visibilitychange", this.wake);
    document.removeEventListener("scroll", this.onScroll, true);
    for (const type of LATE) document.removeEventListener(type, this.onLate, true);
    this.motor.dispose();
  }

  update(settings: Settings) {
    const before = this.settings;
    this.settings = settings;
    this.motor.dark = settings.dark;
    this.motion.still = !settings.animate;
    this.motion.setPlan(settings.plan);
    if (!this.motion.held) this.motion.go(settings.active);
    if (
      settings.dark !== before.dark ||
      settings.plan !== before.plan ||
      settings.look !== before.look
    )
      this.inkStale = this.pageStale = true;
    this.wake();
  }

  // ---- Pictures -----------------------------------------------------------
  private page() {
    return document.getElementById("root") ?? document.body;
  }
  private busy = false;
  /** Under another screen, or while one slides over it: what is measured then
   * is not where it rests, and nobody sees it. It waits, still stale. */
  private away() {
    const { frame } = this.parts;
    return (
      document.documentElement.dataset.paging !== undefined ||
      !!frame.closest("[data-page-below], [data-dock-under]") ||
      !frame.getClientRects().length
    );
  }

  private place() {
    const { frame, canvas } = this.parts;
    const at = frame.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    this.frameAt = { left: at.left, top: at.top };
    this.origin = { left: 0, top: at.top - MARGIN };
    canvas.style.left = `${-at.left}px`;
    canvas.style.top = `${-MARGIN}px`;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${at.height + MARGIN * 2}px`;
    this.motor.resize(width, at.height + MARGIN * 2);
    return { at, width };
  }
  private picture() {
    const start = performance.now();
    const { at, width } = this.place();
    if (!at.width) return;
    if (this.pageStale) {
      // Under the moving bubble only what is near; the rest once it stops.
      this.reach = this.busy && !this.motor.slid ? NEAR : REACH;
      if (this.reach === NEAR) this.retakeSoon(CALM);
      const top = Math.max(0, at.top - this.reach);
      const end = at.bottom + this.reach;
      const area: Area = { left: 0, top, width, height: end - top };
      // Only the list, if that is all there is behind: what floats over it
      // stays where it is as it scrolls.
      const list = this.behind(at);
      if (list) this.scroll.from = list;
      this.motor.capturePage(
        list ?? this.page(),
        this.parts.frame.parentElement,
        area,
        this.origin,
        this.settings.background,
      );
      this.scroll.top = this.scroll.from?.scrollTop ?? 0;
      this.follow();
      this.captured = performance.now();
      this.pageStale = false;
    }
    if (this.inkStale) {
      const area: Area = {
        left: at.left - 12,
        top: at.top - 12,
        width: at.width + 24,
        height: at.height + 24,
      };
      this.motor.captureInk(this.parts.plain, this.parts.full, area, at);
      this.inkStale = false;
    }
    this.cost = performance.now() - start;
  }
  /** The list that scrolls behind the bar, when nothing lies between them. */
  private behind(at: DOMRect) {
    const { frame } = this.parts;
    const lists = [0.1, 0.5, 0.9].map((part) => {
      const under = document
        .elementsFromPoint(at.left + at.width * part, at.top + at.height / 2)
        .find((el) => !frame.parentElement?.contains(el));
      for (let el = under; el && !el.contains(frame); el = el.parentElement ?? undefined)
        if (
          el.scrollHeight > el.clientHeight + 1 &&
          /auto|scroll/.test(getComputedStyle(el).overflowY)
        )
          return el;
      return null;
    });
    return lists.every((el) => el === lists[0]) ? lists[0] : null;
  }
  private slide() {
    // Where the list is as it is painted: it may have moved since its event,
    // and what it moved would be lost from the picture for good.
    const top = this.scroll.from?.scrollTop ?? 0;
    this.motor.slid = top - this.scroll.top;
    this.motor.slidePage(
      this.scroll.from ?? this.page(),
      this.parts.frame.parentElement,
      this.origin,
      this.settings.background,
    );
    // All of it, unless there was nothing to paint.
    this.scroll.top = top - this.motor.slid;
    this.follow();
  }
  /** The picture goes along with the list, between one point and the next. */
  private follow() {
    if (this.gliding) this.motor.slid = this.glide.value - this.scroll.top;
  }
  /** Takes the page again a little later; what is there will do until then. */
  private retakeSoon(ms: number) {
    clearTimeout(this.later);
    this.later = window.setTimeout(() => {
      // The whole of it waits until nothing moves.
      if (this.busy && this.reach === NEAR && !this.changed)
        return this.retakeSoon(CALM);
      this.changed = false;
      this.pageStale = true;
      this.wake();
    }, ms);
  }
  /** The page looks otherwise since it was pictured. */
  private changed = false;
  private renew = () => {
    this.changed = true;
    // Never measured while it scrolls, which on the iPhone nudged the list by
    // itself (11/12): it is taken again once it stops (onScroll).
    if (performance.now() - this.scrolled < REST) return;
    const since = performance.now() - this.captured;
    const every = Math.min(CALM, this.cost * 8);
    this.retakeSoon(Math.max(0, every - since));
  };
  private onLate = (event: Event) => {
    const own = this.parts.frame.parentElement;
    if (!(event.target instanceof Node && own?.contains(event.target)))
      return this.renew();
    // The profile's photo, on its own tab, arrives after the bar and fades in.
    this.inkStale = true;
    this.wake();
  };
  private watch() {
    if (typeof MutationObserver === "undefined") return;
    const own = this.parts.frame.parentElement;
    this.changes = new MutationObserver((records) => {
      if (records.some((r) => !own?.contains(r.target))) this.renew();
    });
    this.changes.observe(this.page(), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }
  private onScroll = (event: Event) => {
    const el =
      event.target instanceof Element
        ? event.target
        : document.scrollingElement;
    if (!el) return;
    // Another screen's, over this one.
    if (this.parts.frame.closest("[data-page-below]")) return;
    // Nothing is measured of the list it already follows: it is moving.
    if (el !== this.scroll.from) {
      if (el.scrollHeight <= el.clientHeight) return;
      // It travels with that list, and so does what is behind it.
      if (el.contains(this.parts.frame)) return;
      if (el.getBoundingClientRect().bottom < this.frameAt.top) return;
      this.scroll.from = el;
      // What it had scrolled when pictured is not known: a new one.
      this.pageStale = true;
      this.scroll.top = el.scrollTop;
      this.glide.set(el.scrollTop);
    } else if (!this.gliding) this.glide.set(this.scroll.top + this.motor.slid);
    this.gliding = true;
    // What was loading or half drawn as it went by is taken again at the end.
    this.scrolled = performance.now();
    this.retakeSoon(REST);
    this.wake();
  };
  private onResize = () => {
    this.pageStale = this.inkStale = true;
    this.wake();
  };

  // ---- Frames -------------------------------------------------------------
  private wake = () => {
    if (this.frame || this.gone) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  };
  private tick = () => {
    this.frame = 0;
    const now = performance.now();
    // After a freeze (a section rendering) it goes on from where it was.
    const elapsed = clamp((now - this.last) / 1000, 0.001, 0.034);
    this.last = now;
    this.busy = this.motion.step(elapsed);
    const { motor } = this;
    if (this.gliding) {
      this.glide.step(this.scroll.from?.scrollTop ?? 0, elapsed);
      this.follow();
      this.gliding = !this.glide.still;
    }
    // Too far for the picture there is: all of it again.
    if (Math.abs(motor.drift) > this.reach - MARGIN) this.pageStale = true;
    const due = this.pageStale || this.inkStale;
    const far = Math.abs(motor.drift) > STRIP;
    const away = (due || far) && this.away();
    if (motor.works && !away) {
      if (due) this.picture();
      else if (far) this.slide();
    }
    // Turned dark or light meanwhile, its names are the old ones.
    const drawn = !(away && this.inkStale) && this.draw();
    const { canvas, frame } = this.parts;
    canvas.style.opacity = drawn ? "1" : "0";
    // The page's own bar shows only while there is no drawn one.
    frame.toggleAttribute("data-glass", drawn);
    if (this.busy || this.gliding) {
      this.frame = requestAnimationFrame(this.tick);
      this.last = now;
    }
  };
  private draw() {
    const { plan } = this.settings;
    const { centres } = plan;
    const at = {
      x: this.frameAt.left - this.origin.left,
      y: this.frameAt.top - this.origin.top,
    };
    const pose = this.motion.pose();
    this.motor.bend = this.settings.bendsAtRest ? 1 : pose.glow;
    return this.motor.draw(
      pose,
      at,
      plan,
      plan.faces ?? centres.map((c, i): [number, number] => [
        c,
        // Almost to its neighbour's middle: names are never cut.
        Math.min(
          c - (centres[i - 1] ?? -99),
          (centres[i + 1] ?? plan.width + 99) - c,
        ) * 0.62,
      ]),
    );
  }

  // ---- Fingers ------------------------------------------------------------
  private local(event: PointerEvent): [number, number] {
    return [
      event.clientX - this.frameAt.left,
      event.clientY - this.frameAt.top,
    ];
  }
  private onDown = (event: PointerEvent) => {
    if (this.pointer !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    this.pointer = event.pointerId;
    try {
      this.parts.frame.setPointerCapture(event.pointerId);
    } catch {
      // Already gone: its up or cancel event follows.
    }
    const { left, top } = this.frameAt;
    const { at } = this.place();
    // Somewhere else than when it was pictured: a keyboard, a turned phone.
    if (Math.abs(at.left - left) + Math.abs(at.top - top) > 1) this.pageStale = true;
    this.motion.down(...this.local(event));
    this.wake();
  };
  private onMove = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.motion.move(...this.local(event));
    this.wake();
  };
  private onUp = (event: PointerEvent) => {
    if (event.pointerId !== this.pointer) return;
    this.pointer = null;
    this.lastUp = performance.now();
    this.motion.move(...this.local(event));
    const tab = this.motion.up();
    if (tab !== this.settings.active) this.settings.choose(tab);
    this.wake();
  };
  private onCancel = (event: Event) => {
    if (this.pointer === null) return;
    if (event instanceof PointerEvent && event.pointerId !== this.pointer) return;
    // Handing the touch from a button over to the bar also reports a loss.
    if (event.type === "lostpointercapture" && event.target !== this.parts.frame)
      return;
    this.pointer = null;
    this.motion.up(true);
    this.wake();
  };
  private onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") this.onCancel(event);
  };
  /** The keyboard or a screen reader pressed a tab: not the end of a touch. */
  press(tab: number) {
    if (performance.now() - this.lastUp < 400 || this.pointer !== null) return;
    if (tab === this.settings.active) return;
    this.motion.go(tab);
    this.settings.choose(tab);
    this.wake();
  }
}
