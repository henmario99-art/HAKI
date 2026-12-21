import { Pressable, StyleSheet, View } from "react-native";
import { GlassSurface } from "./glass-surface";
import { useMotion } from "./motion-context";
import type { MotionPressableProps } from "./motion-pressable";

/** Web: the pressable itself is plain. What happens under the finger is CSS
 * (native-feel.ts) or, on glass, liquid-press.web.ts: nothing renders. */
export function MotionPressable({
  style,
  children,
  motionKind = "control",
  glass = false,
  glassDark,
  glassTint,
  motionDisabled = false,
  row = false,
  barSide,
  melts = false,
  calm = false,
  disabled,
  ...props
}: MotionPressableProps) {
  const { animate } = useMotion();
  const enabled = animate && !disabled && !motionDisabled;
  const material = glass && !motionDisabled;
  // react-native-web: each one is rendered as a data attribute.
  const data: Record<string, string> = {};
  if (barSide) data.barSide = barSide;
  if (row) data.press = "row";
  else if (enabled && !material) data.press = motionKind;
  if (!material)
    return (
      <Pressable
        {...props}
        {...({ dataSet: data } as object)}
        disabled={disabled}
        style={style}
      >
        {children}
      </Pressable>
    );
  if (enabled) data.liquid = motionKind === "icon" ? "free" : "";
  if (glassDark) data.liquidDark = "";
  if (melts) data.liquidMelts = "";
  if (calm) data.liquidCalm = "";
  // The light of the touch replaces the dimming of a pressed style.
  const still = { pressed: false, hovered: false };
  const base = StyleSheet.flatten(
    typeof style === "function" ? style(still) : style,
  );
  const content = typeof children === "function" ? children(still) : children;
  return (
    <Pressable
      {...props}
      {...({ dataSet: data } as object)}
      disabled={disabled}
      style={[base, { backgroundColor: "transparent" }]}
    >
      <GlassSurface
        radius={Number(base?.borderRadius ?? 0)}
        dark={glassDark}
        tint={glassTint}
        // Mario (17/12): the app was slow. A blur behind a button is redrawn
        // on every frame of a scroll on the iPhone; the top bar is solid
        // now, so the buttons are plain glass over it, without it.
        backdropBlur={0}
        topFade={!!barSide}
      />
      <View
        pointerEvents="none"
        {...({ dataSet: { liquidInk: "" } } as object)}
        style={{
          position: "relative",
          flexDirection: base?.flexDirection ?? "row",
          alignItems: "center",
          justifyContent: "center",
          gap: base?.gap,
        }}
      >
        {content}
      </View>
    </Pressable>
  );
}
