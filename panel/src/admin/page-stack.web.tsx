// Phone web only. Screens slide in over the previous one and back, like the
// native iOS 26 ones: the navigator only shows and hides them. Everything here
// moves on the compositor (Web Animations), so it stays smooth while React
// renders the screen that is arriving.
import { router } from "expo-router";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { DESKTOP_MIN_WIDTH } from "./desktop/use-desktop";
import { settling } from "./liquid-spring";
import { setTopColor } from "./native-feel";

/** Frequency of the slide (rad/s), without bounce: measured on the native one. */
const SPEED = 23.5;
/** The screen below moves this part of the width. */
const PARALLAX = 0.3;
/** Safari's own back gesture starts on the very edge: taken from it (pt). */
const EDGE = 16;
/** A pull starts after this much travel, clearly sideways. */
const START = 9;
const FRAME = 1 / 60;
const QUIET = "(prefers-reduced-motion: reduce)";

export const PAGE_CSS = `
[data-page-below] { display: flex !important; }
[data-page-below="all"], [data-page-below="list"] [data-page-list] { content-visibility: hidden; }
[data-page-under] { display: flex !important; }
[data-page-under], [data-page-under] [data-page-list] { content-visibility: visible !important; }
[data-page-over] { z-index: 2; box-shadow: 0 0 26px rgba(0,0,0,.055); }
[data-page-hold] { pointer-events: none; }
[data-page-pushed] { touch-action: pan-y; }
[data-page-edge] { position: absolute; left: 0; top: 0; bottom: 0; width: ${EDGE}px; z-index: 8; touch-action: none; }
html[data-paging] [data-bar-side] { visibility: hidden; }
html[data-paging] [data-bar-clone] { visibility: visible; }
#haki-bar-layer { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: clip; }
[data-bar-clone] { position: fixed !important; margin: 0 !important; }
[data-row] { transition: filter .34s ease-out; }
[data-row][data-lit] { filter: brightness(.94); transition-duration: .06s; }
[data-theme-dark] [data-row][data-lit] { filter: brightness(1.28); }
`;

const isPhone = () => window.innerWidth < DESKTOP_MIN_WIDTH;
const moves = () => isPhone() && !window.matchMedia(QUIET).matches;
const px = (value: number) => `translate3d(${value.toFixed(2)}px,0,0)`;

/** The frame of a screen in the navigator: the element it shows and hides. */
function frameOf(el: HTMLElement | null) {
  let frame = el?.parentElement ?? null;
  while (frame && !frame.style.display) frame = frame.parentElement;
  return frame;
}

/** The status bar, which is not part of the page, takes the colour of the
 * screen that is arriving: waiting for the navigator it keeps that of the one
 * that left, and shows as a cut at the top (ui.tsx marks every screen). */
function paintTopLike(frame: HTMLElement) {
  for (const el of frame.querySelectorAll<HTMLElement>("[data-haki-top]"))
    if (!el.dataset.hakiHidden && el.dataset.hakiTop)
      return setTopColor(el.dataset.hakiTop);
}

/** A covered screen is not taken out of the page, only skipped: its layout and
 * its scroll stay as they were, so coming back to it costs nothing. */
function cover(frame: HTMLElement) {
  if (!isPhone()) return;
  // A floating button and the bar stay drawn under the page: coming back, they
  // are there from the first frame. Their glass is the last thing to appear.
  frame.dataset.pageBelow = frame.querySelector("[data-floating]")
    ? "list"
    : "all";
}

interface Page {
  frame: HTMLElement;
}
/** Screens of the root navigator, from the first to the top one. */
const pages: Page[] = [];

/** One slide: the page comes over the one below, each with its own bottom bar
 * and nothing between them but a soft shade. `at` runs from 0 (the page is out of sight) to 1 (in place). */
class Slide {
  private running: Animation[] = [];
  private layer: HTMLElement | null = null;
  private bar: { el: HTMLElement; arriving: boolean }[] = [];
  private width = window.innerWidth;
  private done = false;
  at: number;

  constructor(
    readonly over: HTMLElement,
    readonly under: HTMLElement,
    at: number,
  ) {
    this.at = at;
    document.documentElement.dataset.paging = "";
    under.dataset.pageUnder = "";
    over.dataset.pageOver = "";
    this.pinBar();
  }

