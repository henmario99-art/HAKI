// The top of the screens: menu and photo in one line, the title below and, in
// those with a calendar (Ventas, Gastos, Cobros), the month and the week, whose
// chosen day is its number in ink with a small dot under it.
import { router } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Keyboard,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { CalendarDays, Ellipsis, Plus, Search, UserRound } from "@/admin/icons";
import { ProfileImage } from "./avatar";
import { useButtonGlass } from "./button-glass";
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
import {
  BAR_BUTTON,
  BAR_GAP,
  LARGE_TITLE,
  SEARCH_BAR,
  TITLE,
} from "./bar-button";
import { useDesktopWeb } from "./desktop/use-desktop";
import { CalendarPicker, IconButton, SearchField, T } from "./ui";

const isWeb = Platform.OS === "web";
/** Where a day's letter and number sit, and the chosen day's dot (pt). On the
 * web the week takes the search bar's room, under the large title. */
const DAY = isWeb
  ? { letterTop: 0, numberTop: 19, dotTop: 44, dot: 4 }
  : { letterTop: 12, numberTop: 34, dotTop: 59, dot: 4 };
const DAY_ROW = isWeb ? 50 : weekRowHeight;
/** The search bar and the week trade places: one slow, soft ease. */
const SWAP = { duration: 520, easing: Easing.bezier(0.4, 0, 0.2, 1) };
const SEARCH_HEIGHT = 42;
/** Phone web: how long the search bar and the week stay where they are while
 * the list carries the lower edge of their room up (pt, more than enough). */
const RAIL = SEARCH_BAR.pin + 40;
const within = (v: number) => {
  "worklet";
  return Math.min(1, Math.max(0, v));
};
/** Accents and capitals aside, as people type a name. */
const plainText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** Whether any of the texts holds what was typed. */
export const matchesSearch = (query: string, ...texts: string[]) => {
  const q = plainText(query.trim());
  return !q || texts.some((t) => plainText(t).includes(q));
};
/** The strips of a list without a status colour of their own. */
export const stripFill = (dark: boolean) => (dark ? "#171717" : "#FFFFFF");

