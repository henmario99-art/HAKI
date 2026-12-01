import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { entranceMs, useLaunchReady } from "./launch";
import { useMotion } from "./motion";

const EntranceClock = createContext<SharedValue<number> | null>(null);
/** Web: what entrance.web.tsx animates. */
export const ENTRANCE_CSS = "";

export function ScreenEntrance({
  focused,
  children,
}: {
  focused: boolean;
  children: ReactNode;
}) {
  const ready = useLaunchReady();
  const clock = useSharedValue(0);
  // The entrance plays once, the first time the screen is shown. Coming back
  // to it (from an order, another tab) shows it already loaded, like a native app.
  const played = useRef(false);
  useLayoutEffect(() => {
    if (played.current) {
      cancelAnimation(clock);
      clock.set(entranceMs);
      return;
    }
    cancelAnimation(clock);
    clock.set(0);
    if (!ready || !focused) return;
    const frame = requestAnimationFrame(() => {
      played.current = true;
      clock.set(
        withTiming(entranceMs, {
          duration: entranceMs,
          easing: Easing.linear,
          reduceMotion: ReduceMotion.Never,
        }),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [clock, focused, ready]);
  return (
    <EntranceClock.Provider value={clock}>{children}</EntranceClock.Provider>
  );
}

export function EntranceSection({
  delay,
  style,
  children,
}: {
  delay: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const clock = useContext(EntranceClock);
  const { animate } = useMotion();
  const entrance = useAnimatedStyle(() => {
    const t = Math.min(
      1,
      Math.max(0, ((clock?.get() ?? entranceMs) - delay) / 320),
    );
    // Ease-out quint: starts quickly and settles gently.
    const opacity = 1 - Math.pow(1 - t, 5);
    return {
      opacity,
      transform: [{ translateY: animate ? (1 - opacity) * 10 : 0 }],
    };
  });
  return (
    <Animated.View testID="entrance-section" style={[style, entrance]}>
      {children}
    </Animated.View>
  );
}
