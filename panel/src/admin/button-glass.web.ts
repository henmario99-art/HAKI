// Web only. The refracting edge of a round glass button (the "+" of a list),
// like the bottom bar's (dock-glass.ts): its rim bends what is behind it, as a
// thick drop does, and all of it is seen through the button's own colour.
// Drawn on a 2D canvas, not WebGL: every tab keeps its own button, and a WebGL
// context each would be too many on the iPhone.
import { useEffect, type RefObject } from "react";
import type { ButtonGlassLook } from "./button-glass";
import { DESKTOP_MIN_WIDTH } from "./desktop/use-desktop";
import { paintDom } from "./dock-paint";
import { ScrollGlide } from "./scroll-glide";

/** How deep the rim is (pt), how far it bends what is behind it, and how: the
 * curve of the menu's glass (menu-glass.web.ts). By the edge it folds back. */
const BAND = 20;
const BEND = 18;
const CURVE = 2.3;
/** How much of what is behind shows through the button's colour: by the rim,
 * and in the middle, under the sign. */
const SEEN = { rim: 0.34, middle: 0.14 };
/** Page pictured above and below the button, so a scroll can slide it. */
const REACH = 200;
/** Pictured again this long after a scroll stops (ms)... */
const CALM_MS = 320;
/** ...or before the slide runs out (pt). Never at every frame: measuring the
 * page while it scrolls nudged the list on the iPhone (dock-motion.ts). */
const RUN_OUT = 180;
/** How much it strengthens the colours behind, as the button's own glass. */
const SATURATION = 1.7;
/** How much of the soft picture is mixed in. */
const SOFT = 0.65;

type Pixel = {
  /** Where in the canvas (device pixels), and where it looks (pt). */
  at: number;
  x: number;
  y: number;
  alpha: number;
  seen: number;
  light: number;
};

