// The top of the screens: menu and photo in one line, the title below and, in
// those with a calendar (Ventas, Gastos, Cobros), the month and the week, whose
// chosen day is a glass capsule.
import { router } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ellipsis, Plus, UserRound } from "@/admin/icons";
import { ProfileImage } from "./avatar";
import { useHeaderFocused, weekRowHeight } from "./header";
import { barTitle, headerFade, headerWeek, titleFade } from "./list-row";
import { localDate, shiftDate, weekDates } from "./model";
import {
  GlassSurface,
  MotionPressable as Pressable,
  liquidSpring,
  useMotion,
} from "./motion";
import { SelectMenu } from "./select-menu";
import { EntranceSection } from "./startup";
import { useAdmin, usePalette } from "./store";
import { BAR_BUTTON, TITLE } from "./bar-button";
import { CalendarPicker, IconButton, T } from "./ui";

const isWeb = Platform.OS === "web";
/** The chosen day's capsule (letter and number) and where they sit (pt). */
const DAY = { width: 42, height: 58, top: 5, letterTop: 12, numberTop: 34 };
/** How much the dragged capsule enlarges the days under it. */
const DAY_LENS = 0.2;
/** Flat glass: a faint veil with a fine edge. */
const capsuleLook = (dark: boolean) =>
  dark
    ? { fill: "rgba(255,255,255,.12)", line: "#454A47" }
    : { fill: "rgba(23,24,23,.07)", line: "#C9CDC8" };
/** The strips of a list without a status colour of their own. */
export const stripFill = (dark: boolean) => (dark ? "#141614" : "#F6F7F5");

