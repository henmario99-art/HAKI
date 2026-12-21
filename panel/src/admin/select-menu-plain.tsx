import { Check } from "@/admin/icons";
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { GlassSurface, MotionPressable, useMotion } from "./motion";
import { usePalette } from "./store";

export interface SelectMenuProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Things to do instead of a value to choose: no tick, a round button. */
  actions?: boolean;
  /** Opens at the end of its row, where its arrow is (Mario, 17/12). */
  alignEnd?: boolean;
  children: ReactNode;
}
interface Anchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function SelectMenu({
  label,
  value,
  options,
  onChange,
  actions = false,
  children,
}: SelectMenuProps) {
  const c = usePalette();
  const { animate } = useMotion();
  const insets = useSafeAreaInsets();
  const viewport = useWindowDimensions();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const progress = useSharedValue(0);
  const close = () => setAnchor(null);
  useEffect(() => {
    if (anchor)
      progress.set(
        animate
          ? withTiming(1, { duration: 170, easing: Easing.out(Easing.cubic) })
          : 1,
      );
  }, [anchor, animate, progress]);
  const entrance = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: animate ? 0.95 + progress.get() * 0.05 : 1 }],
  }));
  const margin = 10;
  const expectedHeight = options.length * 44 + 12;
  const below =
    viewport.height -
    insets.bottom -
    (anchor ? anchor.y + anchor.height : 0) -
    margin;
  const above = (anchor?.y ?? 0) - insets.top - margin;
  const opensUp = below < Math.min(expectedHeight, 176) && above > below;
  const height = Math.max(
    64,
    Math.min(expectedHeight, opensUp ? above : below),
  );
  const width = Math.min(
    viewport.width - 2 * margin,
    Math.max(actions ? 220 : 190, (anchor?.width ?? 250) * 0.74),
  );
  const left = Math.min(
    Math.max(margin, anchor?.x ?? 0),
    viewport.width - width - margin,
  );
  const top = anchor
    ? Math.max(
        insets.top + margin,
        opensUp ? anchor.y - height - 5 : anchor.y + anchor.height + 5,
      )
    : 0;

  return (
    <>
      <View ref={trigger} collapsable={false}>
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: !!anchor }}
          onPress={() =>
            trigger.current?.measureInWindow((x, y, width, height) => {
              progress.set(animate ? 0 : 1);
              setAnchor({ x, y, width, height });
            })
          }
        >
          {children}
        </MotionPressable>
      </View>
      <Modal
        transparent
        visible={!!anchor}
        animationType="none"
        statusBarTranslucent
        onRequestClose={close}
      >
        {anchor && (
          <View style={{ flex: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Cerrar ${label}`}
              onPress={close}
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: "rgba(0,0,0,.13)" },
              ]}
            />
            <Animated.View
              testID="anchored-select-menu"
              accessibilityViewIsModal
              style={[
                {
                  position: "absolute",
                  top,
                  left,
                  width,
                  height,
                  borderRadius: 22,
                  transformOrigin: opensUp ? "bottom left" : "top left",
                  boxShadow: "0px 8px 28px rgba(0,0,0,.22)",
                },
                entrance,
              ]}
            >
              <GlassSurface
                radius={22}
                tint={c.dark ? "rgba(35,41,39,.95)" : "rgba(250,251,250,.96)"}
              />
              <ScrollView
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ padding: 6 }}
              >
                {options.map((option) => (
                  <MotionPressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityLabel={option}
                    accessibilityState={{ selected: option === value }}
                    onPress={() => {
                      onChange(option);
                      close();
                    }}
                    style={{
                      minHeight: 44,
                      paddingHorizontal: 10,
                      gap: 9,
                      flexDirection: "row",
                      alignItems: "center",
                      borderRadius: 12,
                      backgroundColor:
                        option === value ? c.subtle : "transparent",
                    }}
                  >
                    {!actions && (
                      <View style={{ width: 18 }}>
                        {option === value && <Check color={c.ink} size={16} />}
                      </View>
                    )}
                    <Text
                      style={{
                        fontFamily: "DM Sans",
                        color: c.ink,
                        fontSize: 15,
                      }}
                    >
                      {option}
                    </Text>
                  </MotionPressable>
                ))}
              </ScrollView>
            </Animated.View>
          </View>
        )}
      </Modal>
    </>
  );
}
