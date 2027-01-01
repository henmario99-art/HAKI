// Web only. The glass of the new bar (barra-nueva.web.tsx), drawn with WebGL2
// on one canvas over the bar. Started from the glass of 23/12 (HAKI-fisica-barra,
// vidrio-motor.ts); its laws are read on Mario's videos of the native bar:
//
//   the page is read `BEND · (1 - sqrt(1 - u²))` further in, u = 1 - depth/EDGE
//
// which is what a pane with a round edge does. The bubble is one capsule that
// is drawn out whole, its rim and its lens with it. Its lens was read off the
// video in tables, a value for each point of depth (BACK, INK, MIX): the page
// comes from further out, names and icons from further in, and each colour is
// moved along the rim, one way above and below and the other at the ends.
//
// Safari cannot bend the live page, so the page is a picture of the DOM
// (dock-paint.ts) that slides with the scroll. Its texture is a ring: what
// comes in takes the place of what went furthest away, and only that is loaded.
import type { Plan, Pose, Rect } from "./barra-nueva-movimiento";
import { paintDom, type Area } from "./dock-paint";

/** How far the canvas reaches past the bar, above and below (pt). */
export const MARGIN = 34;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uPage, uPlain, uFull;
uniform vec2 uView, uPageAt, uPageSize, uInkAt, uInkSize;
uniform float uDpr, uPageScale, uPageTurn, uDark, uLift, uBend, uGlow;
uniform vec4 uBar, uDrop, uRest;
uniform vec2 uStretch;
uniform vec4 uTabs[6];
// The icon that jumps: its middle, where its name begins, how many times as large.
uniform vec4 uPop;
// How light the page is behind the whole bar (0…1), on a light theme.
flat in float vAround;
out vec4 result;