  /** The glass buttons of the top bar stay where they are and turn into those
   * of the other screen. Copies: the real ones travel inside their screen. */
  private pinBar() {
    const layer = document.createElement("div");
    layer.id = "haki-bar-layer";
    layer.ariaHidden = "true";
    const copy = (frame: HTMLElement, arriving: boolean) => {
      const home = frame.getBoundingClientRect();
      for (const el of frame.querySelectorAll<HTMLElement>("[data-bar-side]")) {
        // Hidden with its tab: not even measured, which would lay it all out.
        if (el.closest('[data-haki-hidden="tab"]')) continue;
        const r = el.getBoundingClientRect();
        // Scrolled away with its header.
        if (!r.width || r.bottom < 6 || !el.checkVisibility?.()) continue;
        const fading = el.closest<HTMLElement>("[data-header-fade]");
        if (fading?.style.visibility === "hidden") continue;
        const clone = el.cloneNode(true) as HTMLElement;
        clone.removeAttribute("data-testid");
        clone.dataset.barClone = "";
        clone.style.cssText += `;left:${r.left - home.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;transform:none;opacity:0`;
        layer.append(clone);
        this.bar.push({ el: clone, arriving });
      }
    };
    copy(this.under, false);
    copy(this.over, true);
    document.body.append(layer);
    this.layer = layer;
  }

  /** Until it is over, a tap reaches neither screen: going through the one
   * that arrives, it would open something of the one below. */
  shield() {
    if (this.layer) this.layer.style.pointerEvents = "auto";
  }

  /** What every moving part looks like with the page at `at`. */
  private looks(at: number) {
    const off = this.width * (1 - at);
    const back = -this.width * PARALLAX * at;
    const parts: [HTMLElement, Keyframe][] = [
      [this.over, { transform: px(off) }],
      [this.under, { transform: px(back) }],
    ];
    for (const { el, arriving } of this.bar) {
      // Both are seen half-melted around the middle.
      const seen = arriving ? at : 1 - at;
      const shown = Math.min(1, Math.max(0, seen * 2.2 - 0.6));
      parts.push([
        el,
        {
          opacity: shown,
          filter: `blur(${((1 - shown) * 3).toFixed(2)}px)`,
          transform: `scale(${(0.9 + 0.1 * shown).toFixed(3)})`,
        },
      ]);
    }
    return parts;
  }

  /** Follows a finger. */
  place(at: number) {
    this.at = Math.min(1, Math.max(0, at));
    for (const [el, look] of this.looks(this.at)) Object.assign(el.style, look);
  }

  /** Goes the rest of the way, at `pull` widths per second to begin with. */
  settle(to: 0 | 1, pull: number, then: () => void) {
    paintTopLike(to ? this.over : this.under);
    const from = this.at;
    const gap = to - from;
    const frames: number[] = [];
    // Speed towards the end, in parts of what is left.
    const eager = gap ? Math.max(-4, Math.min(60, pull / gap)) : 0;
    for (let t = 0; t < 0.9; t += FRAME) {
      const left = settling(SPEED, t, eager);
      frames.push(to - gap * left);
      // Out of sight a little before: the page it leaves answers sooner.
      if (t > 0.1 && Math.abs(gap * left) < (to ? 0.0012 : 0.004)) break;
    }
    frames.push(to);
    const clamped = frames.map((at) => Math.min(1, Math.max(0, at)));
    const steps = clamped.map((at) => this.looks(at));
    const timing: KeyframeAnimationOptions = {
      duration: (clamped.length - 1) * FRAME * 1000,
      easing: "linear",
      fill: "forwards",
    };
    this.running = steps[0].map(([el], part) =>
      el.animate(
        steps.map((looks) => looks[part][1]),
        timing,
      ),
    );
    this.at = to;
    // A page in the background never reports the end of its animations.
    const safety = setTimeout(end, Number(timing.duration) + 160);
    let ended = false;
    function end() {
      if (ended) return;
      ended = true;
      clearTimeout(safety);
      then();
    }
    this.running[0].finished.then(end, () => clearTimeout(safety));
  }

