// Web only. The glass of the bottom bar: the refracting edge of the bar itself
// and the lens that travels over it. Drawn with WebGPU where the browser has
// it (dock-gpu.ts), otherwise with WebGL; never with Chromium-only filters.
// See dock.web.tsx.
import { GPU_FLOATS, GpuLens, lensWgsl } from "./dock-gpu";
import { paintDom, type Area } from "./dock-paint";

/** `?gpu=0` in the address draws it with WebGL, to compare. Read as the app
 * loads, before the router tidies the address. */
const NO_GPU = (() => {
  if (typeof location === "undefined") return false;
  try {
    if (/[?&]gpu=0/.test(location.search)) sessionStorage.setItem("haki-gpu", "0");
    if (/[?&]gpu=1/.test(location.search)) sessionStorage.removeItem("haki-gpu");
    return sessionStorage.getItem("haki-gpu") === "0";
  } catch {
    return false;
  }
})();

/** Room around the bar for the grown capsule and its shadow. */
export const GLASS_MARGIN = 26;
/** Page pictured above and below that, so scrolling can slide the picture. */
const REACH = 130;

type GlassPose = {
  /** Centre of the capsule, from the left edge of the bar. */
  x: number;
  width: number;
  height: number;
  /** 0 = resting capsule (drawn by the page), 1 = all glass. */
  lift: number;
  /** How much it enlarges the tab under it. */
  zoom: number;
  /** -1…1: where the capsule is heading and how fast. */
  motion: number;
  /** How much the whole bar has grown, and its sideways pull. */
  swell: number;
  shift: number;
  /** Presence of the page's picture: 0 = only the page's own colour. */
  page: number;
  /** Points the page has scrolled since it was pictured. */
  scroll: number;
  bar: { width: number; height: number };
  /** How far the light has moved from above-left (finger, tilt), in x and y. */
  light: [number, number];
  /** How wide the neck joining lens and bar is, in points: 0 once it is up. */
  neck: number;
  /** Each tab's centre, left and right, and the height of their icons. */
  tabs: number[];
};

/** How opaque the bar's glass is; dock.web.tsx paints its middle. */
// As WhatsApp's bar on Mario's video (10/12): what is behind shows through
// pale and soft, a milky veil of about 60 % (black text behind reads 176/255).
export const glassTint = (dark: boolean) => (dark ? 0.6 : 0.6);
/** How white the lens is inside: the bar's own white, nearly opaque, so only
 * the bar's icons show in it, never the page behind (WhatsApp, Mario's video
 * of 29/11, 10/12). */
const LENS_CLEAR = 0.94;
/** How much it strengthens the colours behind, there and here. */
export const SATURATION = 1.5;

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
#define LENS_CLEAR ${LENS_CLEAR.toFixed(2)}
precision highp float;
uniform sampler2D uPage, uBlur, uInk;
uniform vec2 uRegion, uBar, uCenter, uHalf, uView, uLight;
uniform float uNeck, uScale, uMargin, uLift, uMotion, uDark, uReach, uScroll, uZoom, uTint, uSeen;
uniform vec3 uGround;
// Centre, left and right of each tab.
uniform vec3 uTabs[8];

float box(vec2 p, vec2 h, float r) {
  r = min(r, min(h.x, h.y));
  vec2 q = abs(p) - h + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
vec2 normalOf(vec2 p, vec2 h, float r) {
  vec2 e = vec2(1.5, 0.);
  vec2 g = vec2(box(p + e.xy, h, r) - box(p - e.xy, h, r),
                box(p + e.yx, h, r) - box(p - e.yx, h, r));
  return g / max(length(g), .001);
}
// How milky the glass is where it is drawn: the lens is clearer than the bar.
float tint;
// 1 inside the held lens: there the page shows sharp, not frosted.
float clearness;
// Two shapes melted into one, with a rounded neck k wide between them.
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / max(k, .001);
  return min(a, b) - h * h * k * .25;
}
// Where the light comes from: above on the left, moved by finger and tilt.
vec2 lightDir() { return normalize(vec2(-.5, -.87) + uLight); }
vec3 material() { return mix(vec3(1.), vec3(.1, .107, .103), uDark); }
// Thickness of a rounded glass edge: flat, then falling away at the rim.
float bezel(float t) { return 1. - sqrt(max(0., 1. - t * t)); }