// Every number of the material; pairs are light and dark.
// What the glass does to the light: how vivid, how much of it, how much veil.
// Over the clear view lies a mist of it, far out of focus (MIST_WIDE points).
const vec2 VIVID = vec2(1.939, 1.508), CLEAR = vec2(.283, .381), VEIL = vec2(.602, .12);
const vec2 MIST = vec2(.1, .165), MIST_VIVID = vec2(4.461, 1.276);
// A light bar lets through more of a dark part of the page (a photo) than of
// what is written on white: DEEP more, all of it when the mist is as dark as
// DEEP_FROM and none from DEEP_TO on. White (DEEP_TOP) stays as it is. And less
// of it (DEEP_LESS) where nearly all behind the bar is light: a small photo on
// a white page stays pale.
const float DEEP = .28, DEEP_FROM = .426, DEEP_TO = .985, DEEP_TOP = .97;
const float DEEP_LESS = .951, DEEP_LESS_FROM = .7, DEEP_LESS_TO = 1.05;
const float MIST_WIDE = 10.797;
// The bar's round edge: how far it moves what is behind, over how many points.
const float BEND = 31.053, EDGE = 14.883, BLUR = .696;
const vec2 BAR_SHADE = vec2(.026, .017), BAR_LIP = vec2(.144, .019);
// Its hairline, how strong at the ends, and how much more below than above; and
// how deep it lies.
const vec2 BAR_HAIR = vec2(.709, .282), BAR_HAIR_LOW = vec2(.277, .036), BAR_LINE = vec2(.82, .62);
const vec2 BAR_HAIR_LIT = vec2(.05, .249);
const vec2 BAR_HAIR_ENDS = vec2(.12, -.828);
const vec2 BAR_HAIR_WIDE = vec2(0., .95), BAR_HAIR_AT = vec2(-.2, 1.249);
// Where its shade lies at the ends, how wide it is, and how much deeper above
// (none below), and how wide its lip (of its half height).
const vec2 BAR_SHADE_AT = vec2(.09, .18);
const float BAR_SHADE_LOW = .215;
const float BAR_LIP_WIDE = .2;
// The hairline spills a little past the edge, more at the ends: how much, and
// how far (pt).
const vec2 BAR_OUT = vec2(.06, -.196);
const float BAR_OUT_ENDS = 1.25;
const vec2 BAR_OUT_WIDE = vec2(.45, .7);
const vec2 BAR_FALL = vec2(.006, .193);
// The bubble, by depth under its rim (pt): how far out it reads the page, how
// far in the names and icons (at the ends, above and below), and how much of it
// comes apart in colours.
const float BACK[21] = float[21](-1.11, 0., 1.13, 2.22, 3.1, 3.64, 3.81, 3.72, 3.48, 3.16, 2.93, 2.68, 2.31, 1.85, 1.4, 1., .68, .41, .17, 0., 0.);
const float INK[21] = float[21](9.81, 8.26, 6.87, 5.68, 4.57, 3.54, 2.6, 1.76, 1.05, .51, .2, .04, .05, .07, .06, .06, .01, -.02, -.01, 0., 0.);
const float INK_TOP[21] = float[21](2., 9.18, 8.06, 3.93, 4.31, 2.86, 2.25, .88, .86, 1.09, .29, .17, .15, .18, .17, .18, .19, .14, .07, 0., 0.);
const float INK_LOW[21] = float[21](10.06, 8.48, 6.95, 5.57, 4.35, 3.27, 2.33, 1.47, .76, .26, -.02, -.15, -.1, -.12, -.17, -.14, -.11, -.11, -.16, 0., 0.);
const float MIX[21] = float[21](1., 1., 1., .967, .89, .82, .747, .666, .574, .472, .368, .272, .191, .127, .079, .047, .028, .015, .006, 0., 0.);
#define READ(T, x) mix(T[int(x)], T[min(int(x) + 1, 20)], fract(x))
// What each of the nine looks gives to red, green and blue. Written out: as a
// table read inside the loop, Windows takes 20 s to build it instead of 4.
vec3 look(int i) {
  return i < 3 ? (i < 1 ? vec3(0., 0., .027) : i < 2 ? vec3(0., 0., .064) : vec3(0., .014, .21))
    : i < 6 ? (i < 4 ? vec3(.048, .208, .321) : i < 5 ? vec3(.212, .437, .253) : vec3(.345, .27, .107))
    : i < 7 ? vec3(.284, .071, .018) : i < 8 ? vec3(.074, 0., 0.) : vec3(.037, 0., 0.);
}
// Colours come apart along the rim and across it; the page is read less far out
// at the ends (x) and a little further below than above (y).
const vec2 ALONG = vec2(13.155, 4.14), ACROSS = vec2(.243, .385), FAR = vec2(.196, .035);
// Towards two corners names and icons grow pale in red by the rim, and towards
// the other two in blue: how much on the sides, how much in a corner (twice the
// product of the normal), and how it goes away with depth (pt).
const float SLANT = -1.717;
const vec2 PALE_RED = vec2(-.151, .437), PALE_BLUE = vec2(.019, -.261), PALE = vec2(4.656, 1.053);
// How soft the clear view is through the bubble (lod of the picture).
const float SEEN = 1.481;
const float ZOOM = .161;
const vec2 GREY = vec2(.08, .476);
// A soft ring of shade under the rim, lower than it: whole above, gone below,
// where it comes out as the shadow of the bubble.
const float RING = .074, RING_AT = 2.372, RING_LOW = 6.8, RING_WIDE = 4.391;
const vec2 DROP_FALL = vec2(.059, .006);
// On light, the rim takes a rainbow as it turns. Every 15 degrees from the
// right, going down: how much more red and blue than green, in levels of 255,
// and how deep each lies, in points.
const vec4 ARCS[24] = vec4[24](
  vec4(6.7, -10.7, 1.6, 1.8), vec4(-13.9, 9.3, 1.7, 1.1), vec4(-17.9, 14.5, 3., 1.7),
  vec4(-16.7, 10.9, 3.5, 1.9), vec4(-13.4, 7.8, 2.8, 1.9), vec4(-9.1, 5.3, 3.2, 2.),
  vec4(-1.7, .5, 2.2, .8), vec4(-3.1, 1.7, 1.6, .8), vec4(-3., -8.6, 4.5, 3.),
  vec4(6.8, -10.3, 2., 3.9), vec4(14.2, -17.6, 1.9, 3.9), vec4(13.6, -14.2, 1.7, 3.6),
  vec4(8.9, -10.9, .8, 2.), vec4(-7.5, 1.7, 1.1, .8), vec4(-4.7, 2.7, 1.6, 1.5),
  vec4(-3.4, -4.8, .8, 3.9), vec4(-2.9, -2.8, 1.8, 4.2), vec4(-1.7, -2., 2.3, 4.5),
  vec4(-.2, .8, .8, .8), vec4(-1., 0., .8, .8), vec4(-1., -1.9, 1.4, 2.),
  vec4(-3., 1.1, 3.8, .8), vec4(.7, 7.3, .8, .8), vec4(4.1, -3.9, .8, 3.1));
