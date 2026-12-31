// Web only. The strip of glass at the top of a screen, as in the native bars of
// iOS 26: the list passes under it blurred and very pale, it ends in a straight
// cut a little below the buttons, and it is not there while the page rests at
// its top. Measured frame by frame on Mario's two iPhone videos (31/12), with
// the same list behind: what is seen is 74 % veil, 14 % of the list a little
// blurred and 12 % of it very blurred. It is all `backdrop-filter`: the page is
// never pictured, Safari moves it by itself.
import { useEffect, useId, useInsertionEffect, useState } from "react";
import { TOP_GLASS } from "./bar-button";
import { setTopVeil } from "./native-feel";

/** Blur of the list (pt): at the cut, and what is added higher up, from
 * `from` to `to` pt above the cut. */
const NEAR = { blur: 2.1 };
const FAR = { blur: 4, from: 22, to: 46 };
/** The light of the photos around them: how blurred, and its part. */
const HALO = { blur: 16, part: 0.46 };
/** How much of the strip is its own colour. */
const VEIL = { light: 0.68, dark: 0.72 };
const SATURATION = { light: 1.4, dark: 1.2 };
/** On a dark page the strip is a little lighter than the page (levels of 255):
 * bare, and the colour of its veil. On a light one they are the same. */
const LIFT = { bare: 7.3, veil: 9.8 };
/** The layers go on below the cut, so that the blur at the cut knows what is
 * under it (pt). */
const BEYOND = 24;
/** What passes dissolves as it gets to the top of the page (pt): the status
 * bar above it is not part of the page, and nothing can go on there. */
const TOP = 14;
/** It comes and goes in this time, wherever the finger is (ms). */
const COMES = 218;
const CURVE = "cubic-bezier(.28,.56,.33,.91)";
/** The status bar follows it in these steps: when (ms), and how much. */
const STEPS = [
  [30, 0.35],
  [80, 0.7],
  [150, 0.92],
  [COMES, 1],
] as const;

const cut = `linear-gradient(to top, transparent ${BEYOND}px, #000 ${BEYOND}px)`;
const rise = `linear-gradient(to top, transparent ${BEYOND + FAR.from}px, #000 ${BEYOND + FAR.to}px)`;

const CSS = `
[data-top-glass] { position: absolute; inset: 0; pointer-events: none; }
[data-top-glass] > div { position: absolute; left: 0; right: 0; top: 0; bottom: -${BEYOND}px; opacity: 0; visibility: hidden; -webkit-mask-image: ${cut}; mask-image: ${cut}; transition: opacity ${COMES}ms ${CURVE}, visibility 0s ${COMES}ms; }
[data-top-glass][data-on] > div { opacity: 1; visibility: visible; transition-delay: 0s; }
[data-top-glass] > [data-layer="halo"] { -webkit-backdrop-filter: blur(${HALO.blur}px); backdrop-filter: blur(${HALO.blur}px); }
[data-top-glass][data-on] > [data-layer="halo"] { opacity: ${HALO.part}; }
[data-top-glass] > [data-layer="far"] { -webkit-backdrop-filter: blur(${FAR.blur}px); backdrop-filter: blur(${FAR.blur}px); -webkit-mask-image: ${rise}; mask-image: ${rise}; }
[data-top-glass] > [data-layer="near"] { -webkit-backdrop-filter: blur(${NEAR.blur}px) saturate(var(--rich)); backdrop-filter: blur(${NEAR.blur}px) saturate(var(--rich)); background-image: linear-gradient(to bottom, var(--bare), var(--veil) ${TOP}px); }
[data-over-glass] { --clear-white: .125; }
@media (prefers-reduced-transparency: reduce) { [data-top-glass] > div { background: var(--bare) !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; } }
@media (prefers-reduced-motion: reduce) { [data-top-glass] > div { transition: none; } }
`;

/** Red, green and blue of "#RRGGBB" (white for anything else). */
function channels(color: string) {
  const hex = /^#(..)(..)(..)$/.exec(color);
  return hex
    ? hex.slice(1).map((part) => parseInt(part, 16))
    : [255, 255, 255];
}
const isDark = (color: string) =>
  channels(color).reduce((sum, value) => sum + value, 0) < 384;
/** Its colour over a bare page. */
function bareGlass(background: string) {
  if (!isDark(background)) return background;
  return `#${channels(background)
    .map((value) =>
      Math.round(Math.min(255, value + LIFT.bare))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Its layers, one over the other: the page is behind all of them. None of its
 * parents may have an opacity, a filter or a mask, or they would see nothing. */
export function TopGlass({ background }: { background: string }) {
  const dark = isDark(background);
  const veil = channels(background).map((value) =>
    dark ? Math.min(255, value + LIFT.veil) : value,
  );
  return (
    <div
      data-top-glass=""
      style={
        {
          "--rich": dark ? SATURATION.dark : SATURATION.light,
          "--bare": bareGlass(background),
          "--veil": `rgba(${veil.join(",")},${dark ? VEIL.dark : VEIL.light})`,
        } as object
      }
    >
      <div data-layer="halo" />
      <div data-layer="far" />
      <div data-layer="near" />
    </div>
  );
}

/** Turns the strip on and off, and with it the status bar, which is outside
 * the page and takes the colour of the bare strip. */
class TopLight {
  private on = false;
  /** The colour of the status bar with the strip on: none if it is the same,
   * or while another screen is in front. */
  private tone = "";
  private timers: number[] = [];

  constructor(private readonly id: string) {}

  follow(tone: string) {
    this.stop();
    if (this.tone && !tone) setTopVeil(this.id, this.tone, 0);
    this.tone = tone;
    if (tone && this.on) setTopVeil(this.id, tone, 1);
  }

  set(strip: Element | null | undefined, on: boolean) {
    if (this.on === on) return;
    this.on = on;
    strip?.toggleAttribute("data-on", on);
    // The buttons of its bar are a little lighter over it (glass-surface).
    strip?.parentElement?.parentElement?.toggleAttribute("data-over-glass", on);
    this.stop();
    const { tone } = this;
    if (!tone) return;
    this.timers = STEPS.map(([ms, part]) =>
      window.setTimeout(
        () => setTopVeil(this.id, tone, on ? part : 1 - part),
        ms,
      ),
    );
  }

  private stop() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }
}

const STYLE = "haki-top-glass";
export function useTopGlass(background: string, focused: boolean) {
  const id = useId();
  const [light] = useState(() => new TopLight(id));
  const bare = bareGlass(background);
  const tone = TOP_GLASS && focused && bare !== background ? bare : "";
  useInsertionEffect(() => {
    if (!TOP_GLASS || document.getElementById(STYLE)) return;
    const style = document.createElement("style");
    style.id = STYLE;
    style.textContent = CSS;
    document.head.append(style);
  }, []);
  useEffect(() => {
    light.follow(tone);
    return () => light.follow("");
  }, [light, tone]);
  return light;
}
