import { GlassView } from "expo-glass-effect";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useMotion } from "./motion-context";
import { usePalette } from "./store";

export interface GlassSurfaceProps {
  radius?: number;
  tint?: string;
  dark?: boolean;
  interactive?: boolean;
  clear?: boolean;
  /** Web: points of blur of what is behind (0 = none). */
  backdropBlur?: number;
  /** Web, at the top of a screen: its shadow ends before the page does. */
  topFade?: boolean;
  /** Web: without a shadow, for what carries its own. */
  flat?: boolean;
  /** Web, a round floating button: a lens with a sharp rim, clearer at its
   * edge and more diffuse behind its symbol, so it reads over a photo, a price
   * or white alike. */
  lens?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function GlassSurface({
  radius = 28,
  tint,
  dark,
  interactive = false,
  clear = false,
  style,
}: GlassSurfaceProps) {
  const c = usePalette();
  const { glass, reduceTransparency } = useMotion();
  const isDark = dark ?? c.dark;
  const shape = [StyleSheet.absoluteFill, { borderRadius: radius }, style];
  if (glass)
    return (
      <GlassView
        pointerEvents="none"
        glassEffectStyle={clear ? "clear" : "regular"}
        isInteractive={interactive}
        colorScheme={isDark ? "dark" : "light"}
        tintColor={tint}
        style={shape}
      />
    );
  return (
    <View
      pointerEvents="none"
      style={[
        shape,
        {
          backgroundColor:
            tint ?? (isDark ? "rgba(35,40,39,.9)" : "rgba(247,249,247,.86)"),
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: isDark
            ? "rgba(255,255,255,.15)"
            : "rgba(255,255,255,.95)",
        },
        {
              backgroundColor:
                (!reduceTransparency && tint) ||
                (isDark ? "#242928" : "#F4F6F4"),
            },
      ]}
    />
  );
}
