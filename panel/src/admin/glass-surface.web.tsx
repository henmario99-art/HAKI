import type { CSSProperties } from "react";
import { StyleSheet, View } from "react-native";
import { useDesktopWeb } from "./desktop/use-desktop";
import type { GlassSurfaceProps } from "./glass-surface";
import { useMotion } from "./motion-context";
import { usePalette } from "./store";

/** Light caught by the edge of the glass, and the shade inside it... */
const edge = (dark: boolean) =>
  dark
    ? "0 0 0 .5px rgba(255,255,255,.14), inset .5px .8px .6px rgba(255,255,255,.3), inset -.5px -.8px .6px rgba(255,255,255,.14), inset 0 0 10px rgba(255,255,255,.05)"
    : "0 0 0 .5px rgba(0,0,0,.09), inset .6px .9px .6px rgba(255,255,255,.95), inset -.6px -.9px .6px rgba(255,255,255,.8), inset 0 0 9px rgba(0,0,0,.035)";
/** That of a glass with a colour of its own: a lighter lip at its top, and less
 * at its foot. White all around, as the others, it looked like plastic. */
const VIVID_EDGE =
  "inset 0 1.6px .6px -.8px rgba(255,255,255,.34), inset 0 -1.4px .6px -.8px rgba(255,255,255,.16)";
/** ...and under it. */
const drop = (dark: boolean) =>
  dark ? "0 4px 16px rgba(0,0,0,.3)" : "0 3px 14px rgba(0,0,0,.055)";

/** The clear glass of the top bar: how much richer than behind it, and how much
 * of it is its own colour. */
const CLEAR = { light: { rich: 2.6, tint: 44 }, dark: { rich: 1.7, white: 0.1 } };
/** Its edge on a dark page: a light line at its top and its foot. The negative
 * spread is what ends each line before the corner. */
const clearEdge =
  "inset 0 2.4px .4px -1.5px rgba(255,255,255,.15), inset 0 -2.4px .4px -1.5px rgba(255,255,255,.15)";
/** On a light one, a dark line that goes all around it, heavier at its sides
 * (Mario, 31/12: without its top and its foot it looked cut). It is a layer of
 * its own, over the light of the touch: the native one keeps it while held
 * (liquid-press.web.ts). */
const CLEAR_RIM =
  "inset 0 0 0 .5px rgba(0,0,0,.11), inset 2.2px 0 .3px -1.5px rgba(0,0,0,.15), inset -2.2px 0 .3px -1.5px rgba(0,0,0,.15)";
/** ...and its shape, on a light page too: a shade under its top and along its
 * sides, that leaves a bright lip at the edge. Flat white, it was paper: the
 * light of the touch could not be seen on it. Parts of black, from its top to
 * its foot, as measured on the native ones. All in one gradient, its colour
 * too: with two on a round button, its first press froze for 0.2 s. */
const CLEAR_SHAPE = [
  [0, 0],
  [7, 0.01],
  [13, 0.024],
  [19, 0.036],
  [26, 0.038],
  [34, 0.028],
  [46, 0.02],
  [62, 0.016],
  [86, 0.014],
  [95, 0.006],
  [100, 0],
] as const;
const shaped = (own: string) =>
  `linear-gradient(to bottom, ${CLEAR_SHAPE.map(
    ([at, part]) => `color-mix(in srgb, #000 ${part * 100}%, ${own}) ${at}%`,
  ).join(", ")})`;
const CLEAR_SIDES =
  "inset 9px 0 7px -7px rgba(0,0,0,.018), inset -9px 0 7px -7px rgba(0,0,0,.018)";
/** ...and its shadow, hardly there and only under it. */
const clearDrop = (dark: boolean) =>
  dark ? "0 4px 8px rgba(0,0,0,.12)" : "0 4px 6px rgba(0,0,0,.016)";
/** What makes this page white. */
const whiter = (page: string) => {
  const hex = /^#(..)(..)(..)$/.exec(page);
  const most = hex
    ? Math.max(...hex.slice(1).map((part) => parseInt(part, 16)))
    : 255;
  return (255 / Math.max(200, most)).toFixed(3);
};

/** Web: the glass of buttons and panels. With `backdropBlur` it lets the page
 * through; without it, it is the same material over nothing (cheaper: for the
 * controls inside a list). Desktop keeps its flat material. */
export function GlassSurface({
  radius = 28,
  tint,
  dark,
  backdropBlur = 0,
  topFade = false,
  flat = false,
  vivid = false,
  style,
}: GlassSurfaceProps) {
  const c = usePalette();
  const { reduceTransparency } = useMotion();
  const desktop = useDesktopWeb();
  const isDark = dark ?? c.dark;
  const solid = isDark ? "#222222" : "#FFFFFF";
  const fill = ((vivid || !reduceTransparency) && tint) || solid;
  if (desktop)
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radius, backgroundColor: fill },
          {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: isDark
              ? "rgba(255,255,255,.15)"
              : "rgba(255,255,255,.95)",
          },
          style,
        ]}
      />
    );
  // The buttons of a top bar take the colour of what passes under the strip of
  // glass they are on (top-glass.web.tsx), richer than the strip shows it.
  // Measured on Mario's videos (31/12). At rest they look as without it: on a
  // light page they are whiter than it, on a dark one a little lighter.
  const clear = topFade && backdropBlur > 0 && !reduceTransparency;
  const blur = !clear
    ? `blur(${backdropBlur}px) saturate(1.7)`
    : isDark
      ? `blur(${backdropBlur}px) saturate(${CLEAR.dark.rich})`
      : `blur(${backdropBlur}px) saturate(${CLEAR.light.rich}) brightness(${whiter(c.bg)})`;
  const own = isDark
    ? `rgba(255,255,255,var(--clear-white, ${CLEAR.dark.white}))`
    : `color-mix(in srgb, ${fill} ${CLEAR.light.tint}%, transparent)`;
  const look: CSSProperties = {
    boxShadow: clear
      ? isDark
        ? clearEdge
        : CLEAR_SIDES
      : topFade || flat
        ? edge(isDark)
        : `${vivid ? VIVID_EDGE : edge(isDark)}, ${drop(isDark)}`,
    // React Native Web drops a background colour it can't read, as these.
    ...(clear
      ? {
          backgroundImage: isDark
            ? `linear-gradient(${own}, ${own})`
            : shaped(own),
        }
      : {
          backgroundColor:
            backdropBlur && !reduceTransparency && fill.startsWith("#")
              ? `color-mix(in srgb, ${fill} 66%, transparent)`
              : fill,
        }),
    ...(backdropBlur && !reduceTransparency
      ? { backdropFilter: blur, WebkitBackdropFilter: blur }
      : null),
  };
  const glass = (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { borderRadius: radius },
        look as object,
        style,
      ]}
    />
  );
  if (!topFade) return glass;
  // Its own layer, so that only it fades (liquid-press.web.ts).
  return (
    <>
      <div
        aria-hidden
        data-top-fade=""
        style={{ borderRadius: radius, "--shadow": clear ? clearDrop(isDark) : drop(isDark) } as object}
      />
      {glass}
      {clear && !isDark ? (
        <div
          aria-hidden
          data-liquid-rim=""
          style={{ borderRadius: radius, boxShadow: CLEAR_RIM }}
        />
      ) : null}
    </>
  );
}