  /** Leaves both screens as the navigator wants them. */
  finish() {
    if (this.done) return;
    this.done = true;
    this.running.forEach((animation) => animation.cancel());
    this.layer?.remove();
    delete this.under.dataset.pageUnder;
    delete this.over.dataset.pageOver;
    delete this.over.dataset.pageHold;
    for (const el of [this.over, this.under]) el.style.transform = "";
    delete document.documentElement.dataset.paging;
  }
}

let slide: Slide | null = null;
/** The screen on top is already out of sight: closing it is not shown. */
let silent = false;
/** Frames that left in this commit, and whether one arrived in it too. */
let leaving: { frame: HTMLElement; home: HTMLElement; scrolls: number[] }[] =
  [];
let arrived = false;

function endSlide() {
  slide?.finish();
  slide = null;
}

function show(over: HTMLElement, under: HTMLElement) {
  endSlide();
  const own = (slide = new Slide(over, under, 0));
  // Not a finger on it until it is in place.
  over.dataset.pageHold = "";
  own.shield();
  own.place(0);
  // The first frame of a new screen is the costly one: move from the next.
  requestAnimationFrame(() => {
    if (slide === own)
      own.settle(1, 0, () => {
        if (slide === own) endSlide();
      });
  });
}

/** The removed screen itself, put back for a moment, slides out. */
function hide(frame: HTMLElement, home: HTMLElement, scrolls: number[]) {
  endSlide();
  const under = pages.at(-1)?.frame;
  if (!under) return;
  frame.style.setProperty("display", "flex", "important");
  frame.dataset.pageHold = "";
  frame.ariaHidden = "true";
  frame.inert = true;
  home.append(frame);
  [...frame.querySelectorAll("*")].forEach((el, i) => {
    if (scrolls[i]) el.scrollTop = scrolls[i];
  });
  const own = (slide = new Slide(frame, under, 1));
  const drop = () => {
    frame.remove();
    if (slide === own) endSlide();
  };
  own.shield();
  own.place(1);
  requestAnimationFrame(() => {
    if (slide === own) own.settle(0, 0, drop);
    else frame.remove();
  });
}

function flush() {
  const gone = leaving;
  const replaced = arrived;
  leaving = [];
  arrived = false;
  if (silent) {
    silent = false;
    endSlide();
    return;
  }
  // Several at once (back to the first screen): only the top one is seen.
  const top = gone.at(-1);
  if (!top) return;
  if (replaced || !moves()) endSlide();
  else hide(top.frame, top.home, top.scrolls);
}

/** The screen slides out first and is closed once out of sight, so nothing
 * renders while it moves. */
function leave(frame: HTMLElement, moved: Slide, speed: number) {
  moved.settle(0, -speed, () => {
    if (slide !== moved) return;
    silent = true;
    if (router.canGoBack()) router.back();
    // Something kept the screen open (unsaved changes): it comes back.
    setTimeout(() => {
      if (slide !== moved || !pages.some((p) => p.frame === frame)) return;
      silent = false;
      moved.settle(1, 0, () => {
        if (slide === moved) endSlide();
      });
    }, 500);
  });
}

/** Back, from a button. */
export function goBack() {
  const top = pages.at(-1)?.frame;
  const under = pages.at(-2)?.frame;
  if (!top || !under || !moves() || !router.canGoBack()) return router.back();
  if (slide) endSlide();
  const own = (slide = new Slide(top, under, 1));
  top.dataset.pageHold = "";
  own.shield();
  own.place(1);
  leave(top, own, 0);
}

