import { useEffect } from "react";
import { Platform, View, type ViewProps } from "react-native";
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { releaseSpring, useMotion } from "./motion-context";

export { GlassSurface } from "./glass-surface";
export { MotionProvider, liquidSpring, sheetSpring, useMotion } from "./motion-context";
export { MotionPressable } from "./motion-pressable";

const isWeb = Platform.OS === "web";

/** Cards gently yield to a touch; their children keep all scrolling/input control.
 * Web: a plain view. There the layout transition measures every card on each
 * render (forced layout) and the touch squeeze runs on the JS thread at the
 * start of every scroll, for a 0.8 % scale nobody sees on a phone. */
export function MotionCard(props: ViewProps) {
  return isWeb ? <View {...props} /> : <NativeMotionCard {...props} />;
}
function NativeMotionCard({ style, children, ...props }: ViewProps) {
  const { animate } = useMotion();
  const pressure = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: animate ? 1 - pressure.get() * 0.008 : 1 }],
  }));
  useEffect(() => {
    if (!animate) pressure.set(0);
  }, [animate, pressure]);
  return (
    <Animated.View
      {...props}
      style={[style, animatedStyle]}
      layout={
        animate
          ? LinearTransition.springify().damping(28).stiffness(330)
          : undefined
      }
      onTouchStart={() => {
        if (animate) pressure.set(withTiming(1, { duration: 110 }));
      }}
      onTouchEnd={() =>
        pressure.set(animate ? withSpring(0, releaseSpring) : 0)
      }
      onTouchCancel={() =>
        pressure.set(animate ? withSpring(0, releaseSpring) : 0)
      }
    >
      {children}
    </Animated.View>
  );
}
