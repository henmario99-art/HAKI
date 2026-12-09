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
/** The buttons of a top bar barely cast any (WhatsApp video, 08/12). */
const barDrop = (dark: boolean) =>
  dark ? "0 1px 4px rgba(0,0,0,.22)" : "0 1px 3px rgba(0,0,0,.03)";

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
  // The buttons of a top bar are clear glass, as in the native bars: the page
  // shows through, only a little blurred, under a faint tint.
  const clear = topFade;
  const blur = `blur(${clear ? 3 : backdropBlur}px) saturate(${clear ? 1.8 : 1.7})`;
  const look: CSSProperties = {
    boxShadow: topFade || flat ? edge(isDark) : `${edge(isDark)}, ${drop(isDark)}`,
    backgroundColor:
      backdropBlur && !reduceTransparency && fill.startsWith("#")
        ? `color-mix(in srgb, ${fill} ${clear ? 34 : 66}%, transparent)`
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
        style={{ borderRadius: radius, "--shadow": barDrop(isDark) } as object}
      />
      {glass}
    </>
  );
}
