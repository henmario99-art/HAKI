// Web only. The bar's glass drawn with WebGPU, where the browser has it
// (Safari from iOS 26, recent Chrome). The same picture as the WebGL shader in
// dock-glass.ts, line for line: change one, change the other.

// Usage flags, fixed by the WebGPU standard (TypeScript's DOM lacks the names).
const BUFFER = { COPY_DST: 0x8, UNIFORM: 0x40 };
const TEXTURE = { COPY_DST: 0x2, TEXTURE_BINDING: 0x4, RENDER_ATTACHMENT: 0x10 };

/** Floats sent each frame: 7 rows of four, then 8 tabs of four. */
export const GPU_FLOATS = 7 * 4 + 8 * 4;

export const lensWgsl = (lensClear: number, saturation: number, zoom: number, reach: number) => /* wgsl */ `
const LENS_CLEAR = ${lensClear.toFixed(2)};
const LENS_ZOOM = ${zoom.toFixed(2)};
const LENS_REACH = ${reach.toFixed(1)};
const SATURATION = ${saturation.toFixed(2)};
struct U {
  a: vec4f, // region.xy, bar.xy
  b: vec4f, // centre.xy, half.xy
  c: vec4f, // view.xy, light.xy
  d: vec4f, // neck, scale, margin, lift
  e: vec4f, // motion, dark, reach, scroll
  f: vec4f, // zoom, tint, seen
  g: vec4f, // ground.rgb
  tabs: array<vec4f, 8>, // centre, left, right
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var tPage: texture_2d<f32>;
@group(0) @binding(3) var tBlur: texture_2d<f32>;
@group(0) @binding(4) var tInk: texture_2d<f32>;

var<private> tint: f32;
var<private> clearness: f32;

fn uRegion() -> vec2f { return u.a.xy; }
fn uBar() -> vec2f { return u.a.zw; }
fn uCenter() -> vec2f { return u.b.xy; }
fn uHalf() -> vec2f { return u.b.zw; }
fn uView() -> vec2f { return u.c.xy; }
fn uLight() -> vec2f { return u.c.zw; }
fn uNeck() -> f32 { return u.d.x; }
fn uScale() -> f32 { return u.d.y; }
fn uMargin() -> f32 { return u.d.z; }
fn uLift() -> f32 { return u.d.w; }
fn uMotion() -> f32 { return u.e.x; }
fn uDark() -> f32 { return u.e.y; }
fn uReach() -> f32 { return u.e.z; }
fn uScroll() -> f32 { return u.e.w; }
fn uZoom() -> f32 { return u.f.x; }
fn uTint() -> f32 { return u.f.y; }
fn uSeen() -> f32 { return u.f.z; }
fn uGround() -> vec3f { return u.g.xyz; }

// GLSL's smoothstep, also for a falling edge (low above high).
fn ss(a: f32, b: f32, x: f32) -> f32 {
  let t = clamp((x - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
fn rbox(p: vec2f, h: vec2f, r0: f32) -> f32 {
  let r = min(r0, min(h.x, h.y));
  let q = abs(p) - h + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
fn normalOf(p: vec2f, h: vec2f, r: f32) -> vec2f {
  let e = vec2f(1.5, 0.0);
  let g = vec2f(rbox(p + e.xy, h, r) - rbox(p - e.xy, h, r),
                rbox(p + e.yx, h, r) - rbox(p - e.yx, h, r));
  return g / max(length(g), 0.001);
}
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / max(k, 0.001);
  return min(a, b) - h * h * k * 0.25;
}
fn lightDir() -> vec2f { return normalize(vec2f(-0.5, -0.87) + uLight()); }
fn material() -> vec3f { return mix(vec3f(1.0), vec3f(0.1, 0.107, 0.103), uDark()); }

fn pageAt3(uv: vec2f) -> vec3f { return mix(uGround(), textureSampleLevel(tPage, smp, uv, 0.0).rgb, uSeen()); }
fn blurAt3(uv: vec2f) -> vec3f { return mix(uGround(), textureSampleLevel(tBlur, smp, uv, 0.0).rgb, uSeen()); }

fn pageAt(p: vec2f) -> vec2f {
  let mid = uRegion() * 0.5;
  var q = mid + (p - mid) * uView().x;
  q.x += uView().y;
  q.y += uScroll() + uReach();
  return clamp(q / vec2f(uRegion().x, uRegion().y + 2.0 * uReach()), vec2f(0.0), vec2f(1.0));
}

fn glass(p: vec2f, d: f32, n: vec2f) -> vec3f {
  let s = uBar().y / 62.0;
  let t = clamp(1.0 + d / (13.0 * s), 0.0, 1.0);
  let uv = pageAt(p - n * t * t * 6.2 * s * (1.0 - clearness));
  var color = mix(pageAt3(uv), blurAt3(uv), (0.28 + 0.5 * t) * (1.0 - clearness));
  let grey = dot(color, vec3f(0.213, 0.715, 0.072));
  color = clamp(mix(vec3f(grey), color, SATURATION), vec3f(0.0), vec3f(1.0));
  let rim = exp(d / 9.0) * ss(-8.4, -0.5, d / s);
  return mix(color, material(), mix(tint, 0.78, rim * 0.55 * (1.0 - 0.85 * clearness)));
}

fn ground(p: vec2f) -> vec3f {
  let q = p - uMargin() - uBar() * 0.5;
  let r = uBar().y * 0.5;
  let d = rbox(q, uBar() * 0.5, r);
  var color = pageAt3(pageAt(p));
  if (d < 0.6) {
    color = mix(color, glass(p, d, normalOf(q, uBar() * 0.5, r)), 1.0 - ss(-0.6, 0.6, d));
  }
  color = mix(color, material(), clearness * tint * ss(-0.6, 0.6, d));
  let hair = (1.0 - ss(0.1, 0.8, abs(d))) * mix(0.06, 0.16, ss(0.0, r, q.y)) * (1.0 - clearness);
  return mix(color, vec3f(0.35 * uDark()), hair);
}

fn strokes(p: vec2f) -> vec4f {
  var ink = vec4f(0.0);
  for (var i = 0; i < 8; i++) {
    let tab = u.tabs[i].xyz;
    if (tab.z <= tab.y) { break; }
    var q = p - uMargin();
    let c = vec2f(tab.x, uBar().y * 0.5);
    q = c + (q - c) / uZoom();
    if (q.x < tab.y || q.x > tab.z) { continue; }
    let s = textureSampleLevel(tInk, smp, clamp((q + uMargin()) / uRegion(), vec2f(0.0), vec2f(1.0)), 0.0);
    ink = s + ink * (1.0 - s.a);
  }
  return ink;
}

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  var pts = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(pts[i], 0.0, 1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  // WebGPU counts from the top already.
  let p = pos.xy / uScale();
  var result = vec4f(0.0);
  tint = uTint();
  clearness = 0.0;

  let bq = p - uMargin() - uBar() * 0.5;
  let br = uBar().y * 0.5;
  let bd = rbox(bq, uBar() * 0.5, br);
  if (false && bd < 1.0 && bd > -14.0) {
    let bn = normalOf(bq, uBar() * 0.5, br);
    let mask = ss(-10.4, -8.4, bd * 62.0 / uBar().y) * (1.0 - ss(-0.6, 0.6, bd)) * uLift();
    var color = glass(p, bd, bn);
    let lit = pow(abs(dot(bn, lightDir())), 2.0);
    let edge = ss(-1.2, -0.5, bd);
    color = mix(color, vec3f(1.0), edge * mix(0.06 + 0.5 * lit, 0.08 + 0.3 * lit, uDark()));
    result = vec4f(color * mask, mask);
  }

  if (uLift() > 0.001) {
    tint = uTint() * mix(1.0, LENS_CLEAR, uLift());
    clearness = uLift();
    let q = p - uCenter();
    let radius = 38.0;
    let own = rbox(q, uHalf(), radius);
    let d = mix(own, smin(own, bd, uNeck()), ss(-2.0, 1.0, bd));
    let below = rbox(q - vec2f(0.0, 10.0), uHalf() - 6.0, radius);
    let shade = uLift() * mix(0.07, 0.3, uDark()) * (1.0 - ss(-3.0, 14.0, below));
    let body = 1.0 - ss(-0.5, 0.5, d);
    if (d < 26.0) {
      var over = vec4f(0.0, 0.0, 0.0, shade * (1.0 - body));
      if (body > 0.0) {
        let n = normalOf(q, uHalf(), radius);
        let low = min(1.0, uHalf().y / 38.5);
        let thin = mix(sqrt(low), max(0.3, 2.0 * low - 1.0), max(0.0, n.y));
        let depth = max(0.0, -d);
        let wet = 1.0 - ss(0.0, 4.0, own);
        let unbent = p;
        let seen = uCenter() + q / (1.0 + LENS_ZOOM * uLift() * wet);
        let rimWidth = max(8.0, min(uHalf().x, uHalf().y) * 0.55);
        let edge = clamp(1.0 - depth / rimWidth, 0.0, 1.0);
        let reach = edge * edge * LENS_REACH * thin * uLift() * wet;
        let across = q / max(uHalf(), vec2f(1.0));
        let split = (vec2f(across.x * (1.2 + 2.0 * abs(uMotion())), across.y * 0.6) + vec2f(uMotion() * 1.5, 0.0)) * uLift();
        var color: vec3f;
        let rr = (depth - 10.5) / 5.0;
        let ring = exp(-rr * rr) * mix(0.04, 0.07, uDark()) * ss(0.55, -0.4, n.y) * uLift();
        let wash = ss(-3.5, -0.5, d) * mix(0.1, 0.05, uDark()) * (0.4 + 0.6 * abs(n.y)) * uLift();
        if (edge <= 0.0) {
          let under = mix(ground(unbent), vec3f(0.2 * uDark()), ring);
          let ir = strokes(seen + split);
          let ig = strokes(seen);
          let ib = strokes(seen - split);
          color = vec3f(
            under.r * (1.0 - ir.a) + ir.r,
            under.g * (1.0 - ig.a) + ig.g,
            under.b * (1.0 - ib.a) + ib.b);
        } else {
          var sum = vec3f(0.0);
          var weight = vec3f(0.0);
          var c = ground(unbent);
          c = mix(mix(c, vec3f(0.2 * uDark()), ring), vec3f(1.0), wash);
          for (var i = 0; i < 9; i++) {
            let k = f32(i) / 8.0;
            let w = max(vec3f(0.0), 1.0 - abs(vec3f(k) - vec3f(0.1, 0.5, 0.9)) * 1.9);
            let turn = (k - 0.5) * 2.0;
            let ink = strokes(seen + n * reach * (1.0 + 0.3 * turn) + turn * split * (1.0 + 2.0 * edge));
            sum += (c * (1.0 - ink.a) + ink.rgb) * w;
            weight += w;
          }
          color = sum / weight;
        }
        color = mix(color, vec3f(uDark()), mix(0.09, 0.15, uDark()) * (1.0 - uLift()));
        let rainbow = 0.5 + 0.5 * cos(6.2832 * (d * 0.11 + n.x * 0.22 + n.y * 0.3 + vec3f(0.0, 0.33, 0.67)));
        let film = ss(-9.0, -5.0, d) * (1.0 - ss(-2.0, -0.6, d));
        color = mix(color, color * (0.8 + 0.4 * rainbow), film * (0.14 + 0.24 * abs(uMotion())) * uLift());
        let sun = lightDir();
        let band = ss(-7.0, -1.6, d) * (1.0 - ss(-1.0, -0.2, d));
        let glint = pow(max(0.0, dot(n, sun)), 7.0) * mix(0.42, 0.3, uDark())
                  + pow(max(0.0, -dot(n, sun)), 9.0) * mix(0.16, 0.12, uDark());
        color = mix(color, vec3f(1.0), band * glint * uLift());
        let hair = ss(-0.9, -0.4, d);
        color = mix(color, vec3f(0.5), hair * uLift() * (0.2 + 0.1 * n.y));
        over = vec4f(clamp(color, vec3f(0.0), vec3f(1.0)) * body, body + over.a);
      }
      result = over + result * (1.0 - over.a);
    }
  }
  return result;
}
`;