const vec2 ARC = vec2(1., .2);
const float ARC_WIDE = 1.1;
// The rim: a dark hairline under a point wide, and in it, above and below, a
// light a little further in (DROP_LIT; less below than above by DROP_LIT_LOW),
// a little warm.
const vec2 HAIR = vec2(.8, 1.1), LIT_BLUE = vec2(.9, .84);
const float HAIR_AT = .2;
const vec2 DROP_LIT_LOW = vec2(-.1, 0.), DROP_LIT_AT = vec2(.3, 0.), DROP_LIT_WIDE = vec2(.65, 1.1);
// On light it is fainter along its top (HAIR_TOP of it is gone), as on Mario's
// capture of WhatsApp (31/12, 19:56): whole there, it looked drawn with a pen.
const float HAIR_TOP = .22;
const vec2 DROP_HAIR = vec2(.25, .5), DROP_LIT = vec2(.82, .37), DROP_LIP = vec2(.312, .031);
// How soon it fades from the middle to the corners.
const vec2 DROP_LIT_BOW = vec2(1., 4.);
// On light, where the edge runs straight (sooner gone in the curve the higher
// EVEN is), it is a white line of its own under the dark one: this much deeper,
// wider and stronger.
const float EVEN = 25.;
const vec3 DROP_LIT_EVEN = vec3(1.1, 1.9, -.15);
// Touched, the whole bar lights up, more around the bubble (GLOW_NEAR) as far
// as GLOW_REACH points.
const vec2 GLOW = vec2(.005, .014), GLOW_ADD = vec2(.043, .023);
const float GLOW_REACH = 168.;
const vec2 GLOW_NEAR = vec2(.085, .18);
float pick(vec2 pair) { return mix(pair.x, pair.y, uDark); }

float roundBox(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 q = abs(p) - h + r;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r;
}
vec2 roundNormal(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 q = abs(p) - h + r;
  vec2 g = q.x > 0. && q.y > 0. ? q : (q.x > q.y ? vec2(1., 0.) : vec2(0., 1.));
  return normalize(g + 1e-5) * vec2(p.x < 0. ? -1. : 1., p.y < 0. ? -1. : 1.);
}
/** How far a pane with a round edge moves what is seen at that depth. */
float roundEdge(float depth, float bend, float edge) {
  float u = clamp(1. - depth / edge, 0., 1.);
  return bend * (1. - sqrt(max(0., 1. - u * u)));
}
/** The page at a point of the canvas; lod in texels of its picture. */
vec3 page(vec2 p, float lod) {
  return textureLod(uPage, clamp((p - uPageAt) / uPageSize, 0., 1.) + vec2(0., uPageTurn), lod).rgb;
}
/** Softly out of focus, s points wide. */
vec3 soft(vec2 p, float s) {
  float lod = max(0., log2(max(1., s * uPageScale * .75)));
  vec3 c = page(p, lod) * 1.6;
  float w = 1.6;
  for (int i = 1; i < 9; i++) {
    float r = sqrt(float(i) / 8.) * 1.55;
    float a = float(i) * 2.39996;
    float k = exp(-.5 * r * r);
    c += page(p + vec2(cos(a), sin(a)) * r * s, lod) * k;
    w += k;
  }
  return c / w;
}
vec3 vivid(vec3 c, float much) {
  float g = dot(c, vec3(.213, .715, .072));
  return clamp(mix(vec3(g), c, much), 0., 1.);
}
/** What the glass does to the light that goes through it. */
vec3 tone(vec3 c, vec3 mist) {
  float deep = DEEP * (1. - uDark) * (1. - smoothstep(DEEP_FROM, DEEP_TO, dot(mist, vec3(.213, .715, .072))));
  deep *= 1. - DEEP_LESS * smoothstep(DEEP_LESS_FROM, DEEP_LESS_TO, vAround);
  return vivid(c, pick(VIVID)) * (pick(CLEAR) + deep) + vivid(mist, pick(MIST_VIVID)) * pick(MIST) + pick(VEIL) - DEEP_TOP * deep;
}
/** What the touch does to the light of the bar, its names and its icons. Those
 * seen in the bubble are not lit: black ones stay black there. */
