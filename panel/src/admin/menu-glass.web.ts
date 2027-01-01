// Web only. The glass of a menu that grows out of its button (WebGL, because
// Safari cannot refract the live page): it bends and frosts a picture of the
// page, and shows the menu's rows bent by its own edge while it takes shape.
// Its look is that of the native menu in Mario's videos (31/12). What moves it
// is in menu-motion.web.ts.
import { paintDom, type Area } from "./dock-paint";

/** One pose of the glass, in points from the corner of its area. */
interface MenuPose {
  x: number;
  y: number;
  width: number;
  height: number;
  /** How far its corners reach, along and across, and how square they are
   * (2 = an ellipse). */
  corner: readonly [number, number];
  square: number;
  /** The button coming back out of it: they melt into each other when nearer
   * than `join`. */
  drop: { x: number; y: number; radius: number; join: number } | null;
  /** Stretch: the linear part of a CSS matrix. */
  matrix: readonly [number, number, number, number];
  /** Where the middle of the rows is. */
  inkX: number;
  inkY: number;
  /** Enlargement, blur (pt) and presence of the rows. */
  zoom: number;
  blur: number;
  ink: number;
  /** How much the edge bends the page, and the rows. */
  bend: number;
  inkBend: number;
  /** The light of the button, that stays in the glass for an instant. */
  ember: { x: number; y: number; radius: number; light: number };
  /** Where a finger is, and how much it lights the glass. */
  touch: { x: number; y: number; lit: number };
  /** 0 = clear glass, 1 = frosted. */
  frost: number;
  /** Blur on top of that (pt). */
  melt: number;
  /** How much of its tint it has let go of, 0–1. */
  thin: number;
  /** Presence of its shadow, of the wider one it is born with, of the shade
   * inside its edge, and of the whole thing. */
  shade: number;
  halo: number;
  inner: number;
  alpha: number;
}

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
precision highp float;
uniform sampler2D uPage, uSoft, uInk, uInkSoft;
uniform vec2 uArea, uCenter, uHalf, uCorner, uHome, uInkAt, uSoftSize;
uniform vec3 uTouch;
uniform vec4 uInverse, uDrop, uEmber;
uniform float uTop, uScale, uSquare, uZoom, uBlur, uInkAlpha, uBend, uInkBend, uFrost, uMelt, uThin, uShade, uHalo, uInner, uAlpha, uDark;