// The picture of the page, or its plain colour while there is no fresh one.
vec3 pageAt3(vec2 uv) { return mix(uGround, texture2D(uPage, uv).rgb, uSeen); }
vec3 blurAt3(vec2 uv) { return mix(uGround, texture2D(uBlur, uv).rgb, uSeen); }

// The page picture is larger than the bar and does not grow with it.
vec2 pageAt(vec2 p) {
  vec2 mid = uRegion * .5;
  vec2 q = mid + (p - mid) * uView.x;
  q.x += uView.y;
  q.y += uScroll + uReach;
  return clamp(q / vec2(uRegion.x, uRegion.y + 2. * uReach), 0., 1.);
}

// The bar's own glass: nearly clear, and its edge squeezes the page in
// towards the rim like a thick drop. Never so hard that it folds over: that
// would show what is under the bar again, upside down and readable.
vec3 glass(vec2 p, float d, vec2 n) {
  float s = uBar.y / 62.;
  float t = clamp(1. + d / (13. * s), 0., 1.);
  // Its slope stays under one, so every point of the rim shows a different
  // point of the page, in order.
  // Under the lens nothing behind is bent (Mario, 10/12): only the bar's own.
  vec2 uv = pageAt(p - n * t * t * 6.2 * s * (1. - clearness));
  // Squeezed, the page also smears: softer the nearer the rim.
  vec3 color = mix(pageAt3(uv), blurAt3(uv), (.28 + .5 * t) * (1. - clearness));
  // The middle of the bar is the browser's: the same colours, so that the
  // two meet without a seam.
  color = clamp(mix(vec3(dot(color, vec3(.213, .715, .072))), color, ${SATURATION.toFixed(2)}), 0., 1.);
  float rim = exp(d / 9.) * smoothstep(-8.4, -.5, d / s);
  return mix(color, material(), mix(tint, .78, rim * .55 * (1. - .85 * clearness)));
}

// Page and bar at one point, without the tabs.
vec3 ground(vec2 p) {
  vec2 q = p - uMargin - uBar * .5;
  float r = uBar.y * .5;
  float d = box(q, uBar * .5, r);
  vec3 color = pageAt3(pageAt(p));
  if (d < .6) color = mix(color, glass(p, d, normalOf(q, uBar * .5, r)), 1. - smoothstep(-.6, .6, d));
  // Where the lens bulges past the bar it is white too: the page never shows.
  color = mix(color, material(), clearness * LENS_CLEAR * smoothstep(-.6, .6, d));
  // The bar's outline, stronger below; gone inside the lens.
  float line = (1. - smoothstep(.1, .8, abs(d))) * mix(.06, .16, smoothstep(0., r, q.y)) * (1. - clearness);
  return mix(color, vec3(.35 * uDark), line);
}

