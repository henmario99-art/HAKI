import { useEffect, useState, type ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  useNativeGesture,
  usePanGesture,
} from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { usePaneLeft } from "./desktop/desk";
import { useDesktopWeb } from "./desktop/use-desktop";
import { sheetSpring, useMotion } from "./motion";
import { SheetGlass } from "./sheet-glass";
import { usePalette } from "./store";
import { useTopVeil } from "./top-veil";

/** Glass below the edge of the screen, for when the panel is pulled up (pt). */
const EXTRA = 60;
/** Room it travels out of sight, besides its own height (pt). */
const AWAY = 60;
/** Web: it moves on its own layer, nothing is laid out or painted again. */
const layer = (
  Platform.OS === "web" ? { willChange: "transform" } : {}
) as object;

/** Web: what is below the edge of the screen does not make the page longer. */
export const withinScreen = (
  Platform.OS === "web" ? { overflow: "clip" } : {}
) as object;

/** Snap the panel between heights and dismiss it when a pull passes the lower
 * stop. It is laid out once, at its full height, and from then on it only
 * moves: what is out of sight is below the edge of the screen. */
export function MotionSheet({
  visible,
  onClose,
  header,
  children,
  veil = "rgba(0,0,0,.32)",
}: {
  visible: boolean;
  onClose: () => void;
  header: ReactNode;
  children: ReactNode;
  /** The colour over the page. */
  veil?: string;
}) {
  const c = usePalette();
  const { animate } = useMotion();
  // Desktop web: the panel opens inside the detail pane, not across the window.
  const desktop = useDesktopWeb();
  const paneLeft = usePaneLeft();
  const insets = useSafeAreaInsets();
  const { height: viewport, width: viewportWidth } = useWindowDimensions();
  const [present, setPresent] = useState(visible);
  const [saved, setSaved] = useState({ header, children });
  const [contentHeight, setContentHeight] = useState(220);
  const [headerHeight, setHeaderHeight] = useState(70);
  const [expanded, setExpanded] = useState(true);
  const padBottom = Math.max(insets.bottom + 10, 22);
  const availableHeight = Math.max(
    200,
    Math.min(viewport * 0.94, viewport - Math.max(insets.top, 24) - 12),
  );
  // Expand only as far as the content needs. Short cards stretch and return,
  // instead of leaving a full-screen empty area after an upward pull.
  const maximum = Math.min(
    availableHeight,
    Math.max(160, contentHeight + headerHeight + padBottom),
  );
  const compact = Math.min(maximum, Math.max(188, maximum * 0.76));
  const progress = useSharedValue(0);
  const panelHeight = useSharedValue(maximum);
  /** The height it rests at, or is on its way to. */
  const goal = useSharedValue(maximum);
  const startHeight = useSharedValue(maximum);
  const pullDown = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const canDrag = useSharedValue(false);

  // Retain the last visible content throughout the exit, even if its caller clears selection.
  if (visible && (saved.header !== header || saved.children !== children)) {
    setSaved({ header, children });
  }
  if (visible && !present) {
    setPresent(true);
    setExpanded(true);
  } else if (!visible && !animate && present) {
    setPresent(false);
  }
  useEffect(() => {
    if (visible) {
      pullDown.set(0);
      scrollY.set(0);
      // Pulled away the last time, it was left shorter.
      panelHeight.set(goal.get());
      progress.set(
        animate
          ? withSpring(1, { ...sheetSpring, overshootClamping: true })
          : 1,
      );
    } else {
      progress.set(
        animate
          ? withTiming(
              0,
              { duration: 180, easing: Easing.out(Easing.cubic) },
              (done) => {
                if (done) runOnJS(setPresent)(false);
              },
            )
          : 0,
      );
    }
  }, [visible, animate, progress, pullDown, scrollY, panelHeight, goal]);
  useEffect(() => {
    const next = expanded ? maximum : compact;
    // A finger has it, or it is on its way there already.
    if (canDrag.get() || goal.get() === next) return;
    goal.set(next);
    const still = !animate || !present;
    panelHeight.set(still ? next : withSpring(next, sheetSpring));
  }, [compact, maximum, expanded, animate, present, panelHeight, goal, canDrag]);

  const snap = (next: boolean) => setExpanded(next);
  const pan = usePanGesture({
    enabled: visible,
    activeOffsetY: [-8, 8],
    failOffsetX: [-32, 32],
    onActivate: ({ y, translationY }) => {
      const fromHeader = y - translationY <= headerHeight;
      const canPullBody = !expanded || (translationY > 0 && scrollY.get() <= 1);
      canDrag.set(fromHeader || canPullBody);
      if (!canDrag.get()) return;
      cancelAnimation(panelHeight);
      cancelAnimation(pullDown);
      // As it is right now, wherever it was going.
      startHeight.set(panelHeight.get() - pullDown.get());
      runOnJS(Keyboard.dismiss)();
    },
    onUpdate: (event) => {
      if (!canDrag.get()) return;
      const raw = startHeight.get() - event.translationY;
      const stretchUp = animate
        ? Math.min(18, Math.max(0, raw - maximum) * 0.18)
        : 0;
      panelHeight.set(Math.max(compact, Math.min(maximum, raw)) + stretchUp);
      // On its way out it stays under the finger too.
      pullDown.set(Math.max(0, compact - raw));
    },
    onDeactivate: (event) => {
      if (!canDrag.get()) return;
      canDrag.set(false);
      const projected =
        startHeight.get() -
        event.translationY -
        Math.max(0, Math.min(96, event.velocityY * 0.12));
      if (
        !event.canceled &&
        event.translationY > 36 &&
        (projected < compact - 48 || event.velocityY > 1050)
      ) {
        runOnJS(onClose)();
        return;
      }
      pullDown.set(animate ? withSpring(0, sheetSpring) : 0);
      if (event.canceled) {
        goal.set(expanded ? maximum : compact);
        panelHeight.set(
          animate ? withSpring(goal.get(), sheetSpring) : goal.get(),
        );
        return;
      }
      const goUp =
        maximum > compact + 1 &&
        (event.velocityY < -560 ||
          (event.velocityY < 560 &&
            panelHeight.get() > (maximum + compact) / 2));
      const next = goUp ? maximum : compact;
      goal.set(next);
      panelHeight.set(
        animate
          ? withSpring(next, { ...sheetSpring, velocity: -event.velocityY })
          : next,
      );
      runOnJS(snap)(goUp);
    },
  });
  const scrolling = useNativeGesture({ simultaneousWith: pan });
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => scrollY.set(event.contentOffset.y),
  });
  // Over the page it is as dark as the panel is out, its fall included.
  const shade = useDerivedValue(() => {
    const height = Math.max(1, panelHeight.get());
    const seen =
      height - (1 - progress.get()) * (height + AWAY) - pullDown.get();
    return Math.max(0, Math.min(1, seen / height));
  });
  useTopVeil(veil, shade);
  const backdrop = useAnimatedStyle(() => ({ opacity: shade.get() }));
  const body = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          maximum -
          panelHeight.get() +
          (1 - progress.get()) * (panelHeight.get() + AWAY) +
          pullDown.get(),
      },
    ],
  }));
  return (
    <Modal
      visible={visible || present}
      transparent
      presentationStyle="overFullScreen"
      allowSwipeDismissal={false}
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[{ flex: 1, justifyContent: "flex-end" }, withinScreen]}
        >
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: veil },
              backdrop,
            ]}
          >
            <Pressable
              accessibilityLabel="Cerrar panel"
              onPress={onClose}
              style={{ flex: 1 }}
            />
          </Animated.View>
          <GestureDetector gesture={pan} touchAction="pan-y">
            <Animated.View
              testID="motion-sheet"
              accessibilityViewIsModal
              onAccessibilityEscape={onClose}
              style={[
                desktop && {
                  marginLeft: paneLeft + Math.max(16, (viewportWidth - paneLeft - 560) / 2),
                  width: Math.min(560, viewportWidth - paneLeft - 32),
                },
                {
                  height: maximum + EXTRA,
                  marginBottom: -EXTRA,
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderBottomWidth: 0,
                  borderColor:
                    c.dark ? "rgba(255,255,255,.16)" : "rgba(30,40,34,.1)",
                  boxShadow: "0px -8px 30px rgba(0,0,0,.09)",
                },
                layer,
                body,
              ]}
            >
              <SheetGlass radius={28} />
              <View style={{ height: maximum }}>
              <View
                onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
                style={{ paddingHorizontal: 20, touchAction: "none" }}
              >
                <View
                  testID="sheet-drag-area"
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel="Tamaño del panel"
                  accessibilityHint="Desliza hacia arriba para ampliar. Desliza hacia abajo para contraer o cerrar."
                  accessibilityActions={[
                    { name: "increment", label: "Ampliar" },
                    { name: "decrement", label: "Contraer" },
                    { name: "escape", label: "Cerrar" },
                  ]}
                  onAccessibilityAction={(e) => {
                    if (e.nativeEvent.actionName === "escape") onClose();
                    else setExpanded(e.nativeEvent.actionName === "increment");
                  }}
                  style={{
                    height: 38,
                    paddingTop: 10,
                    alignItems: "center",
                  }}
                >
                  <View
                    style={{
                      width: 38,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: c.dark ? "#6E7670" : "#BCC3BE",
                    }}
                  />
                </View>
                {visible ? header : saved.header}
              </View>
              <GestureDetector gesture={scrolling} touchAction="pan-y">
                <Animated.ScrollView
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                  scrollEnabled={expanded}
                  onScroll={onScroll}
                  scrollEventThrottle={16}
                  onContentSizeChange={(_, h) =>
                    setContentHeight(h - padBottom)
                  }
                  contentContainerStyle={{
                    paddingHorizontal: 20,
                    paddingBottom: padBottom,
                    gap: 16,
                  }}
                  style={{ flex: 1 }}
                >
                  {visible ? children : saved.children}
                </Animated.ScrollView>
              </GestureDetector>
              </View>
            </Animated.View>
          </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