vec2 touched(vec2 p) {
  float far = abs(p.x - uDrop.x) / GLOW_REACH;
  return vec2(1. + (pick(GLOW) + pick(GLOW_NEAR) * exp(-far * far * far)) * uGlow, pick(GLOW_ADD) * uGlow);
}
/** Light and shade of the bar's edge: a clear lip, a soft shade under it, and
 * a hairline: dark below on a light bar, bright above on a dark one. The touch
 * lights the bar, not the hairline, which on a dark bar stands out more. */
vec3 lip(vec3 c, float d, vec2 n, float size, vec2 touch) {
  float depth = max(0., -d);
  float under = (depth / size - BAR_SHADE_AT.x + BAR_SHADE_LOW * n.y) / BAR_SHADE_AT.y;
  float shade = exp(-under * under) * (1. - smoothstep(0., .6, n.y));
  c = mix(c, vec3(0.), shade * pick(BAR_SHADE));
  c = mix(c, vec3(1.), exp(-depth / (BAR_LIP_WIDE * size)) * pick(BAR_LIP));
  c = min(c * touch.x + touch.y, max(c, .9925));
  float hair = 1. - smoothstep(BAR_HAIR_WIDE.x, BAR_HAIR_WIDE.y, abs(d + pick(BAR_HAIR_AT)));
  float strong = max(0., pick(BAR_HAIR) + pick(BAR_HAIR_LOW) * n.y * abs(n.y) + pick(BAR_HAIR_ENDS) * n.x * n.x);
  return mix(c, vec3(pick(BAR_LINE)), min(1., hair * strong * (1. + pick(BAR_HAIR_LIT) * uGlow)));
}
float shadow(float d, float reach, float strength) {
  float k = 1. - clamp((d + reach * .3) / (reach * 1.3), 0., 1.);
  return k * k * strength;
}
vec4 over(vec4 top, vec4 under) { return top + under * (1. - top.a); }

/** Tab names and icons: from the bar at rest to the bar as it is now. */
vec2 atRest(vec2 p) { return uRest.xy + (p - uBar.xy) * uRest.zw / uBar.zw; }
vec4 ink(sampler2D from, vec2 rest) {
  vec2 uv = (rest - uInkAt) / uInkSize;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec4(0.);
  return textureLod(from, uv, 0.);
}
/** The tab in the middle of which c is, as chosen; its icon may jump. */
vec4 face(vec2 c, vec2 s) {
  if (abs(c.x - uPop.x) < .5 && s.y < uPop.z) s = uPop.xy + (s - uPop.xy) / uPop.w;
  return ink(uFull, s);
}
/** The chosen look of the tabs, each enlarged about its own centre: only the
 * two that can meet at a point are read. */