function Day({
  day,
  index,
  selected,
  onPress,
}: {
  day: string;
  index: number;
  selected: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      motionDisabled
      accessibilityRole="button"
      accessibilityLabel={`Día ${day}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flex: 1, height: weekRowHeight, alignItems: "center" }}
    >
      <T
        size={11}
        weight="500"
        color={selected ? c.ink : c.muted}
        style={{ position: "absolute", top: DAY.letterTop }}
      >
        {["L", "M", "M", "J", "V", "S", "D"][index]}
      </T>
      <T
        size={17}
        weight="600"
        style={{ position: "absolute", top: DAY.numberTop }}
      >
        {Number(day.slice(-2))}
      </T>
    </Pressable>
  );
}

/** Tap a day, or drag the capsule to it; a swipe elsewhere changes the week. */
function Week({
  date,
  selected,
  onSelect,
  onChangeWeek,
}: {
  date: string;
  selected: string;
  onSelect: (d: string) => void;
  onChangeWeek: (d: string) => void;
}) {
  const { animate } = useMotion();
  const c = usePalette();
  const look = capsuleLook(c.dark);
  const [rowWidth, setRowWidth] = useState(0);
  const days = weekDates(date);
  const dayIndex = days.indexOf(selected);
  const restingIndex = dayIndex >= 0 ? dayIndex : days.indexOf(date);
  const cell = rowWidth / days.length;
  const focused = useHeaderFocused();
  const position = useSharedValue(restingIndex);
  const shown = useSharedValue(dayIndex < 0 ? 0 : 1);
  const held = useSharedValue(0);
  const dragging = useSharedValue(false);
  const onCircle = useSharedValue(false);
  const gestureStart = useSharedValue(restingIndex);
  const suppressPress = useSharedValue(false);
  const pressSequence = useSharedValue(0);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The press that follows a drag is not a tap on a day.
  const releasePress = useCallback(
    (sequence: number) => {
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
      releaseTimer.current = setTimeout(() => {
        if (pressSequence.get() === sequence) suppressPress.set(false);
      }, 180);
    },
    [pressSequence, suppressPress],
  );
  useEffect(
    () => () => {
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
    },
    [],
  );
  // Gesture callbacks can outlive a render: their dates come from the latest.
  const weekRef = useRef({ date, days, onSelect, onChangeWeek });
  useLayoutEffect(() => {
    weekRef.current = { date, days, onSelect, onChangeWeek };
  });
  const changeWeek = useCallback((step: number) => {
    const week = weekRef.current;
    week.onChangeWeek(shiftDate(week.date, step));
  }, []);
  const selectDay = useCallback((index: number) => {
    const week = weekRef.current;
    week.onSelect(week.days[index]);
  }, []);
  const weekStart = days[0];
  useLayoutEffect(() => {
    if (dragging.get()) return;
    // Nothing shown yet: the circle appears in place instead of crossing the row.
    position.set(
      animate && shown.get() > 0.05
        ? withSpring(restingIndex, liquidSpring)
        : restingIndex,
    );
    shown.set(withTiming(dayIndex < 0 ? 0 : 1, { duration: 140 }));
  }, [animate, dayIndex, dragging, position, restingIndex, shown, weekStart]);
  useLayoutEffect(() => {
    if (focused) return;
    dragging.set(false);
    held.set(0);
  }, [dragging, focused, held]);

  const swipe = usePanGesture({
    enabled: cell > 0 && focused,
    // Web: up and down scrolls the list (the detector ignores it).
    // @ts-expect-error accepted at run time, missing from the public types.
    touchAction: "pan-y",
    activeOffsetX: [-8, 8],
    failOffsetY: [-11, 11],
    shouldCancelWhenOutside: false,
    onBegin: ({ x, y }) => {
      suppressPress.set(false);
      const dx = x - (position.get() + 0.5) * cell;
      // A finger is wider than the capsule.
      onCircle.set(
        shown.get() > 0.1 &&
          Math.abs(dx) <= Math.min(cell / 2, 26) &&
          y >= 0 &&
          y <= weekRowHeight,
      );
      gestureStart.set(position.get());
      if (onCircle.get() && animate) held.set(withSpring(1, liquidSpring));
    },
    onActivate: () => {
      pressSequence.set(pressSequence.get() + 1);
      suppressPress.set(true);
      if (!onCircle.get()) return;
      dragging.set(true);
      cancelAnimation(position);
    },
    onUpdate: ({ translationX }) => {
      if (!onCircle.get()) return;
      position.set(
        Math.max(0, Math.min(6, gestureStart.get() + translationX / cell)),
      );
    },
    onDeactivate: ({ canceled, translationX }) => {
      if (!onCircle.get()) {
        if (!canceled && Math.abs(translationX) >= Math.max(28, cell * 0.65))
          runOnJS(changeWeek)(translationX < 0 ? 7 : -7);
        return;
      }
      const next = Math.round(canceled ? gestureStart.get() : position.get());
      position.set(animate ? withSpring(next, liquidSpring) : next);
      if (!canceled) runOnJS(selectDay)(next);
    },
    onFinalize: () => {
      if (suppressPress.get()) runOnJS(releasePress)(pressSequence.get());
      dragging.set(false);
      held.set(animate ? withSpring(0, liquidSpring) : 0);
    },
  });
  const circle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [
      { translateX: (position.get() + 0.5) * cell - DAY.width / 2 },
      { scale: 1 + held.get() * 0.06 },
    ],
  }));
  // While dragged, the capsule is a lens: the days under it are enlarged
  // inside it, and stay sharp and still outside.
  const lensBox = useAnimatedStyle(() => ({
    opacity: Math.min(1, held.get() * 1.6) * shown.get(),
    transform: [
      { translateX: (position.get() + 0.5) * cell - DAY.width / 2 },
      { scale: 1 + held.get() * 0.06 },
    ],
  }));
  const lensRow = useAnimatedStyle(() => {
    const k = 1 + DAY_LENS * held.get();
    // Enlarged about the capsule's middle, whatever the row's own origin.
    const middle = (position.get() + 0.5) * cell;
    const ox = rowWidth / 2;
    const oy = -DAY.top + weekRowHeight / 2;
    return {
      transform: [
        { translateX: DAY.width / 2 - ox + k * (ox - middle) },
        { translateY: (k - 1) * (oy - DAY.height / 2) },
        { scale: k },
      ],
    };
  });
  return (
    <>
      <GestureDetector gesture={swipe}>
        <View
          testID="week-days"
          collapsable={false}
          onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
          // Each day's column reaches the side margins, as in the design.
          style={{ flexDirection: "row" }}
        >
          {cell > 0 && (
              <Animated.View
                pointerEvents="none"
                testID="week-circle"
                style={[
                  {
                    position: "absolute",
                    left: 0,
                    top: DAY.top,
                    width: DAY.width,
                    height: DAY.height,
                    borderRadius: DAY.width / 2,
                    borderWidth: 1,
                    borderColor: look.line,
                    backgroundColor: look.fill,
                  },
                  circle,
                ]}
              />
          )}
          {cell > 0 && animate && (
            <Animated.View
              pointerEvents="none"
              aria-hidden
              importantForAccessibility="no-hide-descendants"
              style={[
                {
                  position: "absolute",
                  left: 0,
                  top: DAY.top,
                  width: DAY.width,
                  height: DAY.height,
                  borderRadius: DAY.width / 2,
                  overflow: "hidden",
                  zIndex: 1,
                },
                lensBox,
              ]}
            >
              <Animated.View
                style={[
                  {
                    position: "absolute",
                    left: 0,
                    top: -DAY.top,
                    width: rowWidth,
                    height: weekRowHeight,
                    flexDirection: "row",
                    backgroundColor: c.bg,
                  },
                  lensRow,
                ]}
              >
                {days.map((d, i) => (
                  <View
                    key={i}
                    style={{ flex: 1, height: weekRowHeight, alignItems: "center" }}
                  >
                    <T
                      size={11}
                      weight="500"
                      style={{ position: "absolute", top: DAY.letterTop }}
                    >
                      {["L", "M", "M", "J", "V", "S", "D"][i]}
                    </T>
                    <T
                      size={17}
                      weight="600"
                      style={{ position: "absolute", top: DAY.numberTop }}
                    >
                      {Number(d.slice(-2))}
                    </T>
                  </View>
                ))}
              </Animated.View>
              {/* The capsule's own glass, over what it enlarges. */}
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  borderRadius: DAY.width / 2,
                  borderWidth: 1,
                  borderColor: look.line,
                  backgroundColor: look.fill,
                }}
              />
            </Animated.View>
          )}
          {days.map((d, i) => (
            <Day
              key={i}
              day={d}
              index={i}
              selected={d === selected}
              onPress={() => {
                // Tapping the day already selected clears it: the whole week shows.
                if (!suppressPress.get()) onSelect(d === selected ? "" : d);
              }}
            />
          ))}
        </View>
      </GestureDetector>
    </>
  );
}

interface TopBarProps {
  name: string;
  /** What each option of the menu does. */
  menu: Record<string, () => void>;
  /** The option in force, if the menu chooses a filter. */
  current?: string;
}

/** The top of a screen: its menu and the owner's photo. */
function BarButtons({
  name,
  menu,
  current = "",
  children,
}: TopBarProps & {
  /** Between the two. */
  children?: ReactNode;
}) {
  const c = usePalette();
  const { state } = useAdmin();
  const round = c.dark ? "#1C1F1D" : "#F4F5F3";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: BAR_BUTTON }}>
      <View style={{ width: BAR_BUTTON }}>
        <SelectMenu
          actions
          label={`Opciones de ${name}`}
          value={current}
          options={Object.keys(menu)}
          onChange={(option) => menu[option]?.()}
        >
          {isWeb ? (
            <Ellipsis size={25} strokeWidth={3} color={c.ink} />
          ) : (
            <View
              style={{
                width: BAR_BUTTON,
                height: BAR_BUTTON,
                borderRadius: BAR_BUTTON / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: round,
              }}
            >
              <Ellipsis size={22} strokeWidth={3} color={c.ink} />
            </View>
          )}
        </SelectMenu>
      </View>
      {children}
      <IconButton
        icon={UserRound}
        label="Abrir perfil"
        barSide="right"
        color={c.ink}
        background={round}
        size={BAR_BUTTON}
        onPress={() => router.push("/perfil")}
      >
        {state.profile.photo ? <ProfileImage size={BAR_BUTTON} /> : undefined}
      </IconButton>
    </View>
  );
}

/** The title of a screen, under its buttons. */
function TitleLine({ children }: { children: ReactNode }) {
  return (
    <View
      {...titleFade}
      style={{
        height: TITLE.height,
        alignItems: "flex-start",
        justifyContent: "center",
        paddingLeft: TITLE.left,
      }}
    >
      {children}
    </View>
  );
}

/** Both, going away together. */
export function TopBar({
  children,
  ...bar
}: TopBarProps & { children: ReactNode }) {
  return (
    <View>
      <View {...headerFade}>
        <BarButtons {...bar} />
      </View>
      <TitleLine>{children}</TitleLine>
    </View>
  );
}

/** The top of a screen with a calendar: its bar, and the month and the week
 * that go away under it. The month opens the whole calendar; once it is gone,
 * it is in the middle of the bar, smaller. */
export function useCalendarHeading({
  title,
  menu,
  ...week
}: {
  title: string;
  menu: Record<string, () => void>;
} & Parameters<typeof Week>[0]) {
  const { date, selected, onSelect, onChangeWeek } = week;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const month = new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", {
    month: "long",
  });
  const year = date.slice(0, 4);
  // The year only when it is not the current one.
  const otherYear = year === localDate().slice(0, 4) ? "" : ` ${year}`;
  const name = `${month.charAt(0).toUpperCase()}${month.slice(1)}`;
  const monthText = (size: number) => (
    <T size={size} weight="500">
      <T size={size} weight="700">
        {name}
      </T>
      {otherYear}
    </T>
  );
  return {
    bar: (
      <EntranceSection delay={35}>
        <BarButtons name={title} menu={menu}>
          {isWeb && (
            <View {...barTitle} aria-hidden style={styles.barTitle}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Elegir fecha"
                tabIndex={-1}
                onPress={() => setCalendarOpen(true)}
                hitSlop={{ top: 4, bottom: 4, left: 16, right: 16 }}
                style={{ minHeight: 40, justifyContent: "center" }}
              >
                {monthText(17)}
              </Pressable>
            </View>
          )}
        </BarButtons>
      </EntranceSection>
    ),
    heading: (
      <>
        <EntranceSection delay={35}>
          <TitleLine>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${title}. Elegir fecha, ${month} ${year}`}
              accessibilityHint="Desliza la semana para cambiarla o arrastra la cápsula para elegir un día."
              accessibilityActions={[
                { name: "increment", label: "Semana siguiente" },
                { name: "decrement", label: "Semana anterior" },
              ]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "increment")
                  onChangeWeek(shiftDate(date, 7));
                if (nativeEvent.actionName === "decrement")
                  onChangeWeek(shiftDate(date, -7));
              }}
              onPress={() => setCalendarOpen(true)}
              hitSlop={{ top: 2, bottom: 2, left: 8, right: 16 }}
              style={{ minHeight: 40, justifyContent: "center" }}
            >
              {monthText(TITLE.size)}
            </Pressable>
          </TitleLine>
        </EntranceSection>
        <EntranceSection delay={100}>
          <View {...headerWeek}>
            <Week {...week} />
          </View>
        </EntranceSection>
        <CalendarPicker
          visible={calendarOpen}
          title="Elegir fecha"
          value={selected || date}
          onClose={() => setCalendarOpen(false)}
          onChange={(day) => {
            onChangeWeek(day);
            onSelect(day);
          }}
        />
      </>
    ),
  };
}

