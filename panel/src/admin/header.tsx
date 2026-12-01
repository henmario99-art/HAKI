import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { usePalette } from "./store";
import { useHeaderHeight, useLaunchReady } from "./startup";

export const weekRowHeight = 68;
const headerCornerRadius = 28;
/** Whether its screen is the one in front. */
export const HeaderFocus = createContext(true);
export const useHeaderFocused = () => useContext(HeaderFocus);

/** Shared inverse header. Scrolling translates its surface without resizing content. */
export function BlackHeader({
  style,
  children,
  focused = true,
  plain = false,
  calendar = false,
  scrollable = false,
  animatedHeight,
  collapse,
  onSize,
}: {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  focused?: boolean;
  /** The page's own colour, with a hairline once the list slides under it. */
  plain?: boolean;
  calendar?: boolean;
  scrollable?: boolean;
  animatedHeight: SharedValue<number>;
  collapse: SharedValue<number>;
  onSize?: (height: number) => void;
}) {
  const c = usePalette();
  const background = plain ? c.bg : c.headerBg;
  const ready = useLaunchReady();
  const previousHeight = useHeaderHeight();
  // Entrance owns the expanded height; scrolling only subtracts from it.
  // Never write scroll-derived geometry back into its own layout spacer.
  const height = useDerivedValue(() => animatedHeight.get() - collapse.get());
  const [{ width, height: targetHeight }, setSize] = useState({
    width: 0,
    height: 0,
  });
  const synchronized = useSharedValue(false);
  const flat = StyleSheet.flatten(style);
  const topPadding = Number(flat?.paddingTop ?? 0);

  useLayoutEffect(() => {
    if (!focused || !ready) {
      synchronized.set(false);
      return;
    }
    // The first layout measurement arrives after mount. Seed the visible edge
    // immediately so it never paints at the placeholder height in that gap.
    animatedHeight.set(previousHeight.get() + collapse.get());
    synchronized.set(true);
    if (!targetHeight) return;
    // Each screen keeps its own geometry while covered. The shared height only
    // supplies the starting edge when a different screen becomes visible.
    // Straight to this screen's own height: a header that grows or shrinks
    // while the screen slides in shows up as a black cut at the top.
    animatedHeight.set(targetHeight);
  }, [
    collapse,
    focused,
    animatedHeight,
    previousHeight,
    ready,
    targetHeight,
    synchronized,
  ]);

  useAnimatedReaction(
    () => height.get(),
    (next) => {
      if (focused && ready && targetHeight && synchronized.get())
        previousHeight.set(next);
    },
  );

  const frame = useAnimatedStyle(() => ({
    height: Math.max(
      1,
      focused && ready && !synchronized.get()
        ? previousHeight.get()
        : height.get(),
    ),
  }));
  const viewport = useAnimatedStyle(() => ({
    height: Math.max(0, height.get() - topPadding),
  }));
  // Move the black surface with the content. Its expanded geometry stays
  // intact during scroll; only entrance/navigation can change its height.
  const surfaceHeight = useDerivedValue(() =>
    Math.max(1, focused && ready && !synchronized.get()
      ? previousHeight.get() + collapse.get()
      : animatedHeight.get()),
  );
  const surface = useAnimatedStyle(() => ({
    height: surfaceHeight.get(),
    transform: [{ translateY: -collapse.get() }],
  }));
  const content = useAnimatedStyle(() => ({
    transform: [{ translateY: -collapse.get() }],
  }));
  const edge = useAnimatedStyle(() => ({
    opacity: Math.min(1, collapse.get() / 24),
  }));
  return (
    <HeaderFocus.Provider value={focused}>
      <Animated.View
        testID={calendar ? "week-elastic-header" : "black-header"}
        style={[
          {
            zIndex: 1,
            overflow: "visible",
            borderBottomLeftRadius: plain ? 0 : headerCornerRadius,
            borderBottomRightRadius: plain ? 0 : headerCornerRadius,
          },
          frame,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          testID="black-header-surface"
          style={[
            {
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              borderBottomLeftRadius: plain ? 0 : headerCornerRadius,
              borderBottomRightRadius: plain ? 0 : headerCornerRadius,
              backgroundColor: background,
            },
            surface,
          ]}
        />
        {plain && scrollable && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: StyleSheet.hairlineWidth,
                backgroundColor: c.line,
              },
              edge,
            ]}
          />
        )}
        {scrollable && (
          <Animated.View
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0, right: 0, height: topPadding, backgroundColor: background }}
          />
        )}
        <Animated.View
          pointerEvents="box-none"
          style={
            scrollable
              ? [
                  {
                    position: "absolute",
                    top: topPadding,
                    left: 0,
                    right: 0,
                    overflow: "hidden",
                  },
                  viewport,
                ]
              : { position: "absolute", top: 0, left: 0, right: 0 }
          }
        >
          <Animated.View
            onLayout={({ nativeEvent: { layout } }) => {
              // Covered screens may report a zero layout. Keep their last
              // real geometry instead of collapsing the list spacer on blur.
              if (layout.width <= 0 || layout.height <= 0) return;
              const measuredHeight =
                layout.height + (scrollable ? topPadding : 0);
              if (layout.width !== width || measuredHeight !== targetHeight) {
                setSize({ width: layout.width, height: measuredHeight });
                onSize?.(measuredHeight);
              }
            }}
            style={[
              style,
              {
                zIndex: 1,
                backgroundColor: "transparent",
              },
              scrollable && { paddingTop: 0 },
              content,
            ]}
          >
            {children}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </HeaderFocus.Provider>
  );
}