vec4 chosen(vec2 p) {
  vec2 q = atRest(p);
  float zoom = 1. + ZOOM * uLift;
  float a = -1e4, b = -1e4;
  for (int i = 0; i < 6; i++) {
    float c = uTabs[i].x;
    float on = step(abs(q.x - c), uTabs[i].y * zoom) * step(.001, uTabs[i].y);
    b = mix(b, a, on);
    a = mix(a, c, on);
  }
  if (a < -9e3) return vec4(0.);
  vec2 c = vec2(a, uRest.y);
  vec4 sum = face(c, c + (q - c) / zoom);
  if (b < -9e3) return sum;
  c.x = b;
  return over(sum, face(c, c + (q - c) / zoom));
}
vec3 bar(vec2 p, float blur, float lod) {
  vec2 q = p - uBar.xy;
  float d = roundBox(q, uBar.zw);
  vec2 n = roundNormal(q, uBar.zw);
  vec2 at = p - n * roundEdge(-d, BEND, EDGE) * uBend;
  vec3 c = blur > 0. ? soft(at, blur) : page(at, lod);
  vec3 mist = blur > 0. ? soft(at, MIST_WIDE) : page(at, log2(MIST_WIDE * uPageScale * 1.5));
  return lip(tone(c, mist), d, n, uBar.w, touched(p));
}
/** Page and bar, as the bubble sees them. */
vec3 ground(vec2 p) {
  float within = clamp(.5 - roundBox(p - uBar.xy, uBar.zw), 0., 1.);
  vec3 c = within < 1. ? page(p, .3) : vec3(0.);
  return within > 0. ? mix(c, bar(p, 0., SEEN), within) : c;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uView.y * uDpr - gl_FragCoord.y) / uDpr;
  float px = 1. / uDpr;
  float bd = roundBox(p - uBar.xy, uBar.zw);
  // On the capsule before it was drawn out: its depth and its normal.
  vec2 dq = (p - uDrop.xy) / uStretch, dh = uDrop.zw / uStretch;
  float e = roundBox(dq, dh);
  vec2 n = roundNormal(dq, dh);
  float d = e / length(n / uStretch);
  float body = clamp(.5 - d / px, 0., 1.);

  float fall = shadow(roundBox(p - uBar.xy - vec2(0., 5.), uBar.zw), 20., pick(BAR_FALL));
  float end = roundNormal(p - uBar.xy, uBar.zw).x;
  fall += pick(BAR_OUT) * (1. + BAR_OUT_ENDS * end * end) * exp(-max(bd, 0.) / pick(BAR_OUT_WIDE));
  vec4 color = vec4(0., 0., 0., fall);
  float barBody = clamp(.5 - bd / px, 0., 1.);
  // The bar out of focus, as it is seen outside the bubble or under a flat one.
  bool quiet = uLift < .004;
  vec3 rest = barBody > 0. || (quiet && body > 0.) ? bar(p, BLUR, 0.) : vec3(0.);
  if (barBody > 0. && body < 1.) {
    vec4 k = ink(uPlain, atRest(p));
    vec2 touch = touched(p);
    k.rgb = min(k.rgb * touch.x + touch.y * k.a, k.a);
    color = over(vec4(over(k, vec4(rest, 1.)).rgb, 1.) * barBody, color);
  }
  // The bubble's own shadow falls on bar and page alike.
  float low = e + 2.85 - 8.5 * n.y;
  low /= low > 0. ? 2.6 : 3.3;
  float under = exp(-.5 * low * low) * pick(DROP_FALL) * uLift * (1. - body);
  color = over(vec4(0., 0., 0., under), color);

  if (body > 0.) {
    float depth = max(0., -e);
    float grey = (1. - uLift) * pick(GREY);
    // Red goes this way (pt), blue the other.
    float corner = 2. * n.x * n.y;
    vec2 apart = (vec2(-n.y, n.x) * (ALONG.x * n.y * n.y - ALONG.y + SLANT * corner) - n * (ACROSS.x + ACROSS.y * n.x * n.y)) * vec2(1., uStretch.y) * uLift;
    // Deep inside, or flat, the light goes straight through: only the middle look.
    bool deep = quiet || depth >= 20.;
    float level = asin(min(1., abs(n.y))) * .6366;
    float back = 0., run = 0., mixes = 0.;
    if (!deep) {
      back = READ(BACK, depth) * (1. - FAR.x * max(0., 1. - level * 3.)) * (1. + FAR.y * n.y) * uLift;
      float rows = n.y < 0. ? READ(INK_TOP, depth) : READ(INK_LOW, depth);
      run = mix(READ(INK, depth), rows, clamp(level * 3. - 2., 0., 1.)) * uLift;
      mixes = READ(MIX, depth);
    }
    // Of the capsule before it was drawn out, like the depth.
    vec2 outward = n * uStretch;
    float pale = deep ? 0. : max(0., PALE.x - PALE.y * depth) * uLift;
    vec3 kept = 1. - clamp(vec3(PALE_RED.x + PALE_RED.y * corner, 0., PALE_BLUE.x + PALE_BLUE.y * corner) * pale, 0., 1.);
    vec3 c = vec3(0.);
    for (int i = deep ? 4 : 0; i < (deep ? 5 : 9); i++) {
      vec3 w = look(i) * mixes + (i == 4 ? 1. - mixes : 0.);
      vec2 aside = apart * (1. - float(i) * .25);
      vec3 g = mix(quiet ? rest : ground(p + outward * back + aside), vec3(0.), grey);
      vec4 v = chosen(p + aside - outward * run);
      c += (g * (1. - v.a * kept) + v.rgb * kept) * w;
    }
    float turn = min(mod(atan(n.y, n.x) * 3.8197 + 24., 24.), 23.99);
    vec4 arcs = mix(ARCS[int(turn)], ARCS[(int(turn) + 1) % 24], fract(turn));
    vec2 arc = (depth - arcs.zw) / ARC_WIDE;
    arc = exp(-.5 * arc * arc) * arcs.xy / 255.;
    c *= 1. + (vec3(arc.x, 0., arc.y) - (arc.x + arc.y) / 3.) * pick(ARC) * uLift;
    float ring = (depth - RING_AT + RING_LOW * n.y) / RING_WIDE;
    c *= 1. - RING * exp(-.5 * ring * ring) * (1. - smoothstep(.72, .97, n.y)) * uLift;
    c = mix(c, vec3(1.), exp(-depth / 2.6) * pick(DROP_LIP) * uLift);
    // It comes in later than the glass.
    float formed = uLift * uLift;
    float off = d + HAIR_AT;
    c *= 1. - (1. - smoothstep(0., pick(HAIR), abs(off))) * formed * pick(DROP_HAIR) * (1. - HAIR_TOP * (1. - uDark) * smoothstep(.8, 1., -n.y));
    // Its light comes apart too: blue at one end, orange at the other.
    float red = roundNormal(dq - apart * .4, dh).y, blue = roundNormal(dq + apart * .4, dh).y;
    vec3 shine = pow(abs(vec3(red, n.y, blue)), vec3(pick(DROP_LIT_BOW)));
    shine *= vec3(1., 1., pick(LIT_BLUE)) * (1. + pick(DROP_LIT_LOW) * n.y);
    float even = pow(abs(n.y), EVEN) * (1. - uDark);
    float lit = 1. - smoothstep(0., pick(DROP_LIT_WIDE) + DROP_LIT_EVEN.y * even, abs(off + pick(DROP_LIT_AT) + DROP_LIT_EVEN.x * even));
    c = mix(c, vec3(1.), lit * lit * shine * formed * pick(DROP_LIT) * (1. + DROP_LIT_EVEN.z * even));
    color = over(vec4(clamp(c, 0., 1.), 1.) * body, color);
  }
  result = color;
}`;

const VERTEX = `#version 300 es
in vec2 a;
uniform sampler2D uPage;
uniform vec2 uPageAt, uPageSize;
uniform float uPageScale, uPageTurn;
uniform vec4 uBar;
flat out float vAround;
void main() {
  gl_Position = vec4(a, 0., 1.);
  // Seven looks along the bar, 40 points wide each. Once a frame, not a pixel.
  vec3 sum = vec3(0.);
  for (int i = -3; i <= 3; i++) {
    vec2 p = uBar.xy + vec2(float(i) / 3. * max(0., uBar.z - 20.), 0.);
    sum += textureLod(uPage, clamp((p - uPageAt) / uPageSize, 0., 1.) + vec2(0., uPageTurn), log2(40. * uPageScale)).rgb;
  }
  vAround = dot(sum / 7., vec3(.213, .715, .072));
}`;

/** A piece of the DOM as a texture, and where it was: the page on the canvas,
 * names and icons on the bar, which they never leave. */
class Layer {
  canvas = document.createElement("canvas");
  area: Area = { left: 0, top: 0, width: 1, height: 1 };
  texture: WebGLTexture | null = null;
  constructor(readonly mips = false) {}
}

export class Motor {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  /** The glass being made ready, off the page's own time where the phone can. */
  private making: WebGLProgram | null = null;
  private places = new Map<string, WebGLUniformLocation | null>();
  private page = new Layer(true);
  private plain = new Layer();
  private full = new Layer();
  private pageScale = 1;
  private strip = document.createElement("canvas");
  /** Where the top of the picture was when it was taken, and which row of the
   * ring that top is on now (dots). */
  private home = 0;
  private turn = 0;
  private dpr = 1;
  private view = { width: 1, height: 1 };
  dark = false;
  /** How far the page has scrolled since it was pictured (pt). */
  slid = 0;
  /** How much the bar bends what is behind it (0…1). */
  bend = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    /** The glass is ready: at first, and each time the phone took the graphics
     * away and gave them back. */
    private onReady: () => void,
  ) {
    canvas.addEventListener("webglcontextlost", this.lose);
    canvas.addEventListener("webglcontextrestored", this.regain);
    this.start();
  }
  get works() {
    return !!this.gl;
  }
  /** How far the picture is from where it was taken (pt): down the page, more
   * than 0. */
  get drift() {
    return this.home - this.page.area.top + this.slid;
  }
  get ready() {
    return !!(this.gl && this.page.texture && this.full.texture);
  }
  private lose = (event: Event) => {
    event.preventDefault();
    this.gl = this.making = null;
    for (const layer of [this.page, this.plain, this.full]) layer.texture = null;
  };
  private regain = () => this.start();

  private start() {
    const gl = this.canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
    });
    if (!gl || gl.isContextLost()) return;
    const program = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    this.making = program;
    // Asking whether it linked stops the page until it has: only once it says
    // it is done.
    const side = gl.getExtension("KHR_parallel_shader_compile");
    const look = () => {
      if (this.making !== program) return;
      if (side && !gl.getProgramParameter(program, side.COMPLETION_STATUS_KHR))
        setTimeout(look, 50);
      else this.finish(gl, program);
    };
    look();
  }
  private finish(gl: WebGL2RenderingContext, program: WebGLProgram) {
    this.making = null;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (__DEV__) console.warn("barra nueva:", gl.getProgramInfoLog(program));
      return;
    }
    this.places.clear();
    this.program = program;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const corners = new Float32Array([-1, -1, 3, -1, -1, 3]);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.gl = gl;
    this.onReady();
  }
  private at(name: string) {
    if (!this.places.has(name))
      this.places.set(name, this.gl!.getUniformLocation(this.program!, name));
    return this.places.get(name) ?? null;
  }

  resize(width: number, height: number) {
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    this.view = { width, height };
    const w = Math.round(width * this.dpr);
    const h = Math.round(height * this.dpr);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  private upload(layer: Layer) {
    const { gl } = this;
    if (!gl) return;
    layer.texture ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, layer.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_WRAP_T,
      layer === this.page ? gl.REPEAT : gl.CLAMP_TO_EDGE,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      layer.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      layer.canvas,
    );
    if (layer.mips) gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** Pictures what is behind the bar. `area` is on the screen, `origin` where
   * the canvas begins there. */
  capturePage(
    root: Element,
    skip: Element | null,
    area: Area,
    origin: { left: number; top: number },
    background: string,
  ) {
    this.pageScale = Math.min(2, this.dpr);
    paintDom(this.page.canvas, root, area, this.pageScale, background, skip);
    this.page.area = {
      ...area,
      left: area.left - origin.left,
      top: area.top - origin.top,
    };
    this.home = this.page.area.top;
    this.slid = this.turn = 0;
    this.upload(this.page);
  }
  /** The page scrolled: the picture moves back over the bar, and only the part
   * that came in is painted and loaded. Up to where the ring closes: what is
   * left is for the next frame, long before it is seen. */
  slidePage(
    root: Element,
    skip: Element | null,
    origin: { left: number; top: number },
    background: string,
  ) {
    const { gl, page, strip, pageScale: scale } = this;
    const { area } = page;
    const rows = page.canvas.height;
    const far = Math.round(this.drift * scale);
    const dots =
      far > 0
        ? Math.min(far, rows - this.turn)
        : -Math.min(-far, this.turn || rows);
    if (!gl || !page.texture || !dots) return;
    const by = dots / scale;
    const top = area.top - this.slid;
    const height = Math.abs(by);
    const part: Area = {
      left: area.left + origin.left,
      top: (by > 0 ? top + area.height : top - height) + origin.top,
      width: area.width,
      height,
    };
    paintDom(strip, root, part, scale, background, skip);
    // Down the page, over what was at its top; up, over what was at its foot.
    const first = dots > 0 ? this.turn : (this.turn || rows) + dots;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, page.texture);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      0,
      first,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      strip,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    this.turn = dots > 0 ? (this.turn + dots) % rows : first;
    page.area = { ...area, top: top + by };
    this.slid = 0;
  }
  /** Pictures names and icons, a little sharper than the screen. `bar` is where
   * the bar was then: it may be sliding in with its page. */
  captureInk(
    plain: Element,
    full: Element,
    area: Area,
    bar: { left: number; top: number },
  ) {
    for (const [layer, el] of [
      [this.plain, plain],
      [this.full, full],
    ] as const) {
      const scale = Math.max(2, this.dpr) * 1.2;
      paintDom(layer.canvas, el, area, scale, null);
      layer.area = {
        ...area,
        left: area.left - bar.left,
        top: area.top - bar.top,
      };
      this.upload(layer);
    }
  }

  /** `at` is the top left corner of the bar at rest on the canvas; `tabs` the
   * middle of each tab on the bar and how far its picture reaches. */
  draw(
    pose: Pose,
    at: { x: number; y: number },
    rest: Pick<Plan, "width" | "height" | "icon">,
    tabs: [number, number][],
  ) {
    const { gl, dpr, view, page, plain } = this;
    if (!gl || !this.ready) return false;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const bind = (name: string, unit: number, layer: Layer) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      gl.uniform1i(this.at(name), unit);
    };
    bind("uPage", 0, page);
    bind("uPlain", 1, plain);
    bind("uFull", 2, this.full);
    const rect = (name: string, r: Rect) =>
      gl.uniform4f(this.at(name), at.x + r.x, at.y + r.y, r.hx, r.hy);
    const hx = rest.width / 2;
    const hy = rest.height / 2;
    rect("uRest", { x: hx, y: hy, hx, hy });
    rect("uBar", pose.bar);
    rect("uDrop", pose.drop);
    gl.uniform2f(this.at("uStretch"), pose.stretch.x, pose.stretch.y);
    gl.uniform2f(this.at("uView"), view.width, view.height);
    gl.uniform1f(this.at("uDpr"), dpr);
    gl.uniform2f(this.at("uPageAt"), page.area.left, page.area.top - this.slid);
    gl.uniform2f(this.at("uPageSize"), page.area.width, page.area.height);
    gl.uniform1f(this.at("uPageScale"), this.pageScale);
    gl.uniform1f(this.at("uPageTurn"), this.turn / page.canvas.height);
    gl.uniform2f(this.at("uInkAt"), at.x + plain.area.left, at.y + plain.area.top);
    gl.uniform2f(this.at("uInkSize"), plain.area.width, plain.area.height);
    gl.uniform1f(this.at("uDark"), this.dark ? 1 : 0);
    gl.uniform1f(this.at("uLift"), pose.lift);
    gl.uniform1f(this.at("uGlow"), pose.glow);
    gl.uniform1f(this.at("uBend"), this.bend);
    const list = new Float32Array(24);
    tabs.slice(0, 6).forEach(([x, reach], i) => list.set([at.x + x, reach], i * 4));
    gl.uniform4fv(this.at("uTabs"), list);
    const { middle, foot } = rest.icon;
    const own = at.x + (tabs[pose.tab]?.[0] ?? -999);
    gl.uniform4f(this.at("uPop"), own, at.y + middle, at.y + foot, pose.pop);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  dispose() {
    this.canvas.removeEventListener("webglcontextlost", this.lose);
    this.canvas.removeEventListener("webglcontextrestored", this.regain);
    for (const layer of [this.page, this.plain, this.full])
      this.gl?.deleteTexture(layer.texture);
    if (this.program) this.gl?.deleteProgram(this.program);
    this.gl = this.making = null;
  }
}
