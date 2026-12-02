import { createContext, use, useState, type ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { MotionPressable as Pressable, useMotion } from "./motion";
import type { LucideIcon } from "./icons";
import { T } from "./ui";

/** How far a strip moves to show its action, and how much of the action stays
 * tucked behind the strip's rounded corner (pt). */
const ACTION = 90;
const TUCK = 20;
/** After its action, a strip takes no touches while it goes back (ms). */
const QUIET = 420;

/** Runs a tap of the strip's content, unless it only ended a swipe or puts an
 * open strip back. */
const Tap = createContext<(then: () => void) => void>((then) => then());
export const useStripTap = () => use(Tap);

/** A row that, swiped to the left like the garments of Inventario, shows an
 * action behind it. One strip is open at a time (`open` holds its id). */
export function SwipeStrip({
  id,
  open,
  enabled = true,
  label,
  accessibilityLabel,
  icon: Icon,
  fill,
  ink,
  tucked = true,
  onAction,
  style,
  children,
}: {
  id: string;
  open: SharedValue<string>;
  enabled?: boolean;
  label: string;
  accessibilityLabel: string;
  icon: LucideIcon;
  fill: string;
  ink: string;
  /** The action's edge hides behind the strip's corner: not if it is clear. */
  tucked?: boolean;
  onAction: () => void;
  style?: ViewStyle | ViewStyle[];
  children: ReactNode;
}) {
  const { animate } = useMotion();
  const tuck = tucked ? TUCK : 0;
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  // The press that ends a swipe is not a tap.
  const swiped = useSharedValue(false);
  const quietUntil = useSharedValue(0);
  // The action that has just been done stays until the strip covers it.
  const [armed, setArmed] = useState(enabled);
  if (enabled && !armed) setArmed(true);
  const settle = (to: number, duration = 320) => {
    "worklet";
    x.set(animate ? withSpring(to, { duration, dampingRatio: 1 }) : to);
  };
  useAnimatedReaction(
    () => open.get() === id,
    (isOpen, wasOpen) => {
      if (isOpen === wasOpen) return;
      if (isOpen) settle(-ACTION);
      else if (wasOpen) settle(0);
    },
  );
  const pan = usePanGesture({
    enabled,
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    shouldCancelWhenOutside: false,
    // Web: the list keeps scrolling from a strip (the detector ignores it).
    // @ts-expect-error accepted at run time, missing from the public types.
    touchAction: "pan-y",
    onBegin: () => {
      swiped.set(false);
      // Touching another strip, also to scroll, closes the open one.
      if (open.get() !== id) open.set("");
    },
    onActivate: () => {
      swiped.set(true);
      start.set(x.get());
    },
    onUpdate: ({ translationX }) => {
      const to = Math.min(0, start.get() + translationX);
      // Past the action it follows with resistance.
      x.set(to < -ACTION ? -ACTION + (to + ACTION) * 0.25 : to);
    },
    onDeactivate: ({ velocityX }) => {
      const stay =
        velocityX < -300 || (velocityX < 300 && x.get() < -ACTION / 2);
      settle(stay ? -ACTION : 0);
      open.set(stay ? id : "");
    },
  });
  const strip = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }],
  }));
  const action = useAnimatedStyle(() => ({
    opacity: Math.min(1, -x.get() / 8),
    // Out of reach at rest: its edge would take taps beside the strip.
    transform: [{ translateX: x.get() > -1 ? 500 : ACTION + x.get() }],
  }));
  const tap = (then: () => void) => {
    if (swiped.get() || Date.now() < quietUntil.get()) return;
    if (open.get()) open.set("");
    else then();
  };
  return (
    <View style={[{ overflow: "hidden" }, style]}>
      {armed && (
        <Animated.View
          pointerEvents={enabled ? "auto" : "none"}
          aria-hidden={!enabled}
          style={[
            {
              position: "absolute",
              top: 0,
              bottom: 0,
              right: 0,
              // Wider than the screen edge: no gap while it is pulled further.
              width: ACTION + 14 + tuck + 60,
              marginRight: -60,
              backgroundColor: fill,
              borderTopLeftRadius: tucked ? 0 : 20,
              borderBottomLeftRadius: tucked ? 0 : 20,
            },
            action,
          ]}
        >
          <Pressable
            motionDisabled
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            onPress={() => {
              // Again before it is gone: it is done already.
              if (Date.now() < quietUntil.get()) return;
              quietUntil.set(Date.now() + QUIET);
              open.set("");
              settle(0, 240);
              onAction();
            }}
            style={{
              flex: 1,
              marginLeft: tuck,
              width: ACTION + 14,
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Icon size={22} strokeWidth={2} color={ink} />
            <T size={12} weight="600" color={ink}>
              {label}
            </T>
          </Pressable>
        </Animated.View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View style={strip}>
          <Tap value={tap}>{children}</Tap>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
