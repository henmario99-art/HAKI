// Web only. Safari cannot refract the live page (no SVG backdrop filters), so
// the lens works on a picture of it: this paints the part of the DOM inside
// `area` onto a canvas. Only what the app uses is drawn: plain backgrounds,
// borders, text, icons (SVG) and same-origin photos.

export type Area = { left: number; top: number; width: number; height: number };

/** Points per dot of the picture that the strip at the top is blurred with. */
const STRIP = 5;

const px = (value: string) => parseFloat(value) || 0;
const visible = (color: string) =>
  color !== "transparent" && !/^rgba.*,\s*0\)$|\/\s*0\)$/.test(color);

function paintBox(
  ctx: CanvasRenderingContext2D,
  r: DOMRect,
  s: CSSStyleDeclaration,
) {
  const limit = Math.min(r.width, r.height) / 2;
  const radii = [
    s.borderTopLeftRadius,
    s.borderTopRightRadius,
    s.borderBottomRightRadius,
    s.borderBottomLeftRadius,
  ].map((value) =>
    Math.min(
      limit,
      value.endsWith("%") ? (px(value) / 100) * r.width : px(value),
    ),
  );
  const photo = s.backgroundImage.startsWith("url(");
  // A flat colour given as an image (glass-surface.web.tsx).
  const flat = /^linear-gradient\((.+), \1\)$/.exec(s.backgroundImage)?.[1];
  if (photo || flat || visible(s.backgroundColor)) {
    ctx.fillStyle = photo
      ? "rgba(140,140,140,.35)"
      : (flat ?? s.backgroundColor);
    ctx.beginPath();
    ctx.roundRect(r.left, r.top, r.width, r.height, radii);
    ctx.fill();
  }
  const top = px(s.borderTopWidth);
  const bottom = px(s.borderBottomWidth);
  const left = px(s.borderLeftWidth);
  const right = px(s.borderRightWidth);
  if (radii.some((radius) => radius > 2)) {
    if (top && s.borderTopStyle !== "none" && visible(s.borderTopColor)) {
      ctx.strokeStyle = s.borderTopColor;
      ctx.lineWidth = top;
      ctx.beginPath();
      ctx.roundRect(r.left + top / 2, r.top + top / 2, r.width - top, r.height - top, radii);
      ctx.stroke();
    }
    return;
  }
  const side = (style: string, color: string, x: number, y: number, w: number, h: number) => {
    if (!w || !h || style === "none" || !visible(color)) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  side(s.borderTopStyle, s.borderTopColor, r.left, r.top, r.width, top);
  side(s.borderBottomStyle, s.borderBottomColor, r.left, r.bottom - bottom, r.width, bottom);
  side(s.borderLeftStyle, s.borderLeftColor, r.left, r.top, left, r.height);
  side(s.borderRightStyle, s.borderRightColor, r.right - right, r.top, right, r.height);
}

function paintText(
  ctx: CanvasRenderingContext2D,
  node: Text,
  parent: Element,
  s: CSSStyleDeclaration,
) {
  const text = node.data;
  if (!text.trim() || !visible(s.color)) return;
  ctx.save();
  if (s.overflowX !== "visible") {
    const box = parent.getBoundingClientRect();
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.width, box.height);
    ctx.clip();
  }
  ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  ctx.fillStyle = s.color;
  ctx.textBaseline = "alphabetic";
  const range = document.createRange();
  const draw = (from: number, to: number) => {
    range.setStart(node, from);
    range.setEnd(node, to);
    const r = range.getClientRects()[0];
    if (!r || !r.width) return;
    const part = text.slice(from, to);
    const m = ctx.measureText(part);
    const ascent = m.fontBoundingBoxAscent;
    const baseline =
      r.top + (r.height - ascent - m.fontBoundingBoxDescent) / 2 + ascent;
    ctx.save();
    ctx.translate(r.left, baseline);
    if (m.width) ctx.scale(r.width / m.width, 1);
    ctx.fillText(part, 0, 0);
    ctx.restore();
  };
  range.selectNodeContents(node);
  if (range.getClientRects().length <= 1) draw(0, text.length);
  else
    for (const word of text.matchAll(/\S+/g))
      draw(word.index, word.index + word[0].length);
  ctx.restore();
}

function shapePath(el: Element) {
  const n = (name: string) => px(el.getAttribute(name) ?? "");
  const path = new Path2D();
  switch (el.tagName.toLowerCase()) {
    case "path":
      return new Path2D(el.getAttribute("d") ?? "");
    case "circle":
      path.arc(n("cx"), n("cy"), n("r"), 0, Math.PI * 2);
      return path;
    case "ellipse":
      path.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, Math.PI * 2);
      return path;
    case "rect":
      path.roundRect(n("x"), n("y"), n("width"), n("height"), n("rx"));
      return path;
    case "line":
      path.moveTo(n("x1"), n("y1"));
      path.lineTo(n("x2"), n("y2"));
      return path;
    case "polyline":
      return new Path2D(`M${el.getAttribute("points") ?? ""}`);
    case "polygon":
      return new Path2D(`M${el.getAttribute("points") ?? ""}Z`);
  }
  return null;
}

