import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View, type PressableProps } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { GlassSurface } from "./glass-surface";
import { releaseSpring, useMotion } from "./motion-context";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export type MotionPressableProps = PressableProps & {
  motionKind?: "control" | "icon" | "card";
  glass?: boolean;
  glassDark?: boolean;
  glassTint?: string;
  motionDisabled?: boolean;
  /** Web: a row of a list, lit while touched and while its screen is open. */
  row?: boolean;
  /** Web: which end of the bar it keeps while a screen slides in. */
  barSide?: "left" | "right";
  /** Web: near the bottom bar, it melts into it while held. */
  melts?: boolean;
  /** Web: it only swells a little under the finger, without leaning. */
  calm?: boolean;
  /** Its glass is a colour of its own, which the touch lights up. */
  vivid?: boolean;
};

/** Keeps Pressable semantics and invokes the action once, without delaying taps. */
export function MotionPressable({
  style,
  children,
  onPressIn,
  onPressOut,
  motionKind = "control",
  glass = false,
  glassDark,
  glassTint,
  motionDisabled = false,
  row: _row,
  barSide: _barSide,
  melts: _melts,
  calm: _calm,
  vivid = false,
  disabled,
  ...props
}: MotionPressableProps) {
  const { animate } = useMotion();
  const [pressed, setPressed] = useState(false);
  const pressure = useSharedValue(0);
  const enabled = animate && !disabled && !motionDisabled;
  const base =
    typeof style === "function" ? style({ pressed, hovered: false }) : style;
  const flattened = StyleSheet.flatten(base);
  const radius = Number(flattened?.borderRadius ?? 0);
  const content =
    typeof children === "function"
      ? children({ pressed, hovered: false })
      : children;
  const material = glass && !motionDisabled;
  // Re-rendering the whole row on every touch (including the touch that
  // starts a scroll) is only needed when style or children read `pressed`.
  const readsPressed = typeof style === "function" || typeof children === "function";
  useEffect(() => {
    if (!enabled) pressure.set(0);
  }, [enabled, pressure]);
  const deformation = useAnimatedStyle(() => {
    const p = enabled ? pressure.get() : 0;
    return {
      borderRadius: radius + p * (motionKind === "icon" ? 3 : 4),
      transform: [
        {
          scaleX:
            1 +
            p *
              (motionKind === "icon"
                ? 0.065
                : motionKind === "card"
                  ? -0.014
                  : 0.012),
        },
        {
          scaleY:
            1 -
            p *
              (motionKind === "icon"
                ? 0.075
                : motionKind === "card"
                  ? 0.02
                  : 0.045),
        },
      ],
    };
  });
  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={(e) => {
        if (readsPressed) setPressed(true);
        if (enabled) pressure.set(withTiming(1, { duration: 90 }));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (readsPressed) setPressed(false);
        pressure.set(enabled ? withSpring(0, releaseSpring) : 0);
        onPressOut?.(e);
      }}
      style={[
        base,
        material && { backgroundColor: "transparent" },
        enabled && { opacity: 1 },
        deformation,
      ]}
    >
      {material && (
        <GlassSurface
          radius={radius}
          dark={glassDark}
          tint={glassTint}
          vivid={vivid}
        />
      )}
      {material ? (
        <View
          pointerEvents="none"
          style={{
            position: "relative",
            flexDirection: flattened?.flexDirection ?? "row",
            alignItems: "center",
            justifyContent: "center",
            gap: flattened?.gap,
          }}
        >
          {content}
        </View>
      ) : (
        content
      )}
    </AnimatedPressable>
  );
}
