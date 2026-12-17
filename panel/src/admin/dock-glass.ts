// Web only. The glass of the bottom bar: the refracting edge of the bar itself
// and the lens that travels over it. Drawn with WebGL so it does not depend on
// Chromium-only filters. See dock.web.tsx.
import { paintDom, type Area } from "./dock-paint";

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
  /** 0…1: the bar's own edge bends the page under it (always, at rest too). */
  rim: number;
  /** Each tab's centre, left and right, and the height of their icons. */
  tabs: number[];
};

/** How opaque the bar's glass is; dock.web.tsx paints its middle. */
// Light: as veiled as WhatsApp's (Mario's capture of 11/12: black text behind
// its bar shows at 195/255, grey text at about 220: a white veil of 72-78 %).
// Dark: a mid grey like WhatsApp's (Mario's captures of 11/12: bar 53/255 on a
// page of 10, so it stands out from the page and the cards).
export const glassTint = (dark: boolean) => (dark ? 0.6 : 0.75);
/** The bar's glass colour in dark mode (0–255), shared with dock.web.tsx. */
export const DARK_GLASS = [85, 87, 86] as const;
/** The held lens keeps this much of the bar's veil over what is behind the
 * bar: all of it. The lens itself adds no milk of its own ("super
 * transparente"), but it must not uncover the page either. */
// Mario (11/12, night): grey text under the bar turned black under the bubble.
const LENS_CLEAR = 1.;
/** Dark: a clear lens would be a black hole in the grey bar; WhatsApp's is a
 * little lighter than its bar (74–80 against 53), so it keeps a bit more veil. */
const LENS_CLEAR_DARK = 1.2;
/** How much it strengthens the colours behind, there and here. */
export const SATURATION = 1.5;

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
#define LENS_CLEAR ${LENS_CLEAR.toFixed(2)}
#define LENS_CLEAR_DARK ${LENS_CLEAR_DARK.toFixed(2)}
precision highp float;
uniform sampler2D uPage, uBlur, uInk;
uniform vec2 uRegion, uBar, uCenter, uHalf, uView, uLight;
uniform float uNeck, uScale, uMargin, uLift, uMotion, uDark, uReach, uScroll, uZoom, uTint, uSeen, uRim;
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
// Two shapes melted into one, with a rounded neck k wide between them.
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / max(k, .001);
  return min(a, b) - h * h * k * .25;
}
// Where the light comes from: above on the left, moved by finger and tilt.
vec2 lightDir() { return normalize(vec2(-.5, -.87) + uLight); }
vec3 material() { return mix(vec3(1.), vec3(${DARK_GLASS.map((v) => (v / 255).toFixed(3)).join(", ")}), uDark); }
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

// How deep the bar's reflecting edge is, in points: thin along the top and
// bottom, much deeper in the round ends, as in WhatsApp's (Mario's captures,
// 11/12: about 7 pt below, the whole end at the sides).
float rimBand(vec2 n) {
  float s = uBar.y / 62.;
  return mix(7., 17., smoothstep(.55, .95, abs(n.x))) * s;
}

// The bar's own glass: clear in the middle; its edge reflects what is just
// inside it, upside down, like a thick drop seen from the side (WhatsApp
// does: the line of text above the bottom edge shows again below it, turned
// over, and the round ends fill with a large bent picture).
vec3 glass(vec2 p, float d, vec2 n) {
  float band = rimBand(n);
  float depth = max(0., -d);
  // Mirrored about the band's inner line: nothing moves there (no seam with
  // the middle), and at the very edge it shows the page twice the band in.
  vec2 uv = pageAt(p - n * 2. * max(0., band - depth));
  // Reflected, the page is only a little softer.
  vec3 color = mix(pageAt3(uv), blurAt3(uv), .15);
  // The middle of the bar is the browser's: the same colours, so that the
  // two meet without a seam.
  color = clamp(mix(vec3(dot(color, vec3(.213, .715, .072))), color, ${SATURATION.toFixed(2)}), 0., 1.);
  float rim = exp(d / 9.) * smoothstep(-8.4, -.5, d * 62. / uBar.y);
  return mix(color, material(), mix(tint, .78, rim * .55));
}