const styles = StyleSheet.create({
  // Shown by the list as it moves (scroll-screen.web.tsx).
  barTitle: {
    position: "absolute",
    left: BAR_BUTTON + 8,
    right: BAR_BUTTON + 8,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0,
    visibility: "hidden",
  } as ViewStyle,
});

/** Once what is on the screen has been drawn: the button starts to go back
 * before what it opens keeps the page busy. */
const afterPaint = (then: () => void) => () => {
  if (isWeb) requestAnimationFrame(() => setTimeout(then));
  else then();
};

/** The floating "+": the same clear glass as the other buttons. */
export function AddButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={afterPaint(onPress)}
      {...(isWeb
        ? {
            motionKind: "icon",
            glass: true,
            glassDark: c.dark,
            glassTint: c.dark ? "rgba(28,31,29,.42)" : "rgba(244,245,243,.42)",
            melts: true,
          }
        : null)}
      style={{
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* Degraded blur where the glass is unavailable. */}
      {!isWeb && (
        <GlassSurface radius={29} dark={c.dark} clear interactive />
      )}
      {/* Above the absolutely positioned glass layer. */}
      <View style={{ zIndex: 1 }}>
        <Plus size={26} strokeWidth={2.2} color={c.ink} />
      </View>
    </Pressable>
  );
}