function Day({
  day,
  index,
  selected,
  dimmed,
  reveal,
  onPress,
}: {
  day: string;
  index: number;
  selected: boolean;
  /** Another day is chosen: this one steps back to grey. */
  dimmed: boolean;
  /** 0 → 1 as the week takes the search bar's place: the days come in one
   * after another, from the right, where the bar went. */
  reveal: SharedValue<number>;
  onPress: () => void;
}) {
  const c = usePalette();
  const comes = useAnimatedStyle(() => {
    const p = within((reveal.get() - 0.3) * 2 - (6 - index) * 0.06);
    return { opacity: p, transform: [{ translateX: (1 - p) * 10 }] };
  });
  return (
    <Pressable
      motionDisabled
      accessibilityRole="button"
      accessibilityLabel={`Día ${day}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ flex: 1, height: DAY_ROW, alignItems: "center" }}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { alignItems: "center" }, comes]}
      >
        <T
          size={11}
          weight="500"
          color={c.muted}
          style={{ position: "absolute", top: DAY.letterTop }}
        >
          {["L", "M", "M", "J", "V", "S", "D"][index]}
        </T>
        <T
          size={17}
          weight={selected ? "700" : "500"}
          color={dimmed ? c.muted : c.ink}
          style={{ position: "absolute", top: DAY.numberTop }}
        >
          {Number(day.slice(-2))}
        </T>
      </Animated.View>
    </Pressable>
  );
}

/** Tap a day, or drag the capsule to it; a swipe elsewhere changes the week. */
function Week({
  date,
  selected,
  onSelect,
  onChangeWeek,
  reveal,
}: {
  date: string;
  selected: string;
  onSelect: (d: string) => void;
  onChangeWeek: (d: string) => void;
  reveal: SharedValue<number>;
}) {
  const { animate } = useMotion();
  const c = usePalette();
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
          y <= DAY_ROW,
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
    opacity: shown.get() * within((reveal.get() - 0.6) * 2.5),
    transform: [
      { translateX: (position.get() + 0.5) * cell - DAY.dot / 2 },
      { scale: 1 + held.get() * 0.5 },
    ],
  }));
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
                  top: DAY.dotTop,
                  width: DAY.dot,
                  height: DAY.dot,
                  borderRadius: DAY.dot / 2,
                  backgroundColor: c.ink,
                },
                circle,
              ]}
            />
          )}
          {days.map((d, i) => (
            <Day
              key={i}
              day={d}
              index={i}
              selected={d === selected}
              dimmed={dayIndex >= 0 && d !== selected}
              reveal={reveal}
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
  /** Beside the photo, on its left (Inventario: its magnifier). */
  extra?: ReactNode;
}

/** The top of a screen: its menu and the owner's photo. */
function BarButtons({
  name,
  menu,
  current = "",
  children,
  extra,
}: TopBarProps & {
  /** Between the two. */
  children?: ReactNode;
}) {
  const c = usePalette();
  const { state } = useAdmin();
  const round = c.dark ? "#222222" : "#FFFFFF";
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        minHeight: BAR_BUTTON,
      }}
    >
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
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: BAR_GAP }}
      >
        {extra}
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
    </View>
  );
}

/** Calendar and magnifier in one place: as one turns away the other turns in. */
function SwapGlyph({
  progress,
  color,
}: {
  progress: SharedValue<number>;
  color: string;
}) {
  const calendar = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: within(1 - p * 1.6),
      transform: [{ rotate: `${-45 * p}deg` }, { scale: 1 - 0.35 * p }],
    };
  });
  const search = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: within(p * 1.6 - 0.6),
      transform: [{ rotate: `${45 * (1 - p)}deg` }, { scale: 0.65 + 0.35 * p }],
    };
  });
  const glyph = { position: "absolute", left: 0, top: 0 } as const;
  return (
    <View style={{ width: 23, height: 23 }}>
      <Animated.View style={[glyph, calendar]}>
        <CalendarDays size={23} color={color} strokeWidth={1.8} />
      </Animated.View>
      <Animated.View style={[glyph, search]}>
        <Search size={23} color={color} strokeWidth={1.8} />
      </Animated.View>
    </View>
  );
}

/** The title of a screen, under its buttons. */
function TitleLine({
  children,
  large = false,
}: {
  children: ReactNode;
  large?: boolean;
}) {
  return (
    <View
      {...titleFade}
      style={
        large
          ? {
              height: LARGE_TITLE.height,
              alignItems: "flex-start",
              paddingTop: LARGE_TITLE.top,
            }
          : {
              height: TITLE.height,
              alignItems: "flex-start",
              justifyContent: "center",
              paddingLeft: TITLE.left,
            }
      }
    >
      {children}
    </View>
  );
}

/** Phone web: a box that cuts what it holds at its edges as it moves with the
 * list, while what it holds stays where it was (`data-pin`, made sticky by
 * scroll-screen.web.tsx), for `RAIL` pt: so its lower edge eats it from below
 * on the compositor, never behind the finger. */
function PinnedRoom({
  height,
  children,
}: {
  height: number;
  children: ReactNode;
}) {
  return (
    <View
      pointerEvents="box-none"
      style={
        {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height,
          // Unlike "hidden", it leaves what it holds sticky to the list.
          overflow: "clip",
        } as unknown as ViewStyle
      }
    >
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: height + RAIL,
        }}
      >
        {children}
      </View>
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
  searchPlaceholder,
  ...week
}: {
  title: string;
  menu: Record<string, () => void>;
  /** The search bar that waits where the week goes, until the calendar button. */
  searchPlaceholder: string;
} & Omit<Parameters<typeof Week>[0], "reveal">) {
  const { date, selected, onSelect, onChangeWeek } = week;
  const { animate } = useMotion();
  const c = usePalette();
  // Phone web: the native large title with the search bar under it.
  const desktop = useDesktopWeb();
  const large = isWeb && !desktop;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [weekShown, setWeekShown] = useState(false);
  const [query, setQuery] = useState("");
  const [rowWidth, setRowWidth] = useState(0);
  /** 0: the search bar; 1: the week. */
  const swap = useSharedValue(0);
  const toggleWeek = () => {
    const next = !weekShown;
    setWeekShown(next);
    // Hidden, the bar searches nothing.
    if (next) {
      Keyboard.dismiss();
      setQuery("");
    }
    swap.set(animate ? withTiming(next ? 1 : 0, SWAP) : next ? 1 : 0);
  };
  // The bar draws in toward the button and becomes it; the way back opens it out.
  const shrinksTo = large ? SEARCH_BAR.height : SEARCH_HEIGHT;
  const bar = useAnimatedStyle(() => {
    const p = swap.get();
    return {
      left: p * Math.max(0, rowWidth - shrinksTo),
      opacity: within(1 - p * 1.15),
    };
  });
  const month = new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", {
    month: "long",
  });
  const year = date.slice(0, 4);
  // The year only when it is not the current one.
  const otherYear = year === localDate().slice(0, 4) ? "" : ` ${year}`;
  const name = `${month.charAt(0).toUpperCase()}${month.slice(1)}`;
  const monthText = (size: number, weight: "600" | "700" = "700") => (
    <T size={size} weight="500">
      <T size={size} weight={weight}>
        {name}
      </T>
      {otherYear}
    </T>
  );
  const titleButton = (size: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. Elegir fecha, ${month} ${year}`}
      accessibilityHint="Desliza la semana para cambiarla o arrastra el punto para elegir un día."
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
      {monthText(size)}
    </Pressable>
  );
  const picker = (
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
  );
  // Native iOS search bar fill: a light grey over the page.
  const searchFill = c.dark ? "rgba(118,118,128,.24)" : "rgba(118,118,128,.1)";
  return {
    query,
    bar: (
      <EntranceSection delay={35}>
        <BarButtons
          name={title}
          menu={menu}
          extra={
            <IconButton
              icon={CalendarDays}
              label={weekShown ? "Mostrar búsqueda" : "Mostrar semana"}
              barSide="right"
              color={c.ink}
              background={c.dark ? "#222222" : "#FFFFFF"}
              size={BAR_BUTTON}
              onPress={toggleWeek}
            >
              <SwapGlyph progress={swap} color={c.ink} />
            </IconButton>
          }
        >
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
                {monthText(17, "600")}
              </Pressable>
            </View>
          )}
        </BarButtons>
      </EntranceSection>
    ),
    heading: large ? (
      <>
        {/* The title waits in place (sticky, scroll-screen.web.tsx) for as
            long as this box lets it: while the search bar loses height. */}
        <View>
          <EntranceSection delay={35}>
            <TitleLine large>{titleButton(LARGE_TITLE.size)}</TitleLine>
          </EntranceSection>
          <EntranceSection delay={100}>
            <View
              {...headerWeek}
              onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
              style={{ height: SEARCH_BAR.pin }}
            >
              <PinnedRoom height={DAY_ROW}>
                <View
                  {...({ dataSet: { pin: "", weekDay: "" } } as object)}
                  pointerEvents={weekShown ? "auto" : "none"}
                  aria-hidden={!weekShown}
                  importantForAccessibility={
                    weekShown ? "auto" : "no-hide-descendants"
                  }
                >
                  <Week {...week} reveal={swap} />
                </View>
              </PinnedRoom>
              <Animated.View
                pointerEvents={weekShown ? "none" : "box-none"}
                aria-hidden={weekShown}
                importantForAccessibility={
                  weekShown ? "no-hide-descendants" : "auto"
                }
                style={[
                  {
                    position: "absolute",
                    right: 0,
                    top: 0,
                    height: SEARCH_BAR.height,
                  },
                  bar,
                ]}
              >
                <PinnedRoom height={SEARCH_BAR.height}>
                  {/* Loses height from below as the list moves (its round
                      ends stay round); the words, which fade first, stay. */}
                  <View
                    {...({
                      dataSet: {
                        pin: "shrinks",
                        tall: String(SEARCH_BAR.height),
                      },
                    } as object)}
                    style={{
                      height: SEARCH_BAR.height,
                      borderRadius: SEARCH_BAR.height / 2,
                      backgroundColor: searchFill,
                      overflow: "hidden",
                    }}
                  >
                    <SearchField
                      bare
                      value={query}
                      onChangeText={setQuery}
                      placeholder={searchPlaceholder}
                    />
                  </View>
                </PinnedRoom>
              </Animated.View>
            </View>
          </EntranceSection>
        </View>
        {/* The rest of the room under the search bar, which goes up with the
            list once the title leaves (less the air the filters bring: the
            header's padding and their own, 8 pt). */}
        <View
          style={{
            height: SEARCH_BAR.height + SEARCH_BAR.below - SEARCH_BAR.pin - 8,
          }}
        />
        {picker}
      </>
    ) : (
      <>
        <EntranceSection delay={35}>
          <TitleLine>{titleButton(TITLE.size)}</TitleLine>
        </EntranceSection>
        <EntranceSection delay={100}>
          <View
            {...headerWeek}
            onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
            style={{ height: weekRowHeight }}
          >
            <View
              pointerEvents={weekShown ? "auto" : "none"}
              aria-hidden={!weekShown}
              importantForAccessibility={
                weekShown ? "auto" : "no-hide-descendants"
              }
            >
              <Week {...week} reveal={swap} />
            </View>
            <Animated.View
              pointerEvents={weekShown ? "none" : "auto"}
              aria-hidden={weekShown}
              importantForAccessibility={
                weekShown ? "no-hide-descendants" : "auto"
              }
              style={[
                {
                  position: "absolute",
                  right: 0,
                  top: (weekRowHeight - SEARCH_HEIGHT) / 2,
                  overflow: "hidden",
                  borderRadius: SEARCH_HEIGHT / 2,
                },
                bar,
              ]}
            >
              <SearchField
                plain
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
              />
            </Animated.View>
          </View>
        </EntranceSection>
        {picker}
      </>
    ),
  };
}