/** The lens on WebGPU: pictures in, one frame out. */
export class GpuLens {
  lost = false;
  private textures: (GPUTexture | null)[] = [null, null, null];
  private group: GPUBindGroup | null = null;
  private buffer: GPUBuffer;
  private sampler: GPUSampler;

  private constructor(
    private device: GPUDevice,
    private context: GPUCanvasContext,
    private pipeline: GPURenderPipeline,
  ) {
    this.buffer = device.createBuffer({
      size: GPU_FLOATS * 4,
      usage: BUFFER.UNIFORM | BUFFER.COPY_DST,
    });
    this.sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  }

  /** Null where WebGPU is missing or cannot draw it: then WebGL draws it. The
   * canvas is taken only once everything else has worked, so WebGL can still
   * have it otherwise. */
  static async create(
    canvas: HTMLCanvasElement,
    code: string,
    onLost: () => void,
  ): Promise<GpuLens | null> {
    const gpu = typeof navigator === "undefined" ? undefined : navigator.gpu;
    if (!gpu) return null;
    try {
      const adapter = await gpu.requestAdapter();
      if (!adapter) return null;
      const device = await adapter.requestDevice();
      const module = device.createShaderModule({ code });
      const info = await module.getCompilationInfo();
      const errors = info.messages.filter((m) => m.type === "error");
      if (errors.length) {
        console.warn("dock gpu:", errors.map((m) => `${m.lineNum}: ${m.message}`).join("\n"));
        device.destroy();
        return null;
      }
      const format = gpu.getPreferredCanvasFormat();
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module, entryPoint: "vs" },
        fragment: { module, entryPoint: "fs", targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
      if (!context) {
        device.destroy();
        return null;
      }
      context.configure({ device, format, alphaMode: "premultiplied" });
      const lens = new GpuLens(device, context, pipeline);
      void device.lost.then(() => {
        lens.lost = true;
        onLost();
      });
      return lens;
    } catch (error) {
      console.warn("dock gpu:", error);
      return null;
    }
  }