type Colour = readonly [number, number, number];
type Look = { tint: Colour; ground: Colour; background: string; dark: boolean };
/** "#RRGGBB" as three numbers. */
const rgb = (hex: string): Colour => {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

class ButtonGlass {
  private canvas = document.createElement("canvas");
  private sharp = document.createElement("canvas");
  private soft = document.createElement("canvas");
  private sharpData: ImageData | null = null;
  private softData: ImageData | null = null;
  private pixels: Pixel[] = [];
  private size = { width: 0, height: 0 };
  private scale = 1;
  private scroller: Element | null = null;
  private top = 0;
  private by = 0;
  /** Where the list is between what the browser tells (scroll-glide.ts). */
  private glide = new ScrollGlide();
  private gliding = false;
  private last = 0;
  /** Seen when it was last pictured: the other tabs have one each. */
  private front = false;
  private frame = 0;
  private calm = 0;
  private changes: MutationObserver | null = null;
  private later: number[] = [];

  constructor(
    private host: HTMLElement,
    private readonly look: Look,
  ) {
    const style = this.canvas.style;
    style.position = "absolute";
    style.inset = "0";
    style.width = "100%";
    style.height = "100%";
    style.borderRadius = "50%";
    style.pointerEvents = "none";
    this.canvas.setAttribute("aria-hidden", "true");
    // Under the icon, over the button's own glass.
    host.insertBefore(this.canvas, host.querySelector("[data-liquid-ink]"));
    document.addEventListener("scroll", this.onScroll, true);
    window.addEventListener("resize", this.soon);
    if (typeof MutationObserver !== "undefined") {
      this.changes = new MutationObserver((records) => {
        if (records.every((r) => this.host.contains(r.target))) return;
        // Once it is quiet: never at each frame of something that moves.
        clearTimeout(this.calm);
        this.calm = window.setTimeout(this.soon, this.gliding ? CALM_MS : 120);
      });
      this.changes.observe(this.page(), {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
    }
    // Fonts and photos arrive a little after the screen.
    this.later = [0, 300, 1200].map((ms) => window.setTimeout(this.soon, ms));
  }

  dispose() {
    document.removeEventListener("scroll", this.onScroll, true);
    window.removeEventListener("resize", this.soon);
    this.changes?.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.calm);
    this.later.forEach((id) => clearTimeout(id));
    this.canvas.remove();
  }

  private page() {
    return document.getElementById("root") ?? document.body;
  }

  /** On screen, at rest, and not while a screen slides over it. */
  private visible() {
    const host = this.host;
    return (
      host.isConnected &&
      document.documentElement.dataset.paging === undefined &&
      !host.closest("[data-page-below], [aria-hidden='true']") &&
      host.getClientRects().length > 0 &&
      // The tabs that are not in front stay laid out, unseen.
      getComputedStyle(host).visibility === "visible" &&
      !matchMedia("(prefers-reduced-transparency: reduce)").matches
    );
  }

  private schedule(work: () => void) {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      work();
    });
  }
  private soon = () => {
    // Its frames are the scroll's until that ends.
    if (!this.gliding) return this.schedule(() => this.capture());
    clearTimeout(this.calm);
    this.calm = window.setTimeout(this.soon, CALM_MS);
  };

  private onScroll = (event: Event) => {
    const el =
      event.target instanceof Element
        ? event.target
        : document.scrollingElement;
    if (!el || !this.front || this.host.contains(el)) return;
    if (el !== this.scroller) {
      // Only a list that runs behind the button moves what it shows.
      const r = el.getBoundingClientRect();
      const b = this.host.getBoundingClientRect();
      if (
        r.bottom < b.top ||
        r.top > b.bottom ||
        el.scrollHeight <= el.clientHeight
      )
        return;
      this.scroller = el;
      this.top = el.scrollTop;
      this.glide.set(el.scrollTop);
    }
    if (!this.gliding) {
      this.gliding = true;
      this.last = performance.now();
      this.schedule(this.slide);
    }
    clearTimeout(this.calm);
    this.calm = window.setTimeout(this.soon, CALM_MS);
  };

  /** A frame of the scroll. */
  private slide = () => {
    const now = performance.now();
    const dt = Math.min(0.034, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.glide.step(this.scroller?.scrollTop ?? 0, dt);
    this.by = this.glide.value - this.top;
    if (Math.abs(this.by) > RUN_OUT) this.capture();
    else this.draw();
    this.gliding = this.front && !this.glide.still;
    if (this.gliding) this.schedule(this.slide);
  };

  /** Pictures what is behind the button, and where its rim looks. */
  private capture() {
    this.front = this.visible();
    if (!this.front) {
      this.canvas.style.opacity = "0";
      return;
    }
    // Swollen under a finger it is not where it rests: the next one, then.
    if (this.host.style.transform && this.host.style.transform !== "none")
      return;
    const rect = this.host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    // Blurred as it is, more dots do not show, and each frame costs half: at
    // 120 a second there are 8 ms for everything.
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const area = {
      left: rect.left,
      top: rect.top - REACH,
      width: rect.width,
      height: rect.height + REACH * 2,
    };
    try {
      paintDom(
        this.sharp,
        this.page(),
        area,
        scale,
        this.look.background,
        this.host,
      );
      const sctx = this.sharp.getContext("2d", { willReadFrequently: true });
      // A small picture, enlarged smoothly, is the soft one.
      this.soft.width = Math.max(1, Math.round(this.sharp.width / 6));
      this.soft.height = Math.max(1, Math.round(this.sharp.height / 6));
      const small = this.soft.getContext("2d");
      if (!sctx || !small) return;
      small.imageSmoothingQuality = "high";
      small.drawImage(this.sharp, 0, 0, this.soft.width, this.soft.height);
      const big = document.createElement("canvas");
      big.width = this.sharp.width;
      big.height = this.sharp.height;
      const bctx = big.getContext("2d", { willReadFrequently: true });
      if (!bctx) return;
      bctx.imageSmoothingQuality = "high";
      bctx.drawImage(this.soft, 0, 0, big.width, big.height);
      this.sharpData = sctx.getImageData(
        0,
        0,
        this.sharp.width,
        this.sharp.height,
      );
      this.softData = bctx.getImageData(0, 0, big.width, big.height);
    } catch {
      this.sharpData = this.softData = null;
      this.canvas.style.opacity = "0";
      return;
    }
    if (
      rect.width !== this.size.width ||
      rect.height !== this.size.height ||
      scale !== this.scale
    ) {
      this.size = { width: rect.width, height: rect.height };
      this.scale = scale;
      this.canvas.width = Math.round(rect.width * scale);
      this.canvas.height = Math.round(rect.height * scale);
      this.layout();
    }
    this.top = this.scroller?.scrollTop ?? 0;
    this.by = this.gliding ? this.glide.value - this.top : 0;
    this.draw();
    this.canvas.style.opacity = "1";
  }

  /** Each pixel of the rim: how much of it shows, and what it shows. */
  private layout() {
    const { width, height } = this.canvas;
    const s = this.scale;
    const radius = this.size.width / 2;
    const cx = this.size.width / 2;
    const cy = this.size.height / 2;
    // Light from above on the left, as on the bar.
    const sun = [-0.5, -0.87];
    this.pixels = [];
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const px = (i + 0.5) / s - cx;
        const py = (j + 0.5) / s - cy;
        const length = Math.hypot(px, py) || 1;
        const d = length - radius;
        if (d > 0.6) continue;
        const mask = 1 - smooth(-0.6, 0.6, d);
        if (mask <= 0) continue;
        const nx = px / length;
        const ny = py / length;
        const near = Math.min(1, Math.max(0, 1 + d / BAND));
        const inward = BEND * near ** CURVE;
        const lit = Math.pow(Math.abs(nx * sun[0] + ny * sun[1]), 2);
        this.pixels.push({
          at: (j * width + i) * 4,
          x: px + cx - nx * inward,
          y: py + cy - ny * inward,
          alpha: mask,
          seen: SEEN.middle + (SEEN.rim - SEEN.middle) * smooth(0, 0.6, near),
          light:
            smooth(-1.2, -0.5, d) *
            (0.04 + 0.16 * lit),
        });
      }
  }

  private draw() {
    const sharp = this.sharpData;
    const soft = this.softData;
    const ctx = this.canvas.getContext("2d");
    if (!sharp || !soft || !ctx || !this.canvas.width) return;
    const out = ctx.createImageData(this.canvas.width, this.canvas.height);
    const s = this.scale;
    const [tr, tg, tb] = this.look.tint;
    const [br, bg, bb] = this.look.ground;
    const w = sharp.width;
    const h = sharp.height;
    const row = w * 4;
    for (const p of this.pixels) {
      // Between four dots: a letter that bends has no steps.
      const x = Math.min(w - 1.01, Math.max(0, p.x * s - 0.5));
      const y = Math.min(
        h - 1.01,
        Math.max(0, (p.y + REACH + this.by) * s - 0.5),
      );
      const k = ((y | 0) * w + (x | 0)) * 4;
      const fx = x - (x | 0);
      const fy = y - (y | 0);
      const read = (i: number) => {
        const top = sharp.data[i] * (1 - fx) + sharp.data[i + 4] * fx;
        const low = sharp.data[i + row] * (1 - fx) + sharp.data[i + row + 4] * fx;
        return (top * (1 - fy) + low * fy) * (1 - SOFT) + soft.data[i] * SOFT;
      };
      let r = read(k);
      let g = read(k + 1);
      let b = read(k + 2);
      const { seen } = p;
      const l = 0.213 * r + 0.715 * g + 0.072 * b;
      // Over the bare page it is exactly the button's colour: only what differs
      // from the page is seen, in it, darker or lighter.
      r = tr + (l + (r - l) * SATURATION - br) * seen;
      g = tg + (l + (g - l) * SATURATION - bg) * seen;
      b = tb + (l + (b - l) * SATURATION - bb) * seen;
      r += (255 - r) * p.light;
      g += (255 - g) * p.light;
      b += (255 - b) * p.light;
      // putImageData takes straight (not premultiplied) alpha.
      out.data[p.at] = clamp(r);
      out.data[p.at + 1] = clamp(g);
      out.data[p.at + 2] = clamp(b);
      out.data[p.at + 3] = 255 * p.alpha;
    }
    ctx.putImageData(out, 0, 0);
  }
}

const clamp = (value: number) => Math.min(255, Math.max(0, value));
const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Gives the round button inside `ref` a rim that bends what is behind it. */
export function useButtonGlass(ref: RefObject<unknown>, look: ButtonGlassLook) {
  const { tint, background, dark } = look;
  useEffect(() => {
    const outer = ref.current as HTMLElement | null;
    // The button itself, which swells under a finger with its glass.
    const host = outer?.querySelector<HTMLElement>("[data-liquid]");
    if (!host || window.innerWidth >= DESKTOP_MIN_WIDTH) return;
    const glass = new ButtonGlass(host, {
      tint: rgb(tint),
      ground: rgb(background),
      background,
      dark,
    });
    return () => glass.dispose();
  }, [ref, tint, background, dark]);
}