/** A screen takes its place among the others. Returns how it leaves. */
function enter(frame: HTMLElement, home: HTMLElement, edge: HTMLElement | null) {
  const page: Page = { frame };
  // In the order of the page, not of arrival: opened on an inner address, the
  // first screen can arrive after the one on top of it.
  const at = pages.findIndex(
    (p) =>
      frame.compareDocumentPosition(p.frame) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  );
  if (at >= 0) {
    pages.splice(at, 0, page);
    cover(frame);
    return () => {
      pages.splice(pages.indexOf(page), 1);
      if (slide?.under === frame) endSlide();
    };
  }
  const below = pages.at(-1);
  pages.push(page);
  arrived = true;
  queueMicrotask(() => {
    arrived = false;
  });
  const release = below ? pullable(frame, edge) : undefined;
  if (below && !leaving.length && moves()) show(frame, below.frame);
  if (below) cover(below.frame);
  return () => {
    release?.();
    const wasTop = pages.at(-1) === page;
    pages.splice(pages.indexOf(page), 1);
    const top = pages.at(-1)?.frame;
    if (wasTop && top) delete top.dataset.pageBelow;
    if (!leaving.length) queueMicrotask(flush);
    // Read while it is still in the page: leaving it loses them.
    const scrolls =
      wasTop && !silent && moves()
        ? [...frame.querySelectorAll("*")].map((el) => el.scrollTop)
        : [];
    if (wasTop) leaving.push({ frame, home, scrolls });
    else if (slide?.under === frame) endSlide();
  };
}

/** Around every screen of the root navigator. */
export function PageLayout({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = frameOf(ref.current);
    const home = frame?.parentElement;
    if (!frame || !home) return;
    // Prepared in advance and not open: it must not cover the one being seen.
    if (frame.style.display === "none" && !frame.nextElementSibling) {
      let leavePage: (() => void) | undefined;
      const shown = new MutationObserver(() => {
        if (frame.style.display === "none") return;
        shown.disconnect();
        leavePage = enter(frame, home, edge.current);
      });
      shown.observe(frame, { attributeFilter: ["style"] });
      return () => {
        shown.disconnect();
        leavePage?.();
      };
    }
    return enter(frame, home, edge.current);
  }, []);
  return (
    <div ref={ref} style={{ display: "contents" }}>
      {children}
      <div ref={edge} data-page-edge="" aria-hidden />
    </div>
  );
}

// ---- The finger ----------------------------------------------------------

/** Something under the finger takes sideways drags itself. */
function ownsDrags(target: Element, frame: HTMLElement) {
  for (
    let el: Element | null = target;
    el && el !== frame;
    el = el.parentElement
  ) {
    if (el.matches("input, textarea, [data-liquid='free'], [role='slider']"))
      return true;
    const s = getComputedStyle(el);
    if (s.touchAction === "none" || s.touchAction === "pan-y") return true;
    if (
      el.scrollWidth > el.clientWidth + 1 &&
      (s.overflowX === "auto" || s.overflowX === "scroll")
    )
      return true;
  }
  return false;
}