  upload(unit: number, layer: HTMLCanvasElement) {
    if (this.lost || !layer.width || !layer.height) return;
    const { device } = this;
    let texture = this.textures[unit];
    if (!texture || texture.width !== layer.width || texture.height !== layer.height) {
      texture?.destroy();
      texture = device.createTexture({
        size: [layer.width, layer.height],
        format: "rgba8unorm",
        usage:
          TEXTURE.TEXTURE_BINDING | TEXTURE.COPY_DST | TEXTURE.RENDER_ATTACHMENT,
      });
      this.textures[unit] = texture;
      this.group = null;
    }
    device.queue.copyExternalImageToTexture(
      { source: layer },
      { texture, premultipliedAlpha: true },
      [layer.width, layer.height],
    );
  }

  draw(values: Float32Array<ArrayBuffer>) {
    if (this.lost) return;
    const [page, blur, ink] = this.textures;
    if (!page || !blur || !ink) return;
    const { device } = this;
    this.group ??= device.createBindGroup({
      layout: this.pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.buffer } },
        { binding: 1, resource: this.sampler },
        { binding: 2, resource: page.createView() },
        { binding: 3, resource: blur.createView() },
        { binding: 4, resource: ink.createView() },
      ],
    });
    device.queue.writeBuffer(this.buffer, 0, values);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.context.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
    });
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, this.group);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  dispose() {
    this.textures.forEach((texture) => texture?.destroy());
    this.buffer.destroy();
    this.device.destroy();
  }
}
