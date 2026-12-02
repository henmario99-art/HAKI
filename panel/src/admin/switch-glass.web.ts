// Web only. The glass of a held switch (WebGL, because Safari cannot refract the
// live page): all it can show is its own track, so nothing has to be pictured.
// What moves it is in liquid-switch.web.tsx.

/** Room around the track for the grown knob and its shadow (pt). */
export const SWITCH_MARGIN = 22;

interface SwitchPose {
  /** Centre and size of the knob, from the corner of the track. */
  x: number;
  width: number;
  height: number;
  /** 0 = white knob, 1 = clear glass. */
  clear: number;
  /** Colour of the track, 0 to 255. */
  color: readonly number[];
  track: { width: number; height: number };
  dark: boolean;
}

const VERTEX = `attribute vec2 a; void main() { gl_Position = vec4(a, 0., 1.); }`;

const FRAGMENT = `
precision highp float;
uniform vec2 uArea, uTrack, uCenter, uHalf;
uniform vec3 uColor;
uniform float uScale, uMargin, uClear, uDark;

float pill(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 q = abs(p) - h + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
vec2 normalOf(vec2 p, vec2 h) {
  vec2 e = vec2(.6, 0.);
  vec2 g = vec2(pill(p + e.xy, h) - pill(p - e.xy, h), pill(p + e.yx, h) - pill(p - e.yx, h));
  return g / max(length(g), .001);
}
// The track, premultiplied; clear around it.
vec4 track(vec2 p, float soft) {
  float cover = 1. - smoothstep(-soft, soft, pill(p - uMargin - uTrack * .5, uTrack * .5));
  return vec4(uColor * cover, cover);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uArea.y * uScale - gl_FragCoord.y) / uScale;
  float aa = .55 / uScale + .2;
  vec4 result = track(p, aa);
  vec2 q = p - uCenter;
  float d = pill(q, uHalf);
  float lifted = smoothstep(12., 20., uHalf.y);
  // Its shadow: close under the white knob, wide and faint under the glass.
  float below = pill(q - vec2(0., mix(1., 3.5, lifted)), uHalf - lifted);
  float shade = mix(.16, mix(.13, .3, uDark), lifted) * exp(-max(below, 0.) * max(below, 0.) / mix(6., 46., lifted)) * step(-.5, d);
  result = vec4(0., 0., 0., shade) + result * (1. - shade);
  float body = 1. - smoothstep(-aa, aa, d);
  if (body > 0.) {
    vec2 n = normalOf(q, uHalf);
    float depth = max(0., -d);
    float t = clamp(1. - depth / 11., 0., 1.);
    // Thick glass: what is under it looks smaller, and its rim bends inwards
    // so hard that it catches the colour of the track again.
    float bend = (1. - sqrt(max(0., 1. - t * t))) * 21.;
    vec2 at = uCenter + q * vec2(1., 1.32) - n * bend;
    vec2 split = n * t * t * t * 1.1;
    vec4 seen = track(at, aa * 1.4);
    float red = mix(seen.a, track(at - split, aa * 1.4).a, .3);
    float blue = mix(seen.a, track(at + split, aa * 1.4).a, .3);
    // The colours part a little on the edge of what is seen.
    vec4 glass = vec4(uColor.r * red, seen.g, uColor.b * blue, max(seen.a, max(red, blue)));
    // Light falls through it: a soft glow over the colour, from below.
    float glow = seen.a * smoothstep(uHalf.y, -uHalf.y * .4, -q.y) * mix(.16, .1, uDark);
    glass.rgb += (glass.a - glass.rgb) * glow;
    // The glass itself: a faint body where there is nothing under it.
    float haze = (1. - glass.a) * mix(.05, .1, uDark);
    glass += vec4(vec3(uDark) * haze, haze);
    // Shade inside the rim, and light on it.
    float ring = exp(-pow((depth - 3.4) / 2.4, 2.)) * mix(.07, .05, uDark);
    glass = vec4(glass.rgb * (1. - ring), glass.a + (1. - glass.a) * ring);
    float lit = pow(abs(dot(n, normalize(vec2(-.5, -.87)))), 2.);
    float glint = smoothstep(2.6, 1., depth) * (1. - smoothstep(1., .35, depth)) * mix(.45 + .5 * lit, .12 + .34 * lit, uDark);
    glass = mix(glass, vec4(1.), glint);
    float line = 1. - smoothstep(.2, .95, depth);
    float edge = line * mix(.2 + .12 * lit, .2 + .3 * lit, uDark);
    glass = mix(glass, vec4(vec3(mix(.35, .8, uDark)), 1.), edge);
    vec4 knob = mix(vec4(1.), clamp(glass, 0., 1.), uClear);
    result = knob * body + result * (1. - body * knob.a);
  }
  gl_FragColor = result;
}`;

const UNIFORMS = [
  "uArea",
  "uTrack",
  "uCenter",
  "uHalf",
  "uColor",
  "uScale",
  "uMargin",
  "uClear",
  "uDark",
] as const;

/** One canvas for every switch: only one is held at a time. */
class SwitchGlass {
  readonly canvas = document.createElement("canvas");
  private gl: WebGLRenderingContext | null = null;
  private uniforms = new Map<string, WebGLUniformLocation | null>();
  /** The switch that has it now. */
  owner: object | null = null;

  constructor() {
    this.canvas.ariaHidden = "true";
    this.canvas.dataset.testid = "liquid-switch-glass";
    this.canvas.addEventListener("webglcontextlost", (event) =>
      event.preventDefault(),
    );
    this.canvas.addEventListener("webglcontextrestored", () => this.setup());
    this.setup();
  }

  get ready() {
    return !!this.gl && !this.gl.isContextLost();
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
        console.warn("switch glass:", gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    };
    add(gl.VERTEX_SHADER, VERTEX);
    add(gl.FRAGMENT_SHADER, FRAGMENT);
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    // Without it the plain white knob still works.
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
    this.gl = gl;
  }

  private at(name: (typeof UNIFORMS)[number]) {
    return this.uniforms.get(name) ?? null;
  }

  draw(pose: SwitchPose) {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const { canvas } = this;
    const scale = Math.min(3, window.devicePixelRatio || 1);
    const width = pose.track.width + SWITCH_MARGIN * 2;
    const height = pose.track.height + SWITCH_MARGIN * 2;
    const across = Math.round(width * scale);
    const down = Math.round(height * scale);
    if (canvas.width !== across) canvas.width = across;
    if (canvas.height !== down) canvas.height = down;
    gl.viewport(0, 0, across, down);
    gl.uniform2f(this.at("uArea"), width, height);
    gl.uniform2f(this.at("uTrack"), pose.track.width, pose.track.height);
    gl.uniform2f(
      this.at("uCenter"),
      SWITCH_MARGIN + pose.x,
      SWITCH_MARGIN + pose.track.height / 2,
    );
    gl.uniform2f(this.at("uHalf"), pose.width / 2, pose.height / 2);
    const [red, green, blue] = pose.color;
    gl.uniform3f(this.at("uColor"), red / 255, green / 255, blue / 255);
    gl.uniform1f(this.at("uScale"), scale);
    gl.uniform1f(this.at("uMargin"), SWITCH_MARGIN);
    gl.uniform1f(this.at("uClear"), pose.clear);
    gl.uniform1f(this.at("uDark"), pose.dark ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

let shared: SwitchGlass | null = null;
export const switchGlass = () => (shared ??= new SwitchGlass());