const styles = StyleSheet.create({
  // Shown by the list as it moves (scroll-screen.web.tsx).
  barTitle: {
    position: "absolute",
    // The photo and the calendar on the right: the same room on both sides.
    left: BAR_BUTTON * 2 + BAR_GAP + 8,
    right: BAR_BUTTON * 2 + BAR_GAP + 8,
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

/** Mario (31/12): the "+", and only it, has WhatsApp's green, measured on his
 * videos: with a white sign on a light page and a black one on a dark page. */
const ADD = {
  light: { fill: "#1DAA61", ink: "#FFFFFF" },
  dark: { fill: "#21C063", ink: "#0A0A0A" },
} as const;

/** The floating "+": the same glass as the other buttons, in its own colour. */
export function AddButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  const c = usePalette();
  const { fill, ink } = c.dark ? ADD.dark : ADD.light;
  const self = useRef<ComponentRef<typeof View>>(null);
  // Its rim bends what is behind it, at rest, held and as the list goes by
  // (Mario, 31/12: this reverses his choice of 14/12).
  useButtonGlass(self, { tint: fill, background: c.bg, dark: !!c.dark });
  return (
    <View ref={self} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={afterPaint(onPress)}
        {...(isWeb
          ? {
              motionKind: "icon",
              glass: true,
              glassDark: c.dark,
              glassTint: fill,
              vivid: true,
              calm: true,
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
          <GlassSurface
            radius={29}
            dark={c.dark}
            tint={fill}
            vivid
            clear
            interactive
          />
        )}
        {/* Above the absolutely positioned glass layer. */}
        <View style={{ zIndex: 1 }}>
          <Plus size={26} strokeWidth={2.2} color={ink} />
        </View>
      </Pressable>
    </View>
  );
}
