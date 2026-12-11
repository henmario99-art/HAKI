// Web only. The refracting edge of a round glass button (the "+" of a list),
// like the bottom bar's (dock-glass.ts): its rim shows what is just inside it,
// turned over, as a thick drop does. Its middle stays the button's own CSS
// glass. Drawn on a 2D canvas, not WebGL: every tab keeps its own button, and
// a WebGL context each would be too many on the iPhone.
import { useEffect, type RefObject } from "react";
import type { ButtonGlassLook } from "./button-glass";
import { paintDom } from "./dock-paint";

/** How deep the rim is (pt), as the bar's along its top and bottom. */
const BAND = 7;
/** Page pictured above and below the button, so a scroll can slide it. */
const REACH = 90;
/** Pictured again this long after a scroll stops (ms)... */
const CALM_MS = 120;
/** ...or before the slide runs out (pt). Never at every frame: measuring the
 * page while it scrolls nudged the list on the iPhone (dock-motion.ts). */
const RUN_OUT = 70;
/** How much it strengthens the colours behind, as the button's own glass. */
const SATURATION = 1.7;
/** How much of the soft picture is mixed in. */
const SOFT = 0.3;

type Pixel = {
  /** Where in the canvas (device pixels), and where it looks (pt). */
  at: number;
  x: number;
  y: number;
  alpha: number;
  light: number;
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
  private frame = 0;
  private calm = 0;
  private scrolled = 0;
  private changes: MutationObserver | null = null;
  private later: number[] = [];

  constructor(
    private host: HTMLElement,
    private readonly look: ButtonGlassLook,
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
        if (performance.now() - this.scrolled < CALM_MS) return;
        this.schedule(() => this.capture());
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
  private soon = () => this.schedule(() => this.capture());

  private onScroll = (event: Event) => {
    const el =
      event.target instanceof Element
        ? event.target
        : document.scrollingElement;
    if (!el || this.host.contains(el)) return;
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
    }
    this.by = el.scrollTop - this.top;
    this.scrolled = performance.now();
    this.schedule(() =>
      Math.abs(this.by) > RUN_OUT ? this.capture() : this.draw(),
    );
    clearTimeout(this.calm);
    this.calm = window.setTimeout(this.soon, CALM_MS);
  };

  /** Pictures what is behind the button, and where its rim looks. */
  private capture() {
    if (!this.visible()) {
      this.canvas.style.opacity = "0";
      return;
    }
    // Swollen under a finger it is not where it rests: the next one, then.
    if (this.host.style.transform && this.host.style.transform !== "none")
      return;
    const rect = this.host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = Math.min(3, window.devicePixelRatio || 1);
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
    this.by = 0;
    this.top = this.scroller?.scrollTop ?? 0;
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
        if (d > 0.6 || d < -BAND - 1.5) continue;
        const mask =
          smooth(-BAND - 1.5, -BAND + 0.5, d) * (1 - smooth(-0.6, 0.6, d));
        if (mask <= 0) continue;
        const nx = px / length;
        const ny = py / length;
        // Mirrored about the band's inner line: no seam with the middle.
        const inward = 2 * Math.max(0, BAND + Math.min(0, d));
        const lit = Math.pow(Math.abs(nx * sun[0] + ny * sun[1]), 2);
        this.pixels.push({
          at: (j * width + i) * 4,
          x: px + cx - nx * inward,
          y: py + cy - ny * inward,
          alpha: mask,
          light:
            smooth(-1.2, -0.5, d) *
            (this.look.dark ? 0.08 + 0.3 * lit : 0.06 + 0.5 * lit),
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
    const [tr, tg, tb, ta] = this.look.tint;
    const w = sharp.width;
    const h = sharp.height;
    for (const p of this.pixels) {
      const sx = Math.min(w - 1, Math.max(0, Math.round(p.x * s)));
      const sy = Math.min(
        h - 1,
        Math.max(0, Math.round((p.y + REACH + this.by) * s)),
      );
      const k = (sy * w + sx) * 4;
      let r = sharp.data[k] * (1 - SOFT) + soft.data[k] * SOFT;
      let g = sharp.data[k + 1] * (1 - SOFT) + soft.data[k + 1] * SOFT;
      let b = sharp.data[k + 2] * (1 - SOFT) + soft.data[k + 2] * SOFT;
      const l = 0.213 * r + 0.715 * g + 0.072 * b;
      r = l + (r - l) * SATURATION;
      g = l + (g - l) * SATURATION;
      b = l + (b - l) * SATURATION;
      r = r * (1 - ta) + tr * ta;
      g = g * (1 - ta) + tg * ta;
      b = b * (1 - ta) + tb * ta;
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
  const [r, g, b, a] = look.tint;
  useEffect(() => {
    const outer = ref.current as HTMLElement | null;
    if (!outer || typeof document === "undefined") return;
    // The button itself, which swells under a finger with its glass.
    const host = outer.querySelector<HTMLElement>("[data-liquid]") ?? outer;
    const glass = new ButtonGlass(host, {
      tint: [r, g, b, a],
      background: look.background,
      dark: look.dark,
    });
    return () => glass.dispose();
  }, [ref, r, g, b, a, look.background, look.dark]);
}