// Page and bar at one point, without the tabs.
vec3 ground(vec2 p) {
  vec2 q = p - uMargin - uBar * .5;
  float r = uBar.y * .5;
  float d = box(q, uBar * .5, r);
  vec3 color = pageAt3(pageAt(p));
  if (d < .6) color = mix(color, glass(p, d, normalOf(q, uBar * .5, r)), 1. - smoothstep(-.6, .6, d));
  // The bar's outline, stronger below.
  float line = (1. - smoothstep(.1, .8, abs(d))) * mix(.06, .16, smoothstep(0., r, q.y));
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

  // The bar's edge: only its rim is drawn, the middle is the page's own blur.
  vec2 bq = p - uMargin - uBar * .5;
  float br = uBar.y * .5;
  float bd = box(bq, uBar * .5, br);
  if (bd < 1. && bd > -24.) {
    vec2 bn = normalOf(bq, uBar * .5, br);
    // Never as deep as the tabs, which are under it.
    // Mario (11/12): at rest too, like the native bar, whatever it costs.
    float band = rimBand(bn);
    float mask = smoothstep(-band - 1.5, -band + .5, bd) * (1. - smoothstep(-.6, .6, bd)) * uRim;
    vec3 color = glass(p, bd, bn);
    // Light on the very edge.
    float lit = pow(abs(dot(bn, lightDir())), 2.);
    float edge = smoothstep(-1.2, -.5, bd);
    color = mix(color, vec3(1.), edge * mix(.06 + .5 * lit, .08 + .3 * lit, uDark));
    result = vec4(color * mask, mask);
  }

  if (uLift > .001) {
    // Held up, the drop is nearly clear, like the native one.
    tint = uTint * mix(1., mix(LENS_CLEAR, LENS_CLEAR_DARK, uDark), uLift);
    vec2 q = p - uCenter;
    float radius = 38.;
    float own = box(q, uHalf, radius);
    // Where it bulges past the bar it stays joined to it by a neck, like a
    // drop on a surface, melting back into it as it sinks.
    float d = mix(own, smin(own, bd, uNeck), smoothstep(-2., 1., bd));
    // Soft shadow, dropped below the lens.
    float below = box(q - vec2(0., 10.), uHalf - 6., radius);
    float shade = uLift * mix(.07, .15, uDark) * (1. - smoothstep(-3., 14., below));
    float body = 1. - smoothstep(-.5, .5, d);
    if (d < 26.) {
      vec4 over = vec4(0., 0., 0., shade * (1. - body));
      if (body > 0.) {
        vec2 n = normalOf(q, uHalf, radius);
        // The tabs bend inwards: strokes stretch out to the edge.
        float t = clamp(1. + d / 15., 0., 1.);
        // A lower lens has a thinner edge, below most of all: the labels stay
        // readable while the icons run into the edge above.
        float low = min(1., uHalf.y / 38.5);
        float thin = mix(sqrt(low), max(.3, 2. * low - 1.), max(0., n.y));
        float bend = pow(clamp(1. + d / (12. * thin), 0., 1.), 1.35) * 12.5 * thin;
        // What is below bends outwards, except at the very edge.
        float depth = max(0., -d);
        // A dome, not a flat pane: it enlarges most in the middle and less and
        // less towards the rim, with no step between the two.
        float dome = 1. - .09 * uLift * sqrt(clamp(depth / max(uHalf.y, 1.), 0., 1.));
        p = uCenter + q * dome;
        float wet = 1. - smoothstep(0., 4., own);
        vec3 color;
        // Soft shade inside, above and on the sides; white on the very edge.
        float ring = exp(-pow((depth - 10.5) / 5., 2.)) * mix(.04, .07, uDark) * smoothstep(.55, -.4, n.y) * uLift;
        float wash = smoothstep(-3.5, -.5, d) * mix(.1, .05, uDark) * (.4 + .6 * abs(n.y)) * uLift;
        if (depth > 20.) {
          vec4 ink = strokes(p);
          color = mix(ground(p), vec3(.2 * uDark), ring) * (1. - ink.a) + ink.rgb;
        } else {
          // A small spectrum: each colour bends a little differently.
          vec3 sum = vec3(0.), weight = vec3(0.);
          for (int i = 0; i < 9; i++) {
            float k = float(i) / 8.;
            vec3 w = max(vec3(0.), 1. - abs(vec3(k) - vec3(.1, .5, .9)) * 1.9);
            float turn = (k - .5) * 2.;
            vec2 skew = n.yx * turn * t * t * t * 4. * thin;
            // The neck is thin glass: it barely bends what is under it.
            vec4 ink = strokes(p - (n * bend + skew) * uLift * wet);
            float out_ = 5. * sin(3.1416 * clamp(depth / 20., 0., 1.)) - 5. * exp(-depth / 1.2);
            vec3 c = ground(p + (n * out_ - skew) * uLift * wet);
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
        color = mix(color, color * (.8 + .4 * rainbow), film * (.1 + .2 * abs(uMotion)) * uLift);
        // A glint on the rim facing the light, a fainter one opposite.
        vec2 sun = lightDir();
        float band = smoothstep(-7., -1.6, d) * (1. - smoothstep(-1., -.2, d));
        float glint = pow(max(0., dot(n, sun)), 7.) * mix(.42, .3, uDark)
                    + pow(max(0., -dot(n, sun)), 9.) * mix(.16, .12, uDark);
        color = mix(color, vec3(1.), band * glint * uLift);
        // Hairline outline.
        float line = smoothstep(-.9, -.4, d);
        color = mix(color, vec3(.5), line * uLift * (.2 + .1 * n.y));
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
  "uRim",
] as const;
type Uniform = (typeof UNIFORMS)[number];

export class DockGlass {
  private gl: WebGLRenderingContext | null = null;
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
    this.setup();
  }

  /** The page under the bar has been pictured. */
  get ready() {
    return !!this.gl && !this.lost && this.hasPage;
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
  }

  private upload(unit: number, layer: HTMLCanvasElement) {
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
    if (!this.gl || this.lost) return;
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
      // Mario (17/12): a lighter picture, the lens softens it anyway.
      paintDom(sharp, page, tall, Math.min(1.5, density), background, skip);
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
    if (!this.gl || this.lost) return;
    // Sharper than the screen: the lens enlarges it.
    const detail = Math.min(3, window.devicePixelRatio || 1) * 1.25;
    try {
      const layer = this.layers[2];
      paintDom(layer, ink, this.area(frame), Math.min(2, Math.max(1.5, detail)), null);
      this.upload(2, layer);
      this.hasInk = true;
    } catch {
      this.hasInk = false;
    }
  }

  draw(pose: GlassPose) {
    const gl = this.gl;
    if (!gl || !this.ready) return;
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
    gl.uniform1f(this.at("uRim"), pose.rim);
    const [red, green, blue] = this.ground;
    gl.uniform3f(this.at("uGround"), red, green, blue);
    gl.uniform1f(this.at("uTint"), glassTint(this.dark));
    // An empty tab ends the list.
    const tabs = new Float32Array(24);
    tabs.set(pose.tabs.slice(0, 24));
    gl.uniform3fv(this.at("uTabs"), tabs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onBack);
    this.textures.forEach((texture) => this.gl?.deleteTexture(texture));
    this.gl = null;
  }
}
