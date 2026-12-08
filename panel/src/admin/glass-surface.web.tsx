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
/** ...and under it. */
const drop = (dark: boolean) =>
  dark ? "0 4px 16px rgba(0,0,0,.3)" : "0 3px 14px rgba(0,0,0,.055)";

/** A lens's rim: a fine bright ring, lit above on the left, a faint dark line
 * outside for white pages, and a short contact shadow instead of a halo. */
const lensRim = (dark: boolean) =>
  dark
    ? "inset 0 0 0 .75px rgba(255,255,255,.18), inset 1px 1.5px 1px rgba(255,255,255,.34), inset -1px -1.5px 1.5px rgba(255,255,255,.08), 0 0 0 .5px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.35)"
    : "inset 0 0 0 .75px rgba(255,255,255,.8), inset 1px 1.5px 1px rgba(255,255,255,.95), inset -1px -1.5px 1.5px rgba(0,0,0,.07), 0 0 0 .5px rgba(0,0,0,.13), 0 2px 7px rgba(0,0,0,.1)";
/** The lens: little blur at the rim, and this much more behind the symbol. */
const LENS_BLUR = { rim: 2.5, middle: 12 };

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
  lens = false,
  style,
}: GlassSurfaceProps) {
  const c = usePalette();
  const { reduceTransparency } = useMotion();
  const desktop = useDesktopWeb();
  const isDark = dark ?? c.dark;
  const solid = isDark ? "#242928" : "#F4F6F4";
  const fill = (!reduceTransparency && tint) || solid;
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
  if (lens && backdropBlur && !reduceTransparency) {
    const filter = (size: number) => ({
      backdropFilter: `blur(${size}px) saturate(1.7)`,
      WebkitBackdropFilter: `blur(${size}px) saturate(1.7)`,
    });
    const round = { position: "absolute", inset: 0, borderRadius: radius, pointerEvents: "none" } as const;
    // Two siblings, each looking at the page itself: one inside another
    // would only see its parent.
    const middle = "radial-gradient(circle, #000 0 34%, rgba(0,0,0,.55) 52%, transparent 74%)";
    return (
      <>
        <div
          aria-hidden
          style={{
            ...round,
            ...filter(LENS_BLUR.middle),
            backgroundColor: fill,
            maskImage: middle,
            WebkitMaskImage: middle,
          }}
        />
        <div
          aria-hidden
          style={{
            ...round,
            ...filter(LENS_BLUR.rim),
            backgroundColor: `color-mix(in srgb, ${fill} 45%, transparent)`,
            boxShadow: lensRim(isDark),
          }}
        />
      </>
    );
  }
  const blur = `blur(${backdropBlur}px) saturate(1.7)`;
  const look: CSSProperties = {
    boxShadow: topFade || flat ? edge(isDark) : `${edge(isDark)}, ${drop(isDark)}`,
    backgroundColor:
      backdropBlur && !reduceTransparency && fill.startsWith("#")
        ? `color-mix(in srgb, ${fill} 66%, transparent)`
        : fill,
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
        style={{ borderRadius: radius, "--shadow": drop(isDark) } as object}
      />
      {glass}
    </>
  );
}
