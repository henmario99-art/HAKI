import {
  router,
  useIsFocused,
  useNavigation,
  usePathname,
  useRoute,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Image } from "expo-image";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Package,
  Search,
  Shirt,
  X,
  type LucideIcon,
} from "@/admin/icons";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  startTransition,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { BAR_BUTTON, TITLE } from "./bar-button";
import { shiftDate } from "./model";
import { usePalette } from "./store";
import {
  MotionPressable as Pressable,
  MotionCard,
  useMotion,
} from "./motion";
import { MotionSheet } from "./motion-sheet";
import { headerChips } from "./list-row";
import { SelectMenu } from "./select-menu";
import { EntranceSection, ScreenEntrance, useHeaderHeight } from "./startup";
import { storeImageUrl } from "./image-url";
import { setTopColor } from "./native-feel";
import { goBack } from "./page-stack";
import { ScrollScreen } from "./scroll-screen";
import { useDesktopWeb } from "./desktop/use-desktop";
import { goHome, homeForPath, lastPointerX, RAIL_WIDTH, useDesk, usePaneLeft } from "./desktop/desk";
import {
  BlackHeader,
  weekRowHeight,
} from "./header";

/** Length of the slim scroll indicator on calendar screens (pt). */
const SCROLL_THUMB = 40;

/** Width of the main action in the desktop pane's bottom bar. */
const desktopFooter = 420;

/** The desktop pane's content: it uses the whole pane, with no framing card. */
function DesktopColumn({ top, children }: { top?: ReactNode; children: ReactNode }) {
  return (
    <View testID="desktop-column" style={{ width: "100%", paddingHorizontal: 20, paddingTop: 18, gap: 14 }}>
      {top}
      {children}
    </View>
  );
}

/** WhatsApp-style bar at the top of the desktop detail pane. */
function DesktopPaneHeader({ title, back, right }: { title?: string; back: boolean; right?: ReactNode }) {
  const d = useDesk();
  const path = usePathname();
  return (
    <View
      testID="desktop-pane-header"
      style={{ height: 62, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 18, backgroundColor: d.rail, borderBottomWidth: 1, borderColor: d.line }}
    >
      {back && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={() => (router.canGoBack() ? router.back() : goHome(homeForPath(path)))}
          style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
        >
          <ChevronLeft size={21} color={d.ink} />
        </Pressable>
      )}
      <T size={17} weight="700" lines={1} style={{ flex: 1 }}>{title ?? ""}</T>
      {right}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        onPress={() => goHome(homeForPath(path))}
        style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
      >
        <X size={19} color={d.ink} />
      </Pressable>
    </View>
  );
}

