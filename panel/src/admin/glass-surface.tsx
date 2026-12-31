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
  /** The tint is its own colour: it stays with "reduce transparency" too, since
   * what is on it was chosen for that colour. */
  vivid?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function GlassSurface({
  radius = 28,
  tint,
  dark,
  interactive = false,
  clear = false,
  vivid = false,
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
                ((vivid || !reduceTransparency) && tint) ||
                (isDark ? "#222222" : "#F2F2F7"),
            },
      ]}
    />
  );
}
