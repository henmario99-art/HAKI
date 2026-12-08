// Web only. The glass of a menu that grows out of its button (WebGL, because
// Safari cannot refract the live page): it bends and frosts a picture of the
// page, and shows the menu's rows bent by its own edge while it takes shape.
// What moves it is in menu-motion.web.ts.
import { paintDom, type Area } from "./dock-paint";

/** One pose of the glass, in points from the corner of its area. */
interface MenuPose {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** Stretch: the linear part of a CSS matrix. */
  matrix: readonly [number, number, number, number];
  /** Where the middle of the rows is. */
  inkX: number;
  inkY: number;
  /** Enlargement, blur (pt) and presence of the rows. */
  zoom: number;
  blur: number;
  ink: number;
  /** 0 = clear glass, 1 = frosted. */
  frost: number;
  /** Presence of its shadow, and of the whole thing. */
  shade: number;
  alpha: number;
}

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
precision highp float;
uniform sampler2D uPage, uSoft, uInk;
uniform vec2 uArea, uCenter, uHalf, uHome, uInkAt, uSoftSize;
uniform vec4 uInverse;
uniform float uTop, uScale, uRadius, uZoom, uBlur, uInkAlpha, uFrost, uShade, uAlpha, uDark;

float box(vec2 p, vec2 h, float r) {
  vec2 q = abs(p) - h + r;
  // Continuous corners, rounder than arcs; a true circle as it gets to be one.
  vec2 m = max(q, 0.);
  float k = mix(2.4, 2., smoothstep(.6, .98, r / max(1., min(h.x, h.y))));
  float corner = pow(pow(m.x, k) + pow(m.y, k), 1. / k);
  return corner + min(max(q.x, q.y), 0.) - r;
}
vec2 toShape(vec2 p) { return vec2(dot(uInverse.xy, p), dot(uInverse.zw, p)); }
float shape(vec2 p) { return box(toShape(p), uHalf, uRadius); }
vec2 normalAt(vec2 p) {
  vec2 e = vec2(1., 0.);
  vec2 g = vec2(shape(p + e.xy) - shape(p - e.xy), shape(p + e.yx) - shape(p - e.yx));
  return g / max(length(g), .001);
}
// The small picture enlarged without squares: cubic, in four reads.
vec3 soft(vec2 uv) {
  vec2 p = uv * uSoftSize - .5;
  vec2 f = fract(p);
  p -= f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6.;
  vec2 w1 = (4. - 6. * f2 + 3. * f3) / 6.;
  vec2 w3 = f3 / 6.;
  vec2 w2 = 1. - w0 - w1 - w3;
  vec2 s0 = w0 + w1, s1 = w2 + w3;
  vec2 t0 = (p - .5 + w1 / s0) / uSoftSize;
  vec2 t1 = (p + 1.5 + w3 / s1) / uSoftSize;
  return (texture2D(uSoft, t0).rgb * s0.x + texture2D(uSoft, vec2(t1.x, t0.y)).rgb * s1.x) * s0.y
       + (texture2D(uSoft, vec2(t0.x, t1.y)).rgb * s0.x + texture2D(uSoft, t1).rgb * s1.x) * s1.y;
}
vec4 inkAt(vec2 p) {
  vec2 uv = p / uArea;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
  return texture2D(uInk, uv);
}
vec4 ink(vec2 p) {
  if (uBlur < .2) return inkAt(p);
  vec4 sum = inkAt(p);
  for (int i = 1; i < 25; i++) {
    float k = float(i);
    float r = sqrt(k / 24.) * uBlur;
    sum += inkAt(p + r * vec2(cos(k * 2.39996), sin(k * 2.39996)));
  }
  return sum / 25.;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uArea.y * uScale - gl_FragCoord.y) / uScale;
  vec2 q = p - uCenter;
  float d = shape(q);
  float body = 1. - smoothstep(-.55, .55, d);
  // A wide soft shadow, lower than the glass.
  float far = max(shape(q - vec2(0., 5.)), 0.);
  float shade = uShade * mix(.045, .26, uDark) * exp(-far * far / 250.) * step(0., d + 1.);
  // It dies out before the top of the page, where it would end in a line: the
  // status bar above is not part of the page.
  shade *= smoothstep(1., 44., p.y + uTop);
  vec4 result = vec4(0., 0., 0., shade * (1. - body));
  if (body > 0.) {
    vec2 n = normalAt(q);
    float depth = max(0., -d);
    // Only the page bends, and only in the thickness of the edge.
    float t = clamp(1. - depth / 13., 0., 1.);
    float bend = (1. - sqrt(max(0., 1. - t * t))) * 9.;
    vec2 at = (p - n * bend) / uArea;
    vec3 color = mix(texture2D(uPage, at).rgb, soft(at), uFrost);
    vec3 material = mix(vec3(1.), vec3(.135, .142, .14), uDark);
    // As clear as the + button's glass: the frosted page shows through.
    color = mix(color, material, mix(mix(.3, .36, uDark), mix(.45, .5, uDark), uFrost));
    // Inner shade under the rim: the glass has thickness.
    float ring = exp(-pow((depth - 9.) / 7., 2.)) * mix(.018, .06, uDark);
    color = mix(color, vec3(uDark), ring * (.6 - .4 * n.y));
    float wash = smoothstep(6., .4, depth) * mix(.3, .06, uDark);
    color = mix(color, vec3(1.), wash * (.55 + .45 * abs(n.y)));
    // The rows, flat and sharp over the glass.
    if (uInkAlpha > .003) {
      vec4 rows = ink(uHome + toShape(p - uInkAt) / uZoom);
      color = color * (1. - rows.a * uInkAlpha) + rows.rgb * uInkAlpha;
    }
    // Light on the edge, from above, and its hairline: the same all around.
    float lit = pow(abs(dot(n, normalize(vec2(-.5, -.87)))), 2.);
    float glint = smoothstep(2.4, .9, depth) * (1. - smoothstep(.9, .3, depth));
    color = mix(color, vec3(1.), glint * mix(.3 + .2 * lit, .05 + .16 * lit, uDark));
    float line = 1. - smoothstep(.25, .95, depth);
    color = mix(color, vec3(mix(.42, .75, uDark)), line * mix(.17, .16 + .06 * lit, uDark));
    result = vec4(color * body, body + result.a);
  }
  gl_FragColor = result * uAlpha;
}`;

const UNIFORMS = [
  "uPage",
  "uSoft",
  "uInk",
  "uArea",
  "uCenter",
  "uHalf",
  "uHome",
  "uInkAt",
  "uSoftSize",
  "uInverse",
  "uTop",
  "uScale",
  "uRadius",
  "uZoom",
  "uBlur",
  "uInkAlpha",
  "uFrost",
  "uShade",
  "uAlpha",
  "uDark",
] as const;
type Uniform = (typeof UNIFORMS)[number];

/** Points per texel of the frosted picture. */
const SOFT = 8;

/** One canvas for every menu: made once, while nothing else is going on. */
class MenuGlass {
  readonly canvas = document.createElement("canvas");
  private gl: WebGLRenderingContext | null = null;
  private uniforms = new Map<Uniform, WebGLUniformLocation | null>();
  private textures: (WebGLTexture | null)[] = [];
  private layers = [0, 1, 2, 3, 4].map(() => document.createElement("canvas"));
  private area: Area = { left: 0, top: 0, width: 1, height: 1 };
  private home = { x: 0, y: 0 };
  private scale = 1;
  private dark = false;
  private drawn = false;

  constructor() {
    this.canvas.ariaHidden = "true";
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.drawn = false;
    });
    this.canvas.addEventListener("webglcontextrestored", () => this.setup());
    this.setup();
  }

  /** It has a picture of the page and can be drawn. */
  get ready() {
    return this.drawn && !!this.gl && !this.gl.isContextLost();
  }

  private at(name: Uniform) {
    return this.uniforms.get(name) ?? null;
  }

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
    const add = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        console.warn("menu glass:", gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    };
    add(gl.VERTEX_SHADER, VERTEX);
    add(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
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
    this.textures = (["uPage", "uSoft", "uInk"] as const).map((name, unit) => {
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
  }

  private upload(unit: number, layer: HTMLCanvasElement) {
    const gl = this.gl;
    if (!gl) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, layer);
  }

  /** Pictures the page in `area` and the menu's rows. */
  capture(
    area: Area,
    button: Element,
    stage: HTMLElement,
    rows: HTMLElement,
    background: string,
    dark: boolean,
  ) {
    this.drawn = false;
    if (!this.gl || this.gl.isContextLost()) return false;
    const density = Math.min(3, window.devicePixelRatio || 1);
    const [sharp, half, quarter, soft, ink] = this.layers;
    try {
      // The whole page, sheets included, without the menu itself.
      stage.style.visibility = "hidden";
      paintDom(
        sharp,
        document.body,
        area,
        // Always seen through frosted glass: detail would not show.
        1.25,
        background,
        button,
      );
      stage.style.visibility = "";
      let from = sharp;
      const shrink = (to: HTMLCanvasElement, points: number) => {
        to.width = Math.max(2, Math.round(area.width / points));
        to.height = Math.max(2, Math.round(area.height / points));
        const ctx = to.getContext("2d");
        if (!ctx) return;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(from, 0, 0, to.width, to.height);
        from = to;
      };
      shrink(half, SOFT / 4);
      shrink(quarter, SOFT / 2);
      shrink(soft, SOFT);
      paintDom(ink, rows, area, density, null);
      this.upload(0, sharp);
      this.upload(1, soft);
      this.upload(2, ink);
    } catch {
      stage.style.visibility = "";
      return false;
    }
    const r = rows.getBoundingClientRect();
    this.home = {
      x: r.left + r.width / 2 - area.left,
      y: r.top + r.height / 2 - area.top,
    };
    this.area = area;
    this.scale = density;
    this.dark = dark;
    this.canvas.width = Math.round(area.width * density);
    this.canvas.height = Math.round(area.height * density);
    this.drawn = true;
    return true;
  }

  draw(pose: MenuPose) {
    const gl = this.gl;
    if (!gl || !this.ready) return;
    const { area, home, layers } = this;
    const [a, b, c, d] = pose.matrix;
    const size = a * d - b * c || 1;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.at("uArea"), area.width, area.height);
    gl.uniform2f(this.at("uCenter"), pose.x, pose.y);
    gl.uniform2f(this.at("uHalf"), pose.width / 2, pose.height / 2);
    gl.uniform2f(this.at("uHome"), home.x, home.y);
    gl.uniform2f(this.at("uInkAt"), pose.inkX, pose.inkY);
    gl.uniform2f(this.at("uSoftSize"), layers[3].width, layers[3].height);
    gl.uniform4f(this.at("uInverse"), d / size, -c / size, -b / size, a / size);
    gl.uniform1f(this.at("uTop"), area.top);
    gl.uniform1f(this.at("uScale"), this.scale);
    gl.uniform1f(this.at("uRadius"), pose.radius);
    gl.uniform1f(this.at("uZoom"), Math.max(0.05, pose.zoom));
    gl.uniform1f(this.at("uBlur"), pose.blur);
    gl.uniform1f(this.at("uInkAlpha"), pose.ink);
    gl.uniform1f(this.at("uFrost"), pose.frost);
    gl.uniform1f(this.at("uShade"), pose.shade);
    gl.uniform1f(this.at("uAlpha"), pose.alpha);
    gl.uniform1f(this.at("uDark"), this.dark ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

let shared: MenuGlass | null = null;
export const menuGlass = () => (shared ??= new MenuGlass());