export const space = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  pad: { paddingHorizontal: 20 },
});
export function T({
  children,
  size = 15,
  weight = "400",
  color,
  style,
  lines,
}: {
  children: ReactNode;
  size?: number;
  weight?: TextStyle["fontWeight"];
  color?: string;
  style?: StyleProp<TextStyle>;
  lines?: number;
}) {
  const c = usePalette();
  return (
    <Text
      numberOfLines={lines}
      style={[
        {
          fontFamily: "DM Sans",
          fontSize: size,
          lineHeight: size * 1.32,
          fontWeight: weight,
          color: color ?? c.ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function IconButton({
  icon: Icon,
  label,
  onPress,
  color,
  background,
  size: ownSize,
  disabled = false,
  motionDisabled = false,
  barSide,
  children,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
  background?: string;
  size?: number;
  disabled?: boolean;
  motionDisabled?: boolean;
  /** Web: its end of the top bar, where it stays while screens slide. */
  barSide?: "left" | "right";
  /** Replaces the icon, e.g. with the owner's photo. */
  children?: ReactNode;
}) {
  const c = usePalette();
  const desktop = useDesktopWeb();
  const size = ownSize ?? (barSide && !desktop ? BAR_BUTTON : 44);
  return (
    <Pressable
      motionKind="icon"
      glass
      barSide={barSide}
      motionDisabled={motionDisabled}
      glassDark={color === "#fff" || c.dark}
      glassTint={background}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      onTouchStart={
        motionDisabled ? (event) => event.stopPropagation() : undefined
      }
      hitSlop={3}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background ?? "transparent",
        opacity: disabled ? 0.3 : pressed ? 0.6 : 1,
      })}
    >
      {children ?? <Icon size={size >= BAR_BUTTON ? 22 : 21} color={color ?? c.ink} strokeWidth={1.8} />}
    </Pressable>
  );
}
export function Button({
  title,
  onPress,
  secondary = false,
  disabled = false,
  busy = false,
  icon: Icon,
  style,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
  busy?: boolean;
  icon?: LucideIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const c = usePalette();
  const d = useDesk();
  // Desktop web keeps to black, white and greys: the primary action is ink.
  const desktop = useDesktopWeb();
  const fill = desktop ? d.strong : c.action;
  const onFill = desktop ? d.onStrong : "#fff";
  const buttonColor = StyleSheet.flatten(style)?.backgroundColor;
  return (
    <Pressable
      glass
      glassTint={
        secondary
          ? undefined
          : typeof buttonColor === "string"
            ? buttonColor
            : fill
      }
      glassDark={!secondary || c.dark}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 50,
          borderRadius: 25,
          backgroundColor: secondary ? c.subtle : fill,
          paddingHorizontal: 16,
          paddingVertical: 12,
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "row",
          gap: 8,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={secondary ? c.ink : onFill} />
      ) : (
        <>
          {Icon && <Icon size={19} color={secondary ? c.ink : onFill} />}
          <T weight="700" color={secondary ? c.ink : onFill}>
            {title}
          </T>
        </>
      )}
    </Pressable>
  );
}
export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const c = usePalette();
  return (
    <MotionCard
      style={[
        {
          backgroundColor: c.surface,
          borderColor: c.line,
          borderWidth: 1,
          borderRadius: 16,
          padding: 14,
        },
        style,
      ]}
    >
      {children}
    </MotionCard>
  );
}
export function Divider() {
  const c = usePalette();
  return (
    <View style={{ height: 1, backgroundColor: c.line, marginVertical: 14 }} />
  );
}
export function Field({
  label,
  style,
  inset = false,
  grow = false,
  leading,
  boxStyle,
  hideLabel = false,
  ...props
}: TextInputProps & {
  label: string;
  /** Only the field: its label is read out, not shown. */
  hideLabel?: boolean;
  /** The box of an inset field. */
  boxStyle?: StyleProp<ViewStyle>;
  /** Beside the label and the text, inside the box (null: none for now). */
  leading?: ReactNode;
  style?: StyleProp<TextStyle>;
  inset?: boolean;
  grow?: boolean;
}) {
  const c = usePalette();
  const content = (
    <>
      {!hideLabel && (
        <T size={inset ? 11 : 12} weight="600" color={c.muted}>
          {label}
        </T>
      )}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        style={[
          {
            backgroundColor: c.field,
            color: c.ink,
            fontFamily: "DM Sans",
            fontSize: 16,
            fontWeight: "500",
            minHeight: 53,
            borderRadius: 11,
            paddingHorizontal: 14,
            paddingVertical: 13,
            borderWidth: 1,
            borderColor: c.line,
          },
          inset && {
            minHeight: 26,
            paddingHorizontal: 0,
            paddingVertical: 2,
            borderWidth: 0,
            fontSize: 14,
          },
          style,
        ]}
      />
    </>
  );
  return (
    <View
      style={
        inset
          ? [
              {
                gap: 2,
                flex: grow ? 1 : undefined,
                borderWidth: 1,
                borderColor: c.line,
                borderRadius: 11,
                backgroundColor: c.field,
                paddingHorizontal: 12,
                paddingVertical: 8,
              },
              boxStyle,
            ]
          : { gap: 6, flex: grow ? 1 : undefined }
      }
    >
      {leading === undefined ? content : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {leading}
          <View style={{ flex: 1, gap: 2 }}>{content}</View>
        </View>
      )}
    </View>
  );
}
export function SearchField({
  value,
  onChangeText,
  placeholder = "Buscar por nombre o código",
  plain = false,
  bare = false,
  autoFocus = false,
}: {
  value: string;
  onChangeText: (value: string) => void;
  /** Opened from a magnifier: ready to type. */
  autoFocus?: boolean;
  placeholder?: string;
  /** Over the page's own colour instead of the black header. */
  plain?: boolean;
  /** Only the magnifier and the words, at the size of the native ones (17 pt,
   * which also keeps Safari from zooming in): the bar behind is drawn apart. */
  bare?: boolean;
}) {
  const c = usePalette();
  const muted = bare
    ? c.dark
      ? "rgba(235,235,245,.6)"
      : "rgba(60,60,67,.6)"
    : plain
      ? c.muted
      : "#6E6E6E";
  return (
    <View
      style={
        bare
          ? {
              // As tall as the bar behind it, which shrinks: the words stay
              // in its middle as they fade, as in the native one.
              height: "100%",
              minHeight: 0,
              flexDirection: "row",
              alignItems: "center",
              paddingLeft: 12,
              paddingRight: 6,
              gap: 7,
            }
          : {
              height: plain ? 42 : 44,
              backgroundColor: plain ? c.field : c.dark ? "#EFEFEF" : "#fff",
              borderWidth: plain ? 1 : 0,
              borderColor: c.line,
              borderRadius: 24,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 14,
              gap: 9,
            }
      }
    >
      <Search color={muted} size={bare ? 17 : 18} strokeWidth={bare ? 2.2 : undefined} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        value={value}
        onChangeText={onChangeText}
        autoCorrect={false}
        autoFocus={autoFocus}
        placeholderTextColor={muted}
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: "DM Sans",
          fontSize: bare ? 17 : 13,
          color: plain || bare ? c.ink : "#000000",
          height: "100%",
        }}
      />
      {value ? (
        <IconButton
          icon={X}
          size={30}
          label="Borrar búsqueda"
          color={muted}
          onPress={() => onChangeText("")}
        />
      ) : null}
    </View>
  );
}
export function Chip({
  label,
  selected,
  onPress,
  compact = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** The lower filters under a calendar. */
  compact?: boolean;
}) {
  const c = usePalette();
  // "Aire" avoids solid black: the chosen chip takes the soft header tone.
  const air = c.design === "Aire";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={{
        borderRadius: 18,
        minHeight: compact ? 28 : 33,
        paddingHorizontal: compact ? 13 : 12,
        paddingVertical: compact ? 5 : 7,
        borderWidth: 1,
        borderColor: selected ? (air ? c.headerBg : c.ink) : c.line,
        backgroundColor: selected ? (air ? c.headerBg : c.ink) : c.bg,
      }}
    >
      <T
        size={12}
        weight={selected ? "700" : "500"}
        color={selected ? (air ? c.ink : c.bg) : c.ink}
      >
        {label}
      </T>
    </Pressable>
  );
}
export function Chips({
  options,
  labels,
  value,
  onChange,
  compact = false,
}: {
  options: string[];
  labels?: Record<string, string>;
  /** Several: each chosen chip reports itself when tapped again. */
  value: string | string[];
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  return (
    <ScrollView
      {...headerChips}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        paddingHorizontal: 20,
        gap: 8,
        paddingTop: compact ? 6 : 12,
        paddingBottom: 12,
      }}
    >
      {options.map((option) => (
        <Chip
          key={option}
          label={labels?.[option] ?? option}
          compact={compact}
          selected={Array.isArray(value) ? value.includes(option) : value === option}
          onPress={() => onChange(value === option ? "" : option)}
        />
      ))}
    </ScrollView>
  );
}
export function Toggle({
  title,
  value,
  onChange,
}: {
  title: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const c = usePalette();
  const d = useDesk();
  const desktop = useDesktopWeb();
  return (
    <View style={[space.between, { minHeight: 60, gap: 8 }]}>
      <T weight="600" style={{ flex: 1 }}>
        {title}
      </T>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: c.dark ? "#6D6D72" : "#C7C7CC", true: desktop ? d.strong : "#18508C" }}
        thumbColor="#fff"
      />
    </View>
  );
}
export function RowLink({
  title,
  icon: Icon,
  onPress,
  right,
}: {
  title: string;
  icon: LucideIcon;
  onPress: () => void;
  right?: string;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={[space.row, { paddingVertical: 13, minHeight: 64 }]}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 11,
          backgroundColor: c.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon color={c.ink} size={21} strokeWidth={1.7} />
      </View>
      <T weight="600" style={{ flex: 1 }}>
        {title}
      </T>
      {right && (
        <T color={c.muted} size={13}>
          {right}
        </T>
      )}
      <ChevronRight size={18} color={c.muted} />
    </Pressable>
  );
}
const photoSources = [
  require("../../assets/admin/forma-0.webp"),
  require("../../assets/admin/forma-1.webp"),
  require("../../assets/admin/forma-2.webp"),
  require("../../assets/admin/forma-3.jpeg"),
];
export { storeImageUrl };
/** Long lists mount the rows that fill the screen at once and the rest in
 * small batches once the screen's entrance has played, so opening a tab
 * responds immediately instead of building every row (80 garments, a full
 * week of orders) before painting, and no single frame builds them all. */