/** A sideways pull anywhere on a screen takes it away. */
function pullable(frame: HTMLElement, edge: HTMLElement | null) {
  let pull: {
    id: number;
    x: number;
    y: number;
    /** It began on the strip that covers the edge. */
    onEdge: boolean;
    slide: Slide | null;
    grip: number;
    trail: { x: number; time: number }[];
  } | null = null;
  // Vertical drags scroll on their own: these listeners never delay them.
  frame.dataset.pagePushed = "";

  const onStart = (event: TouchEvent) => {
    if (pull || slide || event.touches.length > 1 || !isPhone()) return;
    if (pages.length < 2 || pages.at(-1)?.frame !== frame) return;
    if (!(event.target instanceof Element)) return;
    // A panel of its own has it (the open cart): first that one goes.
    if (frame.querySelector("[data-page-held]")) return;
    const onEdge = event.target === edge;
    if (!onEdge && ownsDrags(event.target, frame)) return;
    const touch = event.touches[0];
    pull = {
      id: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      onEdge,
      slide: null,
      grip: 0,
      trail: [],
    };
  };
  const onMove = (event: TouchEvent) => {
    const own = pull;
    if (!own) return;
    const touch = [...event.changedTouches].find(
      (t) => t.identifier === own.id,
    );
    if (!touch) return;
    const dx = touch.clientX - own.x;
    const dy = touch.clientY - own.y;
    if (!own.slide) {
      if (Math.abs(dy) > START && Math.abs(dy) > dx) {
        pull = null;
        return;
      }
      if (dx < START || dx < Math.abs(dy) * 1.4) return;
      const under = pages.at(-2)?.frame;
      if (!under || slide) {
        pull = null;
        return;
      }
      (document.activeElement as HTMLElement | null)?.blur?.();
      own.grip = touch.clientX;
      own.slide = slide = new Slide(frame, under, 1);
    }
    own.trail.push({ x: touch.clientX, time: event.timeStamp });
    if (own.trail.length > 6) own.trail.shift();
    own.slide.place(1 - (touch.clientX - own.grip) / window.innerWidth);
  };
  const onEnd = (event: TouchEvent) => {
    const own = pull;
    if (!own) return;
    const touch = [...event.changedTouches].find(
      (t) => t.identifier === own.id,
    );
    if (!touch) return;
    pull = null;
    const lifted = event.type === "touchend";
    if (!own.slide) {
      if (own.onEdge && lifted) pressUnder(touch);
      return;
    }
    const moved = own.slide;
    const first =
      own.trail.find((p) => event.timeStamp - p.time < 90) ?? own.trail[0];
    const last = own.trail.at(-1)!;
    const time = Math.max(8, last.time - first.time) / 1000;
    // A finger that stopped before leaving has no speed.
    const speed =
      event.timeStamp - last.time > 60
        ? 0
        : (last.x - first.x) / time / window.innerWidth;
    const stay = () => {
      moved.settle(1, -speed, () => {
        if (slide === moved) endSlide();
      });
    };
    if (!lifted || 1 - moved.at + speed * 0.18 < 0.5) return stay();
    leave(frame, moved, speed);
  };
  /** A tap on the strip is for what it covers. */
  const pressUnder = ({ clientX, clientY }: Touch) => {
    if (!edge) return;
    edge.style.display = "none";
    const el = document.elementFromPoint(clientX, clientY);
    edge.style.display = "";
    el?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  };
  // Safari must not start its own gesture there.
  const keep = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
  };
  const passive = { passive: true };
  edge?.addEventListener("touchstart", keep, { passive: false });
  frame.addEventListener("touchstart", onStart, passive);
  frame.addEventListener("touchmove", onMove, passive);
  frame.addEventListener("touchend", onEnd, passive);
  frame.addEventListener("touchcancel", onEnd, passive);
  return () => {
    edge?.removeEventListener("touchstart", keep);
    frame.removeEventListener("touchstart", onStart);
    frame.removeEventListener("touchmove", onMove);
    frame.removeEventListener("touchend", onEnd);
    frame.removeEventListener("touchcancel", onEnd);
  };
}

/** Rows of a list light up under the finger, and stay lit while the screen
 * they open is on top. */
export function installPageStack() {
  let lit: HTMLElement | null = null;
  let start = { x: 0, y: 0, depth: 0 };
  let timer = 0;

  const unlight = () => {
    clearTimeout(timer);
    lit?.removeAttribute("data-lit");
    lit = null;
  };
  const onDown = (event: PointerEvent) => {
    unlight();
    if (!(event.target instanceof Element) || !isPhone()) return;
    if (!event.target.closest("[data-press='row']")) return;
    const row = event.target.closest<HTMLElement>("[data-row]");
    if (!row) return;
    lit = row;
    start = { x: event.clientX, y: event.clientY, depth: pages.length };
    // A touch that scrolls the list must not flash the row.
    timer = window.setTimeout(() => row.setAttribute("data-lit", ""), 60);
  };
  const onMove = (event: PointerEvent) => {
    if (!lit || pages.length > start.depth) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9)
      unlight();
  };
  /** Until its screen closes. */
  const watch = (row: HTMLElement) => {
    if (lit !== row) return;
    if (pages.length > start.depth)
      timer = window.setTimeout(() => watch(row), 120);
    else unlight();
  };
  const onUp = () => {
    const row = lit;
    if (!row) return;
    clearTimeout(timer);
    row.setAttribute("data-lit", "");
    // The tap opens its screen right after the finger leaves.
    timer = window.setTimeout(() => watch(row), 300);
  };
  document.addEventListener("pointerdown", onDown, { passive: true });
  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerup", onUp, { passive: true });
  document.addEventListener("pointercancel", unlight, { passive: true });
  return () => {
    unlight();
    endSlide();
    document.removeEventListener("pointerdown", onDown);
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", unlight);
  };
}
