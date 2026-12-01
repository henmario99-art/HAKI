import { router, usePathname, type Href } from "expo-router";
import {
  CreditCard,
  House,
  LayoutGrid,
  ReceiptText,
  UserRound,
  type LucideIcon,
} from "@/admin/icons";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import {
  GlassSurface,
  MotionPressable,
  liquidSpring,
  useMotion,
} from "./motion";
import { ProfileImage } from "./avatar";
import { useAdmin, usePalette } from "./store";
import { T } from "./ui";

const items: [string, Href, LucideIcon][] = [
  ["Inicio", "/", House],
  ["Inventario", "/inventario", LayoutGrid],
  ["Gastos", "/gastos", ReceiptText],
  ["Cobros", "/cobros", CreditCard],
  ["Perfil", "/perfil", UserRound],
];

/** Stable across tabs so the selection travels instead of restarting on each screen. */
export function Dock() {
  const c = usePalette();
  const { animate } = useMotion();
  const hasPhoto = !!useAdmin().state.profile.photo;
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const active = Math.max(
    0,
    items.findIndex(([, href]) => href === path),
  );
  const [width, setWidth] = useState(340);
  const selected = useSharedValue(active);
  const suppressPress = useSharedValue(false);
  const releaseSuppression = () => {
    setTimeout(() => suppressPress.set(false), 150);
  };
  const cell = (width - 8) / items.length;
  useEffect(() => {
    selected.set(animate ? withSpring(active, liquidSpring) : active);
  }, [active, animate, selected]);
  const go = (index: number) => {
    if (index !== active) router.navigate(items[index][1]);
  };
  const pan = usePanGesture({
    minDistance: 5,
    onActivate: () => {
      suppressPress.set(true);
    },
    onUpdate: (e) =>
      selected.set(Math.max(0, Math.min(4, (e.x - 4 - cell / 2) / cell))),
    onDeactivate: (e) => {
      if (e.canceled) {
        selected.set(active);
        return;
      }
      const next = Math.max(0, Math.min(4, Math.round(selected.get())));
      selected.set(animate ? withSpring(next, liquidSpring) : next);
      runOnJS(go)(next);
    },
    onFinalize: () => {
      if (suppressPress.get()) runOnJS(releaseSuppression)();
    },
  });
  // The selection glides between tabs on a simple spring, without changing
  // its shape; the bar itself never scales.
  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: selected.get() * cell }],
  }));
  const bottom = Math.max(insets.bottom, Platform.OS === "web" ? 18 : 8);
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", bottom, left: 12, right: 12 }}
    >
      <GestureDetector gesture={pan}>
        <View
          testID="liquid-dock"
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{
            height: 66,
            borderRadius: 33,
            padding: 4,
            boxShadow: "0px 5px 22px rgba(0,0,0,.12)",
          }}
        >
          <GlassSurface radius={33} />
          <Animated.View
            pointerEvents="none"
            testID="liquid-dock-lens"
            style={[
              {
                position: "absolute",
                left: 4,
                top: 4,
                width: cell,
                height: 58,
                borderRadius: 29,
              },
              lensStyle,
            ]}
          >
            <GlassSurface
              radius={29}
              tint={c.dark ? "rgba(255,255,255,.13)" : "rgba(20,30,25,.08)"}
            />
          </Animated.View>
          <View style={{ flexDirection: "row", flex: 1 }}>
            {items.map(([label, , Icon], i) => (
              <MotionPressable
                key={label}
                motionKind="icon"
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active === i }}
                onPress={() => {
                  if (!suppressPress.get()) go(i);
                }}
                style={{
                  flex: 1,
                  borderRadius: 29,
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 3,
                }}
              >
                {label === "Perfil" && hasPhoto ? (
                  <ProfileImage size={26} ring={active === i ? c.ink : undefined} />
                ) : (
                  <Icon
                    size={24}
                    color={c.ink}
                    strokeWidth={active === i ? 2.3 : 1.7}
                  />
                )}
                <T
                  size={10}
                  weight={active === i ? "700" : "500"}
                  color={c.ink}
                >
                  {label}
                </T>
              </MotionPressable>
            ))}
          </View>
        </View>
      </GestureDetector>
    </View>
  );
}