export function useProgressive(total: number, first = 12, delay = 760, step = 10) {
  const [count, setCount] = useState(first);
  useEffect(() => {
    if (count >= total) return;
    // The rest is drawn without getting in the way of a finger.
    const timer = setTimeout(
      () => startTransition(() => setCount((n) => n + step)),
      count === first ? delay : 34,
    );
    return () => clearTimeout(timer);
  }, [count, total, first, delay, step]);
  return Math.min(total, count);
}
/** Rows below this index start outside the screen: they skip the entrance
 * fade (one animated style per row, recalculated every frame on the web). */
export const ENTRANCE_ROWS = 8;
/** A garment photo: its address on the server (`uri`), one of the bundled
 * example images (`index`), or a placeholder. */
export function Photo({ index, uri, size = 62, square = false, round = false }: { index?: number; uri?: string; size?: number; square?: boolean; round?: boolean }) {
  const c = usePalette();
  const box = round
    ? { width: size, height: size, borderRadius: size / 2 }
    : { width: size, height: square ? size : size * 1.08, borderRadius: square ? 14 : 10 };
  // Three device pixels per point covers every iPhone screen.
  const src = storeImageUrl(uri, Math.ceil(size * 3));
  return src || index !== undefined ? (
    <Image
      source={src ? { uri: src } : photoSources[index! % photoSources.length]}
      contentFit="cover"
      cachePolicy="memory-disk"
      recyclingKey={src}
      style={box}
    />
  ) : (
    <View
      style={{
        ...box,
        backgroundColor: c.subtle,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Shirt
        color={c.muted}
        size={Math.min(26, size * 0.55)}
        strokeWidth={1.4}
      />
    </View>
  );
}
export function Empty({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  const c = usePalette();
  return (
    <View style={{ alignItems: "center", gap: 12, padding: 36 }}>
      <Package size={30} color={c.muted} strokeWidth={1.2} />
      <T size={17} weight="600" style={{ textAlign: "center" }}>
        {title}
      </T>
      {subtitle && (
        <T color={c.muted} size={13} style={{ textAlign: "center" }}>
          {subtitle}
        </T>
      )}
    </View>
  );
}

/** The plain calendar ends in a dot with its own air below. */
const plainHeaderPadding = 2;

/** Air above the header on the web (pt). Installed on the phone, the page
 * already starts under the status bar: the buttons sit right there. */
const webTop =
  Platform.OS !== "web" || typeof window === "undefined"
    ? 0
    : (navigator as { standalone?: boolean }).standalone ||
        window.matchMedia?.("(display-mode: standalone)").matches
      ? 0
      : 8;

/** True from the very first frame a covered screen starts to reappear (back
 * swipe or back button), before React focus arrives at the end of the
 * transition. Its entrance then plays during the reveal instead of the stale
 * screen showing first and animating afterwards. A tab nested in the root
 * stack hears the event through its parent navigator. */
function useAppearing() {
  const navigation = useNavigation();
  const route = useRoute();
  const [appearing, setAppearing] = useState(false);
  useEffect(() => {
    const isSelected = () => {
      const state = navigation.getState();
      return !state || state.routes[state.index ?? 0]?.key === route.key;
    };
    const unsubscribers: (() => void)[] = [];
    // This screen's own stack, then every enclosing navigator's screen.
    for (let nav: typeof navigation | undefined = navigation; nav; nav = nav.getParent()) {
      const own = nav === navigation;
      unsubscribers.push(
        nav.addListener("transitionStart" as never, (event: { data?: { closing?: boolean } }) => {
          if (event.data?.closing) setAppearing(false);
          else if (own || isSelected()) setAppearing(true);
        }),
      );
    }
    // Cleared only on blur, so it overlaps focus and never leaves a gap frame.
    unsubscribers.push(navigation.addListener("blur", () => setAppearing(false)));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [navigation, route.key]);
  return appearing;
}

export function Screen({
  children,
  title,
  topBar,
  bar,
  black: blackProp = false,
  plain = false,
  calendarHeader = false,
  scrollHeader = false,
  pinnedHeader = false,
  headerTail,
  headerKeeps,
  edgeBelow,
  listKey,
  back = false,
  right,
  footer,
  floating,
  scroll = true,
  headerChildren,
  headerStyle,
  background,
  onUserScroll,
}: {
  children: ReactNode;
  /** Phone only: the colour of the whole screen. */
  background?: string;
  /** A floating action, bottom right, above the dock (phone only). */
  floating?: ReactNode;
  title?: string;
  /** Phone only: a line of its own instead of the title. */
  topBar?: ReactNode;
  /** Phone web: a line that stays while the header goes away under it. */
  bar?: ReactNode;
  black?: boolean;
  /** The collapsing header takes the page's own colour instead of black. */
  plain?: boolean;
  calendarHeader?: boolean;
  scrollHeader?: boolean;
  /** Phone web: the whole header stays, and the content blurs away under it. */
  pinnedHeader?: boolean;
  /** Below the header: on the phone web it goes as soon as the list moves. */
  headerTail?: ReactNode;
  /** Phone web: of a pinned header, only its last points stay (all of it). */
  headerKeeps?: number;
  /** Where the line under the header sits, below what stays (pt). */
  edgeBelow?: number;
  /** Phone web: what the list shows. Another one is read from its start. */
  listKey?: string;
  back?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  headerChildren?: ReactNode;
  headerStyle?: StyleProp<ViewStyle>;
  onUserScroll?: () => void;
}) {
  const c = usePalette();
  const insets = useSafeAreaInsets();
  // Desktop web shows screens inside the detail pane: no black header.
  const desktop = useDesktopWeb();
  const d = useDesk();
  const { nativeTabs } = useMotion();
  const entrance = blackProp;
  const black = blackProp && !desktop;
  const focused = useIsFocused();
  // Web: the status bar takes this colour (no dark haze over a white screen).
  const pageBg = background ?? c.bg;
  const headerBg = black && !plain ? c.headerBg : pageBg;
  const headerInk = black && !plain ? c.headerInk : c.ink;
  const headerLight = black && !plain ? c.headerLight : !c.dark;
  const topColor = desktop ? d.pane : headerBg;
  useEffect(() => {
    if (focused) setTopColor(topColor);
  }, [focused, topColor]);
  const appearing = useAppearing();
  // Phone web: a tab that is not the selected one is marked so the page can
  // skip rendering it while it waits underneath (see native-feel.ts). Covering
  // a tab with a pushed screen (an order) does not mark it.
  const navigation = useNavigation();
  const route = useRoute();
  const [hiddenTab, setHiddenTab] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const update = () => {
      const state = navigation.getState();
      setHiddenTab(
        state?.type === "tab" &&
          state.routes[state.index ?? 0]?.key !== route.key,
      );
    };
    update();
    const off = [
      navigation.addListener("blur", update),
      navigation.addListener("focus", update),
    ];
    return () => off.forEach((unsubscribe) => unsubscribe());
  }, [navigation, route.key]);
  // Every arrival replays the entrance: tab switches, back swipes and leaving
  // an order alike. A reappearing screen starts it with the transition itself.
  const onDisplay = focused || appearing;
  const headerHeight = useHeaderHeight();
  const animatedHeight = useSharedValue(40);
  const scrollY = useSharedValue(0);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const headerDragStart = useSharedValue(0);
  const [expandedHeight, setExpandedHeight] = useState(0);
  const [retainedHeight, setRetainedHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const collapsible = black && (calendarHeader || scrollHeader) && scroll;
  // Phone web: the header scrolls and sticks with the list, without JavaScript.
  // Every titled screen too, so the content always blurs away the same way.
  const pinned =
    Platform.OS === "web" &&
    (pinnedHeader || (!!title && !collapsible)) &&
    scroll &&
    !desktop;
  const sticky = pinned || (Platform.OS === "web" && collapsible && plain);
  // The buttons of the web header swell under a finger: room for it.
  const topInset = desktop
    ? 18
    : Math.max(insets.top, webTop) + (sticky && !pinned ? 4 : 0);
  const defaultHeaderPadding =
    plain && calendarHeader ? plainHeaderPadding : 16;
  const headerPadding = Number(
    StyleSheet.flatten(headerStyle)?.paddingBottom ?? defaultHeaderPadding,
  );
  // Measure the retained child in its expanded layout. Scroll never changes
  // this measurement, so the search stays pinned even at the list extremes.
  const compactContent = calendarHeader
    ? weekRowHeight + headerPadding
    : retainedHeight + headerPadding + (title || topBar ? 10 : 0);
  const collapseRange = collapsible && (calendarHeader || retainedHeight > 0)
    ? Math.max(0, expandedHeight - topInset - compactContent)
    : 0;
  const collapse = useDerivedValue(() =>
    Math.min(collapseRange, Math.max(0, scrollY.get())),
  );
  // A slim scroll indicator of our own: the native one cannot be resized.
  // It fades in while the list moves and fades out once it rests.
  const indicator = useSharedValue(0);
  const indicatorKick = useSharedValue(0);
  const [contentHeight, setContentHeight] = useState(0);
  const handleScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(Math.max(0, event.contentOffset.y));
    // Visible while moving (drag, momentum or mouse wheel), fading out shortly
    // after the last movement. Restarted at most every 120 ms rather than on
    // every scroll event, so a fling does not build new animations per frame.
    const now = Date.now();
    if (now - indicatorKick.get() < 120) return;
    indicatorKick.set(now);
    indicator.set(
      withSequence(
        withTiming(1, { duration: 140 }),
        withDelay(700, withTiming(0, { duration: 260 })),
      ),
    );
  });
  const headerSpace = useAnimatedStyle(() => ({
    // A covered, scrolled list must keep its geometry when returning. Letting
    // the entrance resize this spacer causes scroll anchoring to move rows.
    height: Math.max(0, scrollY.get() > 0 && expandedHeight
      ? expandedHeight
      : animatedHeight.get()),
  }));
  // The overlaid header is outside the native ScrollView. Forward vertical
  // drags explicitly, while horizontal drags remain owned by the calendar.
  const headerPan = usePanGesture({
    enabled: collapsible && !sticky && focused,
    activeOffsetY: [-14, 14],
    failOffsetX: [-10, 10],
    onBegin: () => {
      headerDragStart.set(scrollY.get());
    },
    onUpdate: ({ translationY }) => {
      scrollTo(scrollRef, 0, Math.max(0, headerDragStart.get() - translationY), false);
    },
  });
  useLayoutEffect(() => {
    if (focused && !black) headerHeight.set(Math.max(insets.top, Platform.OS === "web" ? webTop : 40));
  }, [black, focused, headerHeight, insets.top]);
  useLayoutEffect(() => {
    if (sticky && black && focused && expandedHeight) headerHeight.set(expandedHeight);
  }, [black, expandedHeight, focused, headerHeight, sticky]);
  // By route, not by path: the path changes on every tab switch and would
  // render all the tabs again.
  const tab = ["index", "inventario", "gastos", "cobros", "perfil"].includes(
    route.name,
  );
  const web = Platform.OS === "web";
  // The web bar sits lower than the phone's safe area, like the iOS one.
  const dockBottom = web
    ? Math.max(18, insets.bottom - 15)
    : Math.max(8, insets.bottom);
  const dockInset = tab && !desktop ? 82 + dockBottom : 0;
  const bottom = Platform.OS === "web" ? 20 : insets.bottom;
  // The floating action rests just above the tab bar: the JS dock is 66 pt
  // tall (62 on the web) over its own margin; the native iOS bar ends ~50 pt above the inset.
  const dockTop = nativeTabs
    ? insets.bottom + 50
    : dockBottom + (web ? 64 : 66);
  // Third iPhone check (13/11): still touching the native bar, so it rests
  // ~14 pt higher than before.
  // On the web as far from the bar as the native glass that melts into it.
  const floatBottom = nativeTabs
    ? Math.max(8, insets.bottom + 14)
    : dockTop + (web ? 9 : 14);
  const indicatorStyle = useAnimatedStyle(() => {
    const scrollable = Math.max(1, contentHeight - viewportHeight);
    const progress = Math.min(1, Math.max(0, scrollY.get() / scrollable));
    // The track runs from just under the (collapsing) header to the dock.
    const top = Math.max(0, expandedHeight - collapse.get()) + 10;
    const track = Math.max(0, viewportHeight - dockInset - 10 - top - SCROLL_THUMB);
    return {
      opacity: contentHeight > viewportHeight + 8 ? indicator.get() * 0.55 : 0,
      transform: [{ translateY: top + progress * track }],
    };
  });
  const headerStyles: StyleProp<ViewStyle> = [
    {
      paddingTop: topInset,
      paddingHorizontal: 20,
      paddingBottom: title && !topBar ? 4 : defaultHeaderPadding,
      backgroundColor: headerBg,
      borderBottomLeftRadius: black && !plain ? 28 : 0,
      borderBottomRightRadius: black && !plain ? 28 : 0,
    },
    headerStyle,
  ];
  const heading = topBar ? (
    <View style={{ marginBottom: 6 }}>{topBar}</View>
  ) : title ? (
    <View style={[space.between, { minHeight: BAR_BUTTON + 8, paddingTop: 8 }]}>
      {back ? (
        <IconButton
          icon={ChevronLeft}
          label="Volver"
          barSide="left"
          background={black && !plain ? c.headerControl : c.surface}
          color={headerInk}
          onPress={() =>
            router.canGoBack() ? goBack() : router.replace("/")
          }
        />
      ) : (
        <View />
      )}
      {right}
    </View>
  ) : null;
  // Under its buttons, and the first to go as the page moves.
  const titleLine =
    title && !topBar ? (
      <View
        style={{
          minHeight: TITLE.height,
          justifyContent: "center",
          paddingLeft: 20 + TITLE.left,
          paddingRight: 20,
        }}
      >
        <T size={TITLE.size} weight="700" color={c.ink} lines={1}>
          {title}
        </T>
      </View>
    ) : null;
  const tail = titleLine ? (
    <>
      {titleLine}
      {headerTail}
    </>
  ) : (
    headerTail
  );
  const headerContent = (
    <>
      {black && heading ? (
        <EntranceSection delay={35}>{heading}</EntranceSection>
      ) : (
        heading
      )}
      {black && heading && headerChildren ? (
        <EntranceSection delay={100}>
          <View testID="retained-header-content" onLayout={({ nativeEvent }) => {
            if (nativeEvent.layout.height > 0) setRetainedHeight(nativeEvent.layout.height);
          }}>{headerChildren}</View>
        </EntranceSection>
      ) : (
        headerChildren
      )}
    </>
  );
  const header = sticky ? null : black ? (
    <BlackHeader
      focused={onDisplay}
      plain={plain}
      calendar={calendarHeader}
      scrollable={collapsible}
      animatedHeight={animatedHeight}
      collapse={collapse}
      onSize={setExpandedHeight}
      style={headerStyles}
    >
      {bar}
      {headerContent}
    </BlackHeader>
  ) : (
    <View style={headerStyles}>
      {bar}
      {headerContent}
    </View>
  );
  const screen = (
    <KeyboardAvoidingView
      testID={focused ? "active-screen" : "inactive-screen"}
      // react-native-web: rendered as data-haki-hidden="tab".
      {...({
        dataSet: {
          hakiTop: topColor,
          ...(hiddenTab ? { hakiHidden: "tab" } : null),
        },
      } as object)}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: desktop ? d.pane : pageBg }}
      onLayout={({ nativeEvent }) =>
        setViewportHeight(nativeEvent.layout.height)
      }
    >
      {focused && <StatusBar style={headerLight ? "dark" : "light"} />}
      {desktop ? (
        <DesktopPaneHeader title={title} back={back} right={right} />
      ) : (
        !collapsible && header
      )}
      {!desktop && !sticky && tail}
      {sticky ? (
        // Phone web: under another page it is not drawn (page-stack.web.tsx).
        <View
          {...({ dataSet: { pageList: "" } } as object)}
          style={{ flex: 1 }}
        >
        <ScrollScreen
          header={headerContent}
          bar={bar}
          tail={tail}
          listKey={listKey}
          headerStyle={headerStyles}
          retained={
            pinned
              ? (headerKeeps ?? 9999)
              : calendarHeader || retainedHeight > 0
                ? compactContent
                : 0
          }
          topInset={topInset}
          background={pageBg}
          ink={c.muted}
          focused={onDisplay}
          paddingBottom={24 + dockInset}
          onSize={setExpandedHeight}
          onUserScroll={onUserScroll}
          below={edgeBelow}
        >
          {children}
        </ScrollScreen>
        </View>
      ) : collapsible ? (
        <Animated.ScrollView
          ref={scrollRef}
          testID="calendar-scroll"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          automaticallyAdjustsScrollIndicatorInsets={false}
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={(_, height) => setContentHeight(height)}
          onScroll={handleScroll}
          onScrollBeginDrag={onUserScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingBottom: 24 + dockInset,
            minHeight: viewportHeight + collapseRange,
          }}
          style={{ flex: 1 }}
        >
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            style={headerSpace}
          />
          {children}
        </Animated.ScrollView>
      ) : null}
      {collapsible && !sticky && (
        <Animated.View
          pointerEvents="none"
          testID="scroll-indicator"
          style={[
            { position: "absolute", top: 0, right: 3, width: 3, height: SCROLL_THUMB, borderRadius: 1.5, backgroundColor: c.muted, zIndex: 3 },
            indicatorStyle,
          ]}
        />
      )}
      <View style={{ flex: collapsible || pinned ? 0 : 1 }}>
      {collapsible || pinned ? null : scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={onUserScroll}
          onScroll={Platform.OS === "web" ? onUserScroll : undefined}
          scrollEventThrottle={onUserScroll ? 32 : undefined}
          contentContainerStyle={{ paddingBottom: 24 + dockInset }}
          style={{ flex: 1 }}
        >
          {desktop ? <DesktopColumn top={<>{bar}{headerChildren}</>}>{children}</DesktopColumn> : children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, paddingBottom: dockInset }}>
          {desktop ? <DesktopColumn top={<>{bar}{headerChildren}</>}>{children}</DesktopColumn> : children}
        </View>
      )}
      </View>
      {collapsible && !sticky && (
        <GestureDetector gesture={headerPan} touchAction="none">
        <View
          collapsable={false}
          pointerEvents="box-none"
          style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 2 }}
        >
          {header}
        </View>
        </GestureDetector>
      )}
      {floating && !desktop && (
        <View
          {...({ dataSet: { floating: "" } } as object)}
          pointerEvents="box-none"
          style={{ position: "absolute", right: 20, bottom: floatBottom, zIndex: 4 }}
        >
          {floating}
        </View>
      )}
      {footer && desktop && (
        // Like WhatsApp's composer: one bar along the bottom of the pane.
        <View style={{ paddingVertical: 12, paddingHorizontal: 20, borderTopWidth: 1, borderColor: d.line, backgroundColor: d.rail }}>
          <View style={{ width: "100%", maxWidth: desktopFooter, alignSelf: "flex-end" }}>{footer}</View>
        </View>
      )}
      {footer && !desktop && (
        <View
          style={{
            paddingHorizontal: 20,
            paddingTop: 10,
            paddingBottom: Math.max(bottom, 12),
            borderTopWidth: 1,
            borderColor: c.line,
            backgroundColor: c.bg,
          }}
        >
          {black ? (
            <EntranceSection delay={235}>{footer}</EntranceSection>
          ) : (
            footer
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
  return entrance ? (
    <ScreenEntrance focused={onDisplay}>{screen}</ScreenEntrance>
  ) : (
    screen
  );
}

export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const c = usePalette();
  return (
    <MotionSheet
      visible={visible}
      onClose={onClose}
      header={
        <View style={[space.between, { marginBottom: 14 }]}>
          <T size={21} weight="700" color={c.ink} style={{ flex: 1 }}>
            {title}
          </T>
          <IconButton
            icon={X}
            size={44}
            label="Cerrar"
            color={c.ink}
            onPress={onClose}
          />
        </View>
      }
    >
      {children}
    </MotionSheet>
  );
}
export function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const c = usePalette();
  return (
    <SelectMenu
      label={label}
      value={value}
      options={options}
      onChange={onChange}
    >
      <View
        style={[
          space.between,
          {
            backgroundColor: c.field,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: 11,
            minHeight: 56,
            paddingHorizontal: 14,
            paddingVertical: 8,
          },
        ]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <T size={11} color={c.muted}>
            {label}
          </T>
          <T size={14} weight="600" color={value ? undefined : c.muted}>
            {value || "Elegir"}
          </T>
        </View>
        <ChevronDown size={16} color={c.muted} />
      </View>
    </SelectMenu>
  );
}
type Notice = {
  title: string;
  message: string;
  action?: () => void;
  actionTitle?: string;
};
const Feedback = createContext<{
  show: (notice: Notice) => void;
  toast: (text: string) => void;
}>({ show: () => {}, toast: () => {} });
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [toast, setToast] = useState("");
  const c = usePalette();
  const desktop = useDesktopWeb();
  const paneLeft = usePaneLeft();
  const { width: windowWidth } = useWindowDimensions();
  // Desktop: a small message over the column where the click happened.
  const [inList, setInList] = useState(false);
  const showToast = (text: string) => {
    setInList(lastPointerX.get() < paneLeft);
    setToast(text);
  };
  const toastSide = inList ? { left: RAIL_WIDTH, right: windowWidth - paneLeft } : { left: paneLeft, right: 0 };
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(""), 3000);
    return () => clearTimeout(timeout);
  }, [toast]);
  return (
    <Feedback.Provider value={{ show: setNotice, toast: showToast }}>
      {children}
      {Boolean(toast) && desktop && (
        <View pointerEvents="none" style={{ position: "absolute", bottom: 84, alignItems: "center", ...toastSide }}>
          <View style={{ backgroundColor: c.ink, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, boxShadow: "0px 6px 20px rgba(0,0,0,.18)" }}>
            <T size={13} weight="600" color={c.bg}>{toast}</T>
          </View>
        </View>
      )}
      {Boolean(toast) && !desktop && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: 110,
            left: 20,
            right: 20,
            backgroundColor: c.ink,
            padding: 14,
            borderRadius: 12,
          }}
        >
          <T color={c.bg} style={{ textAlign: "center" }}>
            {toast}
          </T>
        </View>
      )}
      <Sheet
        visible={!!notice}
        title={notice?.title ?? ""}
        onClose={() => setNotice(null)}
      >
        <T>{notice?.message}</T>
        <Button
          title={notice?.actionTitle ?? "Entendido"}
          onPress={() => {
            const action = notice?.action;
            setNotice(null);
            action?.();
          }}
        />
        {notice?.action && (
          <Button secondary title="Cancelar" onPress={() => setNotice(null)} />
        )}
      </Sheet>
    </Feedback.Provider>
  );
}
export const useFeedback = () => useContext(Feedback);
export function useTask() {
  const [busy, setBusy] = useState(false);
  const feedback = useFeedback();
  const running = useRef(false);
  return {
    busy,
    run: async (fn: () => Promise<unknown> | void, success?: string) => {
      if (running.current) return;
      running.current = true;
      setBusy(true);
      try {
        await fn();
        if (success) feedback.toast(success);
      } catch (error) {
        feedback.show({
          title: "Revisa los datos",
          message:
            error instanceof Error
              ? error.message
              : "No se pudo guardar. Vuelve a intentarlo.",
        });
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
  };
}
export function DateField({
  value,
  onChange,
  label = "Fecha de retiro",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const c = usePalette();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setOpen(true)}
        style={[
          space.between,
          {
            flex: 1,
            backgroundColor: c.field,
            borderWidth: 1,
            borderColor: c.line,
            borderRadius: 11,
            padding: 12,
          },
        ]}
      >
        <View style={{ gap: 4 }}>
          <T size={11} color={c.muted}>
            {label}
          </T>
          <T size={14} weight="600">
            {value.split("-").reverse().join("/")}
          </T>
        </View>
        <CalendarDays size={16} color={c.muted} />
      </Pressable>
      <CalendarPicker
        visible={open}
        title={label}
        value={value}
        onClose={() => setOpen(false)}
        onChange={onChange}
      />
    </>
  );
}

export function CalendarPicker({
  visible,
  title,
  value,
  onClose,
  onChange,
}: {
  visible: boolean;
  title: string;
  value: string;
  onClose: () => void;
  onChange: (value: string) => void;
}) {
  const [viewMonth, setViewMonth] = useState<string | null>(null);
  const month = viewMonth ?? value.slice(0, 7);
  const c = usePalette();
  const desk = useDesk();
  // Desktop web: the chosen day is ink, never blue.
  const desktop = useDesktopWeb();
  const pick = desktop ? desk.strong : c.action;
  const onPick = desktop ? desk.onStrong : "#fff";
  const first = `${month}-01`;
  const firstDay = new Date(`${first}T12:00:00`).getDay();
  const offset = firstDay === 0 ? 6 : firstDay - 1;
  const count = new Date(
    Number(month.slice(0, 4)),
    Number(month.slice(5)),
    0,
  ).getDate();
  const close = () => {
    setViewMonth(null);
    onClose();
  };
  return (
    <Sheet visible={visible} title={title} onClose={close}>
      <View style={space.between}>
        <IconButton
          icon={ChevronLeft}
          label="Mes anterior"
          onPress={() => setViewMonth(shiftDate(first, -1).slice(0, 7))}
        />
        <T size={18} weight="600">
          {new Date(`${first}T12:00:00`).toLocaleDateString("es-SV", {
            month: "long",
            year: "numeric",
          })}
        </T>
        <IconButton
          icon={ChevronRight}
          label="Mes siguiente"
          onPress={() => setViewMonth(shiftDate(first, 32).slice(0, 7))}
        />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {Array.from({ length: offset + count }, (_, i) => {
          const day = i - offset + 1;
          const d = `${month}-${String(day).padStart(2, "0")}`;
          return (
            <Pressable
              key={i}
              disabled={day < 1}
              accessibilityRole="button"
              accessibilityLabel={`Elegir ${d}`}
              onPress={() => {
                onChange(d);
                close();
              }}
              style={{
                width: "14.285%",
                height: 44,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 22,
                backgroundColor: value === d ? pick : "transparent",
              }}
            >
              <T color={value === d ? onPick : c.ink}>{day > 0 ? day : ""}</T>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
