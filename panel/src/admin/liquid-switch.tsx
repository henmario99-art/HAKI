import { useEffect } from "react";
import { Pressable, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { SWITCH, type LiquidSwitchProps } from "./liquid-switch-size";
import { useMotion } from "./motion";

const TRAVEL = SWITCH.width - SWITCH.knob - SWITCH.inset * 2;

/** The web has the liquid one (liquid-switch.web.tsx). */
export function LiquidSwitch({
  label,
  value,
  on,
  off,
  onChange,
}: LiquidSwitchProps) {
  const { animate } = useMotion();
  const at = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    const to = value ? 1 : 0;
    at.set(animate ? withSpring(to, { duration: 320, dampingRatio: 0.9 }) : to);
  }, [animate, at, value]);
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get() * TRAVEL }],
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={10}
      onPress={() => onChange(!value)}
    >
      <View
        style={{
          width: SWITCH.width,
          height: SWITCH.height,
          borderRadius: SWITCH.height / 2,
          padding: SWITCH.inset,
          backgroundColor: value ? on : off,
        }}
      >
        <Animated.View
          style={[
            {
              width: SWITCH.knob,
              height: SWITCH.height - SWITCH.inset * 2,
              borderRadius: SWITCH.height / 2,
              backgroundColor: "#FFFFFF",
            },
            knob,
          ]}
        />
      </View>
    </Pressable>
  );
}