// How far from the edge of a box with continuous corners (superellipses).
float box(vec2 p) {
  vec2 e = abs(p) - uHalf;
  vec2 m = e / uCorner + 1.;
  if (m.x <= 0. || m.y <= 0.) return max(e.x, e.y);
  m = max(m, .002);
  vec2 a = pow(m, vec2(uSquare - 1.));
  float sum = dot(a, m);
  float at = pow(sum, 1. / uSquare);
  return (at - 1.) / max(length(a / uCorner) * at / sum, .0001);
}
vec2 toShape(vec2 p) { return vec2(dot(uInverse.xy, p), dot(uInverse.zw, p)); }
// The menu, and the drop of the button that swallows it.
float shape(vec2 p) {
  float menu = uHalf.x > .5 ? box(toShape(p)) : 1000.;
  if (uDrop.z <= 0.) return menu;
  float drop = length(p - uDrop.xy) - uDrop.z;
  float near = max(uDrop.w - abs(menu - drop), 0.) / uDrop.w;
  return min(menu, drop) - near * near * uDrop.w * .25;
}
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
vec4 inkSoftAt(vec2 p) {
  vec2 uv = p / uArea;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
  return texture2D(uInkSoft, uv);
}
vec4 ink(vec2 p) {
  if (uBlur < .2) return inkAt(p);
  // As many looks around it, nearer or further as a bell curve has them, at the
  // sharp picture or at the soft one, which is blurred already.
  bool far = uBlur > 1.;
  float reach = far ? sqrt(uBlur * uBlur - .81) : uBlur;
  vec4 sum = vec4(0.);
  for (int i = 0; i < 24; i++) {
    float k = float(i);
    vec2 at = p + sqrt(-2. * log(1. - (k + .5) / 25.)) * 1.05 * reach * vec2(cos(k * 2.39996), sin(k * 2.39996));
    sum += far ? inkSoftAt(at) : inkAt(at);
  }
  return sum / 24.;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uArea.y * uScale - gl_FragCoord.y) / uScale;
  vec2 q = p - uCenter;
  float d = shape(q);
  float body = 1. - smoothstep(-.55, .55, d);
  // A soft shadow, lower than the glass.
  float under = shape(q - vec2(0., 7.8));
  float shade = (uShade * .064 / (1. + exp(.222 * under)) + uHalo * .129 / (1. + exp(.1 * under))) * step(0., d + 1.);
  // It dies out before the top of the page, where it would end in a line: the
  // status bar above is not part of the page.
  shade *= smoothstep(1., 44., p.y + uTop);
  vec4 result = vec4(0., 0., 0., shade * (1. - body));
  if (body > 0.) {
    vec2 n = normalAt(q);
    float depth = max(0., -d);
    // The edge shows what is further in, all the more the nearer to it.
    float size = max(min(uHalf.x, uHalf.y), uDrop.z);
    float band = min(22.4, size * .95);
    float bend = band * .91 * pow(clamp(1. - depth / band, 0., 1.), 2.3);
    vec2 at = (p - n * bend * uBend) / uArea;
    vec3 frosted;
    if (uMelt > .05) {
      vec2 o = uMelt / uArea, m = vec2(o.x, -o.y);
      frosted = .25 * (soft(at + o) + soft(at - o) + soft(at + m) + soft(at - m));
    } else frosted = soft(at);
    vec3 color = mix(texture2D(uPage, at).rgb, frosted, uFrost);
    color = mix(color, vec3(mix(.984, .213, uDark)), mix(.655, .61, uDark) - uThin * mix(.13, .115, uDark));
    float top = max(-n.y, 0.), foot = max(n.y, 0.);
    // On a light page, a faint shade inside its top and its sides.
    float inner = (depth - mix(4.5, 10., top)) / mix(3., 4.5, top);
    color -= uInner * (1. - uDark) * (1. - uTouch.z) * .027 * exp(-inner * inner) * (1. - foot);
    float ember = length(p - uEmber.xy) - uEmber.z;
    float flare = uEmber.w * (1. - smoothstep(-3., 4., ember));
    color = min(mix(color * (1. + flare), color + flare, uDark), 1.);
    // A finger lights it all, and more around itself.
    vec2 away = p - uTouch.xy;
    float glow = uTouch.z * (.032 + .045 * exp(-dot(away, away) / 3600.));
    // On a light page the one behind stays, bent, under the finger: it loses a
    // quarter of its contrast (video of 31/12, 19:37), never more.
    color = mix(color + uDark * glow, vec3(1.), (1. - uDark) * uTouch.z * .27);
    // The rows, flat and sharp over the glass once they are in place.
    if (uInkAlpha > .003) {
      float lean = 12. * pow(clamp(1. - depth / 14., 0., 1.), 2.) * uInkBend;
      vec4 rows = ink(uHome + toShape(p - n * lean - uInkAt) / uZoom);
      color = color * (1. - rows.a * uInkAlpha) + rows.rgb * uInkAlpha;
    }
    // Its hairline: light at the top and the foot, or dark at the sides.
    float line = smoothstep(2., 1., depth) * smoothstep(-.2, .5, depth);
    float light = .12 * pow(top, 5.) + .06 * pow(foot, 5.) + .02 * (1. - abs(abs(n.x) - abs(n.y)));
    color = mix(color, vec3(1.), uDark * line * light);
    float rim = 1. - smoothstep(.3, 1.1, depth);
    float grey = mix(mix(.17, .1, foot), .012, smoothstep(.5, 1., top));
    // Heaviest where the side is straight, once it has taken its shape.
    grey += .17 * smoothstep(.97, 1., abs(n.x)) * smoothstep(2.4, 2.95, uSquare);
    color *= 1. - (1. - uDark) * rim * grey;
    result = vec4(color * body, body + result.a);
  }
  gl_FragColor = result * uAlpha;
}`;

const UNIFORMS = [
  "uPage",
  "uSoft",
  "uInk",
  "uInkSoft",
  "uArea",
  "uCenter",
  "uHalf",
  "uCorner",
  "uSquare",
  "uDrop",
  "uTouch",
  "uBend",
  "uInkBend",
  "uEmber",
  "uHome",
  "uInkAt",
  "uSoftSize",
  "uInverse",
  "uTop",
  "uScale",
  "uZoom",
  "uBlur",
  "uInkAlpha",
  "uFrost",
  "uMelt",
  "uThin",
  "uShade",
  "uHalo",
  "uInner",
  "uAlpha",
  "uDark",
] as const;
type Uniform = (typeof UNIFORMS)[number];

/** Points per texel of the frosted picture: read with cubics, it is the blur of
 * the native one (2.6 pt). */
const SOFT = 3;
/** The rows' own picture for when they are blurred: points per texel, and how
 * far apart (pt) are the four it is the mean of. */
const INK_SOFT = { texel: 1, apart: 0.75 };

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
    setTimeout(() => this.rehearse(), 300);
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
    this.textures = (["uPage", "uSoft", "uInk", "uInkSoft"] as const).map((name, unit) => {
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

  /** Goes through it all once, small and unseen: a browser takes its time with
   * each kind of drawing the first time, and the first menu would wait for it. */
  private rehearse() {
    if (this.drawn || !this.gl || this.gl.isContextLost()) return;
    const area = { left: 0, top: 0, width: 240, height: 160 };
    const words = (to: HTMLCanvasElement) => {
      to.width = area.width;
      to.height = area.height;
      const ctx = to.getContext("2d");
      if (!ctx) return;
      ctx.font = "17px sans-serif";
      ctx.fillText("HAKI", 90, 80);
    };
    this.picture(area, words, words);
    this.canvas.width = area.width;
    this.canvas.height = area.height;
    this.area = area;
    this.home = { x: 120, y: 80 };
    this.drawn = true;
    this.draw({
      ...{ x: 120, y: 80, width: 120, height: 80, corner: [30, 30], square: 3 },
      ...{ drop: null, matrix: [1, 0, 0, 1], bend: 1, inkBend: 1 },
      ...{ inkX: 120, inkY: 80, zoom: 1, blur: 2, ink: 1 },
      ...{ ember: { x: 0, y: 0, radius: 1, light: 0 } },
      ...{ touch: { x: 0, y: 0, lit: 0 }, frost: 1, melt: 2, thin: 0 },
      ...{ shade: 1, halo: 1, inner: 1, alpha: 1 },
    });
    this.drawn = false;
  }

  /** The pictures the glass is drawn from: the page and the rows as they are
   * painted, and both of them blurred. */
  private picture(
    area: Area,
    paintPage: (to: HTMLCanvasElement) => void,
    paintRows: (to: HTMLCanvasElement) => void,
  ) {
    const [sharp, half, soft, ink, inkSoft] = this.layers;
    paintPage(sharp);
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
    shrink(half, SOFT / 2);
    shrink(soft, SOFT);
    // The mean of four, half a dot apart: small text melts without a grid.
    const ctx = soft.getContext("2d");
    for (let i = 0; ctx && i < 4; i++) {
      ctx.globalAlpha = 1 / (i + 1);
      ctx.drawImage(
        half,
        i % 2 ? 0.5 : -0.5,
        i > 1 ? 0.5 : -0.5,
        soft.width,
        soft.height,
      );
    }
    paintRows(ink);
    from = ink;
    shrink(half, INK_SOFT.texel);
    inkSoft.width = half.width;
    inkSoft.height = half.height;
    const mean = inkSoft.getContext("2d");
    if (mean) {
      mean.globalCompositeOperation = "lighter";
      mean.globalAlpha = 0.25;
      const by = INK_SOFT.apart / INK_SOFT.texel;
      for (let i = 0; i < 4; i++)
        mean.drawImage(half, i % 2 ? by : -by, i > 1 ? by : -by);
    }
    this.upload(0, sharp);
    this.upload(1, soft);
    this.upload(2, ink);
    this.upload(3, inkSoft);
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
    try {
      this.picture(
        area,
        (to) => {
          // The whole page, sheets included, without the menu itself. Always
          // seen through frosted glass: more detail would not show.
          stage.style.visibility = "hidden";
          paintDom(to, document.body, area, 1.25, background, button);
          stage.style.visibility = "";
        },
        (to) => paintDom(to, rows, area, density, null),
      );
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
    gl.uniform2f(this.at("uSoftSize"), layers[2].width, layers[2].height);
    gl.uniform4f(this.at("uInverse"), d / size, -c / size, -b / size, a / size);
    gl.uniform1f(this.at("uTop"), area.top);
    gl.uniform1f(this.at("uScale"), this.scale);
    gl.uniform2f(
      this.at("uCorner"),
      Math.max(1, pose.corner[0]),
      Math.max(1, pose.corner[1]),
    );
    gl.uniform1f(this.at("uSquare"), pose.square);
    const { drop, touch } = pose;
    if (drop)
      gl.uniform4f(
        this.at("uDrop"),
        drop.x - pose.x,
        drop.y - pose.y,
        drop.radius,
        Math.max(0.01, drop.join),
      );
    else gl.uniform4f(this.at("uDrop"), 0, 0, 0, 1);
    gl.uniform3f(this.at("uTouch"), touch.x, touch.y, touch.lit);
    gl.uniform1f(this.at("uBend"), pose.bend);
    gl.uniform1f(this.at("uInkBend"), pose.inkBend);
    const { ember } = pose;
    gl.uniform4f(
      this.at("uEmber"),
      ember.x,
      ember.y,
      ember.radius,
      ember.light,
    );
    gl.uniform1f(this.at("uZoom"), Math.max(0.05, pose.zoom));
    gl.uniform1f(this.at("uBlur"), pose.blur);
    gl.uniform1f(this.at("uInkAlpha"), pose.ink);
    gl.uniform1f(this.at("uFrost"), pose.frost);
    gl.uniform1f(this.at("uMelt"), pose.melt);
    gl.uniform1f(this.at("uThin"), pose.thin);
    gl.uniform1f(this.at("uShade"), pose.shade);
    gl.uniform1f(this.at("uHalo"), pose.halo);
    gl.uniform1f(this.at("uInner"), pose.inner);
    gl.uniform1f(this.at("uAlpha"), pose.alpha);
    gl.uniform1f(this.at("uDark"), this.dark ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

let shared: MenuGlass | null = null;
export const menuGlass = () => (shared ??= new MenuGlass());