// The tabs as the lens shows them: filled, each a little larger.
vec4 strokes(vec2 p) {
  vec4 ink = vec4(0.);
  for (int i = 0; i < 8; i++) {
    vec3 tab = uTabs[i];
    if (tab.z <= tab.y) break;
    vec2 q = p - uMargin;
    vec2 c = vec2(tab.x, uBar.y * .5);
    q = c + (q - c) / uZoom;
    if (q.x < tab.y || q.x > tab.z) continue;
    vec4 s = texture2D(uInk, clamp((q + uMargin) / uRegion, 0., 1.));
    ink = s + ink * (1. - s.a);
  }
  return ink;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRegion.y * uScale - gl_FragCoord.y) / uScale;
  vec4 result = vec4(0.);
  tint = uTint;
  clearness = 0.;

  // The bar's edge: only its rim is drawn, the middle is the page's own blur.
  vec2 bq = p - uMargin - uBar * .5;
  float br = uBar.y * .5;
  float bd = box(bq, uBar * .5, br);
  // The bar's rim no longer bends the page behind while the bubble is up:
  // the bubble deforms only what is in the bar (Mario, 10/12).
  if (false && bd < 1. && bd > -14.) {
    vec2 bn = normalOf(bq, uBar * .5, br);
    // Never as deep as the tabs, which are under it.
    // Only while the bubble is open: at rest the page under the bar is never bent.
    float mask = smoothstep(-10.4, -8.4, bd * 62. / uBar.y) * (1. - smoothstep(-.6, .6, bd)) * uLift;
    vec3 color = glass(p, bd, bn);
    // Light on the very edge.
    float lit = pow(abs(dot(bn, lightDir())), 2.);
    float edge = smoothstep(-1.2, -.5, bd);
    color = mix(color, vec3(1.), edge * mix(.06 + .5 * lit, .08 + .3 * lit, uDark));
    result = vec4(color * mask, mask);
  }

  if (uLift > .001) {
    // Up, the drop fills with the bar's white: the page behind stays hidden.
    tint = mix(uTint, LENS_CLEAR, uLift);
    clearness = uLift;
    vec2 q = p - uCenter;
    float radius = 38.;
    float own = box(q, uHalf, radius);
    // Where it bulges past the bar it stays joined to it by a neck, like a
    // drop on a surface, melting back into it as it sinks.
    float d = mix(own, smin(own, bd, uNeck), smoothstep(-2., 1., bd));
    // Soft shadow, dropped below the lens.
    float below = box(q - vec2(0., 10.), uHalf - 6., radius);
    float shade = uLift * mix(.07, .3, uDark) * (1. - smoothstep(-3., 14., below));
    float body = 1. - smoothstep(-.5, .5, d);
    if (d < 26.) {
      vec4 over = vec4(0., 0., 0., shade * (1. - body));
      if (body > 0.) {
        vec2 n = normalOf(q, uHalf, radius);
        float t = clamp(1. + d / 15., 0., 1.);
        // A lower lens has a thinner edge, below most of all: the labels stay
        // readable while the icons run into the edge above.
        float low = min(1., uHalf.y / 38.5);
        float thin = mix(sqrt(low), max(.3, 2. * low - 1.), max(0., n.y));
        // Near the rim the icons curve with the glass, like the native lens
        // (WhatsApp, 10/12): bent, not enlarged; the middle keeps their size.
        float bend = pow(clamp(1. + d / (12. * thin), 0., 1.), 1.35) * 15. * thin;
        // What is below bends outwards, except at the very edge.
        float depth = max(0., -d);
        // A dome, not a flat pane: it enlarges most in the middle and less and
        // less towards the rim, with no step between the two.
        float dome = 1. - .09 * uLift * sqrt(clamp(depth / max(uHalf.y, 1.), 0., 1.));
        // The icons are not enlarged nor dragged: only their colour splits
        // towards the rim. The page under them still bends.
        vec2 unbent = p;
        // As the lens passes over an icon its colours come apart, more
        // towards the lens's sides and the faster it goes; its black stays.
        vec2 across = q / max(uHalf, vec2(1.));
        vec2 split = (vec2(across.x * (1.2 + 2. * abs(uMotion)), across.y * .6) + vec2(uMotion * 1.5, 0.)) * uLift;
        p = uCenter + q * dome;
        float wet = 1. - smoothstep(0., 4., own);
        vec3 color;
        // Soft shade inside, above and on the sides; white on the very edge.
        // Its thickness shows as a grey band inside the rim all round, so it
        // reads as a drop on the bar, not the bar growing (Mario, 10/12).
        float ring = exp(-pow((depth - 7.) / 4.5, 2.)) * mix(.15, .14, uDark) * mix(.6, 1., smoothstep(.55, -.4, n.y)) * uLift;
        float wash = smoothstep(-3.5, -.5, d) * mix(.1, .05, uDark) * (.4 + .6 * abs(n.y)) * uLift;
        if (depth > 20.) {
          vec3 under = mix(ground(unbent), vec3(.2 * uDark), ring);
          vec4 ir = strokes(unbent + split);
          vec4 ig = strokes(unbent);
          vec4 ib = strokes(unbent - split);
          color = vec3(
            under.r * (1. - ir.a) + ir.r,
            under.g * (1. - ig.a) + ig.g,
            under.b * (1. - ib.a) + ib.b);
        } else {
          // A small spectrum: each colour bends a little differently.
          vec3 sum = vec3(0.), weight = vec3(0.);
          for (int i = 0; i < 9; i++) {
            float k = float(i) / 8.;
            vec3 w = max(vec3(0.), 1. - abs(vec3(k) - vec3(.1, .5, .9)) * 1.9);
            float turn = (k - .5) * 2.;
            // The neck is thin glass: it barely bends what is under it.
            vec4 ink = strokes(unbent - (n * bend + turn * (n * t * t * 2.6 + split)) * uLift * wet);
            vec3 c = ground(unbent);
            c = mix(mix(c, vec3(.2 * uDark), ring), vec3(1.), wash);
            sum += (c * (1. - ink.a) + ink.rgb) * w;
            weight += w;
          }
          color = sum / weight;
        }
        // Resting tint, gone once lifted.
        color = mix(color, vec3(uDark), mix(.09, .15, uDark) * (1. - uLift));

        // Faint iridescence all along the rim.
        vec3 rainbow = .5 + .5 * cos(6.2832 * (d * .11 + n.x * .22 + n.y * .3 + vec3(0., .33, .67)));
        float film = smoothstep(-9., -5., d) * (1. - smoothstep(-2., -.6, d));
        color = mix(color, color * (.8 + .4 * rainbow), film * (.35 + .45 * abs(uMotion)) * uLift);
        // A glint on the rim facing the light, a fainter one opposite.
        vec2 sun = lightDir();
        float band = smoothstep(-7., -1.6, d) * (1. - smoothstep(-1., -.2, d));
        float glint = pow(max(0., dot(n, sun)), 7.) * mix(.42, .3, uDark)
                    + pow(max(0., -dot(n, sun)), 9.) * mix(.16, .12, uDark);
        color = mix(color, vec3(1.), band * glint * uLift);
        // Hairline outline.
        float line = smoothstep(-.9, -.4, d);
        color = mix(color, vec3(.5), line * uLift * (.5 + .15 * n.y));
        over = vec4(clamp(color, 0., 1.) * body, body + over.a);
      }
      result = over + result * (1. - over.a);
    }
  }
  gl_FragColor = result;
}`;

const UNIFORMS = [
  "uPage",
  "uBlur",
  "uInk",
  "uRegion",
  "uBar",
  "uCenter",
  "uHalf",
  "uView",
  "uLight",
  "uNeck",
  "uScale",
  "uMargin",
  "uLift",
  "uMotion",
  "uDark",
  "uReach",
  "uScroll",
  "uZoom",
  "uTint",
  "uSeen",
  "uGround",
  "uTabs",
] as const;
type Uniform = (typeof UNIFORMS)[number];

export class DockGlass {
  private gl: WebGLRenderingContext | null = null;
  private gpu: GpuLens | null = null;
  /** Asking the browser for WebGPU: nothing draws until it answers. */
  private asking = false;
  private gone = false;
  private gpuTries = 0;
  private uniforms = new Map<Uniform, WebGLUniformLocation | null>();
  private textures: WebGLTexture[] = [];
  /** Page, blurred page, strokes. */
  private layers = [0, 1, 2].map(() => document.createElement("canvas"));
  private half = document.createElement("canvas");
  private region = { width: 0, height: 0 };
  private scale = 1;
  private dark = false;
  private ground = [1, 1, 1];
  private lost = false;
  private hasPage = false;
  private hasInk = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private onRestored: () => void,
  ) {
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onBack);
    if (!NO_GPU && typeof navigator !== "undefined" && navigator.gpu) this.askGpu();
    else this.setup();
  }

  /** WebGPU if it can draw the lens; otherwise WebGL, as before. */
  private askGpu() {
    this.asking = true;
    this.gpuTries++;
    void GpuLens.create(this.canvas, lensWgsl(LENS_CLEAR, SATURATION), this.onGpuLost).then((lens) => {
      this.asking = false;
      if (this.gone) return lens?.dispose();
      if (lens) this.gpu = lens;
      // The canvas is still free only if WebGPU never took it.
      else if (!this.canvas.dataset.engine) this.setup();
      this.canvas.dataset.engine = lens ? "webgpu" : this.gl ? "webgl" : "";
      this.onRestored();
    });
  }
  private onGpuLost = () => {
    this.gpu = null;
    this.hasPage = this.hasInk = false;
    // Lost once (the phone freed the GPU): asked again, on the same canvas.
    if (!this.gone && this.gpuTries < 3) this.askGpu();
  };
  /** Something can draw. */
  private drawable() {
    return (!!this.gl && !this.lost) || (!!this.gpu && !this.gpu.lost);
  }

  /** The page under the bar has been pictured. */
  get ready() {
    return this.drawable() && this.hasPage;
  }
  /** And the lens too. */
  get lensReady() {
    return this.ready && this.hasInk;
  }

  private at(name: Uniform) {
    return this.uniforms.get(name) ?? null;
  }

  private onLost = (event: Event) => {
    event.preventDefault();
    this.lost = true;
    this.hasPage = this.hasInk = false;
  };
  private onBack = () => {
    this.setup();
    this.onRestored();
  };

  private setup() {
    this.gl = null;
    const gl = this.canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
    });
    if (!gl || gl.isContextLost()) return;
    const program = gl.createProgram();
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        console.warn("dock glass:", gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    };
    compile(gl.VERTEX_SHADER, VERTEX);
    compile(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    // Without it the plain bar and capsule still work.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const name of UNIFORMS)
      this.uniforms.set(name, gl.getUniformLocation(program, name));
    this.textures = (["uPage", "uBlur", "uInk"] as const).map((name, unit) => {
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.uniform1i(this.at(name), unit);
      return texture;
    });
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.gl = gl;
    this.lost = false;
    this.hasPage = this.hasInk = false;
    this.canvas.dataset.engine = "webgl";
  }

  private upload(unit: number, layer: HTMLCanvasElement) {
    if (this.gpu) return this.gpu.upload(unit, layer);
    const gl = this.gl;
    if (!gl) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
  }

  /** The area around the bar, as laid out (not as it has swollen). */
  private area(frame: DOMRect): Area {
    return {
      left: frame.left - GLASS_MARGIN,
      top: frame.top - GLASS_MARGIN,
      width: frame.width + GLASS_MARGIN * 2,
      height: frame.height + GLASS_MARGIN * 2,
    };
  }

  /** Pictures what is under the bar. */
  capturePage(
    frame: DOMRect,
    page: Element,
    skip: Element | null,
    background: string,
    dark: boolean,
  ) {
    if (!this.drawable()) return;
    const area = this.area(frame);
    const tall = {
      ...area,
      top: area.top - REACH,
      height: area.height + REACH * 2,
    };
    const hex = /^#(..)(..)(..)$/.exec(background);
    if (hex) this.ground = hex.slice(1).map((part) => parseInt(part, 16) / 255);
    const density = window.devicePixelRatio || 1;
    try {
      const [sharp, blurred] = this.layers;
      paintDom(sharp, page, tall, Math.min(2, density), background, skip);
      // A small picture, enlarged smoothly, is the soft blur of the bar.
      const shrink = (
        from: HTMLCanvasElement,
        to: HTMLCanvasElement,
        ratio: number,
      ) => {
        to.width = Math.round(tall.width * ratio);
        to.height = Math.round(tall.height * ratio);
        const ctx = to.getContext("2d");
        if (!ctx) return;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(from, 0, 0, to.width, to.height);
      };
      shrink(sharp, this.half, 0.5);
      shrink(this.half, blurred, 0.2);
      this.upload(0, sharp);
      this.upload(1, blurred);
      this.hasPage = true;
    } catch {
      this.hasPage = false;
    }
    this.scale = Math.min(3, density);
    const width = Math.round(area.width * this.scale);
    const height = Math.round(area.height * this.scale);
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.region = area;
    this.dark = dark;
  }

  /** Pictures the tabs as the lens shows them. */
  captureInk(frame: DOMRect, ink: Element) {
    if (!this.drawable()) return;
    // Sharper than the screen: the lens enlarges it.
    const detail = Math.min(3, window.devicePixelRatio || 1) * 1.25;
    try {
      const layer = this.layers[2];
      paintDom(layer, ink, this.area(frame), Math.max(2, detail), null);
      this.upload(2, layer);
      this.hasInk = true;
    } catch {
      this.hasInk = false;
    }
  }

  draw(pose: GlassPose) {
    if (!this.ready) return;
    if (this.gpu) return this.drawGpu(pose);
    const gl = this.gl;
    if (!gl) return;
    const { region } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.at("uRegion"), region.width, region.height);
    gl.uniform2f(this.at("uBar"), pose.bar.width, pose.bar.height);
    gl.uniform2f(
      this.at("uCenter"),
      GLASS_MARGIN + pose.x,
      GLASS_MARGIN + pose.bar.height / 2,
    );
    gl.uniform2f(this.at("uHalf"), pose.width / 2, pose.height / 2);
    gl.uniform2f(this.at("uView"), pose.swell, pose.shift);
    gl.uniform1f(this.at("uScale"), this.scale);
    gl.uniform1f(this.at("uMargin"), GLASS_MARGIN);
    gl.uniform2f(this.at("uLight"), pose.light[0], pose.light[1]);
    gl.uniform1f(this.at("uNeck"), pose.neck);
    gl.uniform1f(this.at("uLift"), this.hasInk ? pose.lift : 0);
    gl.uniform1f(this.at("uMotion"), pose.motion);
    gl.uniform1f(this.at("uDark"), this.dark ? 1 : 0);
    gl.uniform1f(this.at("uReach"), REACH);
    gl.uniform1f(this.at("uScroll"), pose.scroll);
    gl.uniform1f(this.at("uZoom"), pose.zoom);
    gl.uniform1f(this.at("uSeen"), pose.page);
    const [red, green, blue] = this.ground;
    gl.uniform3f(this.at("uGround"), red, green, blue);
    gl.uniform1f(this.at("uTint"), glassTint(this.dark));
    // An empty tab ends the list.
    const tabs = new Float32Array(24);
    tabs.set(pose.tabs.slice(0, 24));
    gl.uniform3fv(this.at("uTabs"), tabs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The same numbers as the WebGL uniforms, in the order of dock-gpu.ts. */
  private drawGpu(pose: GlassPose) {
    const { region } = this;
    const v = new Float32Array(GPU_FLOATS);
    v.set([
      region.width, region.height, pose.bar.width, pose.bar.height,
      GLASS_MARGIN + pose.x, GLASS_MARGIN + pose.bar.height / 2, pose.width / 2, pose.height / 2,
      pose.swell, pose.shift, pose.light[0], pose.light[1],
      pose.neck, this.scale, GLASS_MARGIN, this.hasInk ? pose.lift : 0,
      pose.motion, this.dark ? 1 : 0, REACH, pose.scroll,
      pose.zoom, glassTint(this.dark), pose.page, 0,
      ...this.ground, 0,
    ]);
    // Each tab's centre, left and right; an empty one ends the list.
    for (let i = 0; i < 8 && i * 3 + 2 < pose.tabs.length; i++)
      v.set(pose.tabs.slice(i * 3, i * 3 + 3), 28 + i * 4);
    this.gpu!.draw(v);
  }

  dispose() {
    this.gone = true;
    this.gpu?.dispose();
    this.gpu = null;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onBack);
    this.textures.forEach((texture) => this.gl?.deleteTexture(texture));
    this.gl = null;
  }
}