function paintSvg(ctx: CanvasRenderingContext2D, svg: Element) {
  for (const el of svg.querySelectorAll<SVGGraphicsElement>(
    "path,circle,ellipse,rect,line,polyline,polygon",
  )) {
    if (el.closest("defs,clipPath,mask")) continue;
    const path = shapePath(el);
    const m = el.getScreenCTM();
    if (!path || !m) continue;
    const s = getComputedStyle(el);
    ctx.save();
    ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.globalAlpha *= Number(s.opacity);
    if (s.fill !== "none" && !s.fill.startsWith("url") && visible(s.fill)) {
      ctx.fillStyle = s.fill;
      ctx.fill(path);
    }
    if (s.stroke !== "none" && !s.stroke.startsWith("url")) {
      ctx.strokeStyle = s.stroke;
      ctx.lineWidth = px(s.strokeWidth);
      ctx.lineCap = s.strokeLinecap as CanvasLineCap;
      ctx.lineJoin = s.strokeLinejoin as CanvasLineJoin;
      ctx.stroke(path);
    }
    ctx.restore();
  }
  // Details the bar's filled icons cut out with a mask (dock-icons.tsx).
  const cuts = svg.querySelectorAll("[data-cut] path");
  const m = (svg as SVGGraphicsElement).getScreenCTM();
  if (!cuts.length || !m) return;
  ctx.save();
  ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
  ctx.globalCompositeOperation = "destination-out";
  ctx.lineWidth = px(getComputedStyle(svg).strokeWidth);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const el of cuts) ctx.stroke(new Path2D(el.getAttribute("d") ?? ""));
  ctx.restore();
}

function paintImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  r: DOMRect,
) {
  const src = img.currentSrc || img.src;
  // A photo from another server would taint the canvas and block WebGL.
  const own =
    /^(data|blob):/.test(src) || src.startsWith(`${location.origin}/`);
  if (!own || !img.complete || !img.naturalWidth) {
    ctx.fillStyle = "rgba(140,140,140,.35)";
    ctx.fillRect(r.left, r.top, r.width, r.height);
    return;
  }
  const fit =
    getComputedStyle(img).objectFit === "contain" ? Math.min : Math.max;
  const scale = fit(r.width / img.naturalWidth, r.height / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h);
}

/** The strip of glass at the top of a screen (top-glass.web.tsx): what is
 * already painted under it, blurred and veiled. */
function paintStrip(ctx: CanvasRenderingContext2D, el: Element, r: DOMRect) {
  const { a: scale, e, f } = ctx.getTransform();
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(r.width / STRIP));
  small.height = Math.max(1, Math.round(r.height / STRIP));
  const to = small.getContext("2d");
  if (!to) return;
  to.imageSmoothingQuality = "high";
  to.drawImage(
    ctx.canvas,
    r.left * scale + e,
    r.top * scale + f,
    r.width * scale,
    r.height * scale,
    0,
    0,
    small.width,
    small.height,
  );
  ctx.drawImage(small, r.left, r.top, r.width, r.height);
  ctx.fillStyle = getComputedStyle(el).getPropertyValue("--veil");
  ctx.fillRect(r.left, r.top, r.width, r.height);
}

function walk(
  ctx: CanvasRenderingContext2D,
  el: Element,
  area: Area,
  skip: Element | null,
  root = false,
) {
  if (el === skip) return;
  // A tab that was just left is still painted, under the new one.
  if (
    el.ariaHidden === "true" &&
    el.querySelector('[data-testid$="active-screen"]')
  )
    return;
  const r = el.getBoundingClientRect();
  const empty = !r.width || !r.height;
  // Never the root: a list has rows past its own box, those about to come in.
  if (
    !root &&
    !empty &&
    (r.right < area.left ||
      r.left > area.left + area.width ||
      r.bottom < area.top ||
      r.top > area.top + area.height)
  )
    return;
  if (el.hasAttribute("data-top-glass")) {
    if (!empty && el.hasAttribute("data-on")) paintStrip(ctx, el, r);
    return;
  }
  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden" || s.opacity === "0")
    return;
  ctx.save();
  ctx.globalAlpha *= Number(s.opacity);
  const tag = el.tagName.toLowerCase();
  if (tag === "svg") paintSvg(ctx, el);
  else if (tag === "img") paintImage(ctx, el as HTMLImageElement, r);
  else if (tag !== "style" && tag !== "script" && tag !== "canvas") {
    if (!empty) paintBox(ctx, r, s);
    const radius = px(s.borderTopLeftRadius);
    if (!empty && s.overflowX !== "visible" && radius > 0) {
      // Inside the border, which the content never covers.
      const edge = px(s.borderTopWidth);
      const round = Math.min(r.width / 2, r.height / 2, radius) - edge;
      ctx.beginPath();
      ctx.roundRect(r.left + edge, r.top + edge, r.width - edge * 2, r.height - edge * 2, Math.max(0, round));
      ctx.clip();
    }
    // The bar at the top of a list that has passed under it goes over the rest.
    let over: Element | null = null;
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE)
        paintText(ctx, child as Text, el, s);
      else if (child.nodeType !== Node.ELEMENT_NODE) continue;
      else if ((child as Element).hasAttribute("data-over-glass"))
        over = child as Element;
      else walk(ctx, child as Element, area, skip);
    }
    if (over) walk(ctx, over, area, skip);
  }
  ctx.restore();
}

/** Paints `root` as it looks inside `area` (client coordinates). */
export function paintDom(
  canvas: HTMLCanvasElement,
  root: Element,
  area: Area,
  scale: number,
  background: string | null,
  skip: Element | null = null,
) {
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(scale, scale);
  ctx.translate(-area.left, -area.top);
  walk(ctx, root, area, skip, true);
}
