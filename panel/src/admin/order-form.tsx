// The form of an order on the phone (Forma, "HAKI · Formulario claro"): its
// garments at the top and a sheet over them, which goes down with the finger
// to show them all. The same one takes a new order and changes a saved one.
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  MapPin,
  UserRound,
  Wallet,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from "@/admin/icons";
import { router } from "expo-router";
import {
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  FadeInDown,
  FadeOutDown,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DestinationField } from "./destination-field";
import { goHome } from "./desktop/desk";
import { useDesktopWeb } from "./desktop/use-desktop";
import { LiquidSwitch } from "./liquid-switch";
import { useFormKeyboard } from "./form-keyboard";
import {
  blacklistMatches,
  c807Commission,
  C807_BASE,
  CARRIERS,
  CHANNELS,
  NOTES_MAX,
  draftCodeError,
  draftFreeShipping,
  draftFromOrder,
  draftPercent,
  holdsSale,
  localDate,
  money,
  mostStockFirst,
  priceDraft,
  priceOrderEdit,
  salePrice,
  shiftDate,
  validateDraft,
  type Draft,
  type Order,
  type Product,
  type Size,
  garmentName,
} from "./model";
import { MotionPressable as Pressable, sheetSpring, useMotion } from "./motion";
import { MotionSheet, withinScreen } from "./motion-sheet";
import {
  cartOf,
  EXTRA,
  keyOf,
  layer,
  PAID,
  Round,
  units,
  useCart,
  SizeAndCount,
  useGarmentPanel,
  useLook,
  type Cart,
  type Line,
} from "./order-parts";
import { c807Note, DraftPackagePhoto, ReturnedItemsPicker } from "./orders";
import { goBack } from "./page-stack";
import { statusAppearance } from "./sales";
import { SelectMenu } from "./select-menu";
import { useAdmin, useDraft, usePalette } from "./store";
import { SwipeStrip, useStripTap } from "./swipe-strip";
import {
  CalendarPicker,
  Photo,
  Screen,
  SearchField,
  Sheet,
  space,
  T,
  useTask,
} from "./ui";

/** The computer: its list of garments, beside the form, takes the finger. */
function focusGarmentSearch() {
  if (typeof document === "undefined") return;
  const field = document.querySelector<HTMLInputElement>(
    'input[placeholder="Buscar por nombre o código"]',
  );
  field?.focus();
}

/** Where the garments start under the buttons, the room of each, where the
 * sheet rests, and the room of the button after the last garment (pt). */
const TOP = 11;
const LINE = 80;
const REST = 96;
const ADD = 60;
/** The part of the sheet with its handle (pt). */
const GRIP = 24;
/** What the sheet uncovers comes in over this much of it (pt). */
const UNCOVERED = { from: 20, over: 36 };
/** The phone app makes room for the keyboard itself, on the web it only comes
 * over the page (form-keyboard.web.ts). */
const isWeb = Platform.OS === "web";

/** The letters of WhatsApp's own fields (Mario's capture, 17/12): the
 * phone's system font, regular weight. */
const WHATSAPP_FONT =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, system-ui, sans-serif';

/** Web: a press inside a field does not take the focus from it. */
const keepFocus = {
  onMouseDown: (event: { preventDefault(): void }) => event.preventDefault(),
} as object;

const shortMonths = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
function pickupLabel(date: string) {
  const today = localDate();
  if (date === today) return "Hoy";
  if (date === shiftDate(today, 1)) return "Mañana";
  const [, month, day] = date.split("-");
  return `${Number(day)} ${shortMonths[Number(month) - 1]}`;
}

/** The colours of the form, light and dark. */
function useFormLook() {
  const look = useLook();
  const c = usePalette();
  return {
    ...look,
    page: c.dark ? c.bg : "#F4F4F4",
    card: c.dark ? look.card : "#F4F4F4",
    // Read at length, over two backgrounds: a little stronger than elsewhere.
    muted: c.dark ? look.muted : "#636363",
    faint: c.dark ? look.faint : "#7F7F7F",
    soft: c.dark ? "#292929" : "#FFFFFF",
    // What a field says while empty, as iOS (WhatsApp's own contact form).
    hint: c.dark ? "#6E6E73" : "#C4C4C7",
    line: c.dark ? "#414141" : "#E7E7E7",
    button: c.dark ? "#3E3E3E" : "#E7E7E7",
    active: c.dark ? "#94BAFF" : "#235CB2",
    add: c.dark ? "#61DE96" : "#078343",
    settled: c.dark ? "#85DEAC" : "#13734C",
    clear: c.dark ? "#707070" : "#ACACAC",
  };
}

/** A pull of the sheet, from wherever it starts. */
function useSheetPull({
  enabled,
  shift,
  pulled,
  max,
  open,
  onOpen,
}: {
  enabled: boolean;
  /** How far down it is (pt). */
  shift: SharedValue<number>;
  /** The press that ends a pull is not a tap. */
  pulled: SharedValue<boolean>;
  max: number;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const { animate } = useMotion();
  const start = useSharedValue(0);
  const release = () => {
    setTimeout(() => pulled.set(false), 80);
  };
  return usePanGesture({
    enabled,
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    shouldCancelWhenOutside: false,
    onActivate: () => {
      pulled.set(true);
      // As it is right now, wherever it was going.
      cancelAnimation(shift);
      start.set(shift.get());
    },
    onUpdate: ({ translationY }) => {
      if (!pulled.get()) return;
      const raw = start.get() + translationY;
      shift.set(
        raw < 0 ? raw * 0.15 : raw > max ? max + (raw - max) * 0.15 : raw,
      );
    },
    onDeactivate: ({ velocityY, canceled }) => {
      // A touch that trembles is not a pull, however fast.
      const moved = Math.abs(shift.get() - start.get()) > 14;
      const down =
        canceled || !moved
          ? open
          : velocityY > 450 || (velocityY > -450 && shift.get() > max / 2);
      const to = down ? max : 0;
      shift.set(
        animate ? withSpring(to, { ...sheetSpring, velocity: velocityY }) : to,
      );
      runOnJS(onOpen)(down);
    },
    onFinalize: () => {
      runOnJS(release)();
    },
  });
}

function OrderForm({
  draft,
  update,
  cart,
  panel,
  subtotal,
  shipping,
  commission,
  freeShipping = false,
  problem = "",
  busy,
  backLabel,
  menu,
  discounts = false,
  charges = true,
  saved = false,
  children,
  onBack,
  onAdd,
  onSave,
}: {
  draft: Draft;
  update: (field: Partial<Draft>) => void;
  cart: Cart;
  panel: ReturnType<typeof useGarmentPanel>;
  subtotal: number;
  shipping: number;
  commission: number;
  /** A code pays for it. */
  freeShipping?: boolean;
  /** Why it cannot be priced. */
  problem?: string;
  busy: boolean;
  backLabel: string;
  menu: Record<string, () => void>;
  /** It takes a discount code. */
  discounts?: boolean;
  /** Whether it is paid can be changed. */
  charges?: boolean;
  /** An order that already exists. */
  saved?: boolean;
  /** At the end of the sheet. */
  children?: ReactNode;
  onBack: () => void;
  onAdd: () => void;
  onSave: () => void;
}) {
  const { state } = useAdmin();
  const c = usePalette();
  const look = useFormLook();
  const { animate } = useMotion();
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState(false);
  const [writing, setWriting] = useState<"name" | "destination" | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  // Mario (17/12): notes, the creator code and the discount wait folded
  // under Cobro, unless the order already has one of them.
  const [extras, setExtras] = useState(
    () => !!(draft.notes?.trim() || draft.discountCode || draft.discountPercent),
  );
  // Mario (17/12): only the total, until it is touched or pulled up.
  const [summary, setSummary] = useState(false);
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState(0);
  const [foot, setFoot] = useState(100);
  const [content, setContent] = useState(0);
  const fields = useRef<ComponentRef<typeof ScrollView>>(null);
  useFormKeyboard(fields, foot);
  const strip = useSharedValue("");
  const shift = useSharedValue(0);
  const pulled = useSharedValue(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setEditing(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setEditing(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // Down, the sheet leaves every garment in sight, or as many as fit.
  const list = TOP + Math.max(1, cart.lines.length) * LINE + ADD;
  const max = Math.max(
    40,
    Math.min(list - REST, (room || 700) - REST - foot - 70),
  );
  const seen = room - REST - foot;
  // All of it in sight: nothing scrolls, so it can be pulled from anywhere.
  const fits = !editing && content > 0 && content <= seen + 1;
  const common = { shift, pulled, max, open, onOpen: setOpen };
  const overGarments = useSheetPull({
    ...common,
    enabled: !editing && (!open || list <= REST + max),
  });
  const overHandle = useSheetPull({ ...common, enabled: !editing && !fits && !open });
  const overSheet = useSheetPull({ ...common, enabled: !editing && (fits || open) });
  const rest = (down: boolean) => {
    setOpen(down);
    shift.set(animate ? withSpring(down ? max : 0, sheetSpring) : down ? max : 0);
  };
  // One garment more or less: it goes with them.
  useEffect(() => {
    if (open) shift.set(animate ? withSpring(max, sheetSpring) : max);
  }, [animate, max, open, shift]);
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: shift.get() }],
  }));
  const less = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, 1 - shift.get() / (max * 0.4))),
  }));
  /** A tap, unless it only ended a pull. */
  const tap = (then: () => void) => () => {
    if (!pulled.get()) then();
  };
  const focus = {
    onFocus: () => {
      setEditing(true);
      // Writing needs all of it.
      if (open) rest(false);
    },
    onBlur: () => setEditing(false),
  };
  const c807 = draft.carrier === "C807";
  const paid = draft.payment === "En caja";
  const percent = draftPercent(draft);
  // Mario (17/12): grey until the order has its garments, the name, where it
  // goes, its origin and shipping, the charge and the pickup date.
  const ready =
    cart.lines.length > 0 &&
    !!draft.customer.trim() &&
    !!draft.destination.trim() &&
    !!draft.channel &&
    !!draft.carrier &&
    !!draft.payment &&
    !!draft.pickupDate;
  // What an order already saved was charged is not decided again.
  const note = saved
    ? ""
    : c807Note(draft.payment, subtotal + shipping, commission);
  const red = statusAppearance["No retirado"];
  // Only when BOTH the name and the destination match someone blacklisted.
  const flagged = blacklistMatches(state, draft.customer, draft.destination);
  const label = (text: string) => (
    <T size={12} weight="500" color={look.muted}>
      {text}
    </T>
  );
  const row = (name: string, value: string, strong = false) => (
    <View style={[space.between, { minHeight: 28 }]}>
      <T size={13} weight="500" color={look.muted}>
        {name}
      </T>
      <T size={13} weight={strong ? "700" : "600"} color={look.ink}>
        {value}
      </T>
    </View>
  );
  const lineStyle: ViewStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: look.line,
  };
  const fieldFocus = (key: "name" | "destination") => ({
    onFocus: () => {
      setWriting(key);
      focus.onFocus();
    },
    onBlur: () => {
      setWriting(null);
      focus.onBlur();
    },
  });
  const block: ViewStyle = {
    backgroundColor: look.soft,
    borderRadius: 17,
    paddingHorizontal: 14,
    marginBottom: 9,
  };
  const selector = (title: string, value: string, prompt: string) => (
    <View style={[space.row, { minHeight: 48, gap: 10, paddingVertical: 6 }]}>
      <T size={15} weight="600">{title}</T>
      <View style={{ flex: 1, alignItems: "flex-end" }}>
        <T size={14} lines={2} color={value ? look.ink : look.muted} style={{ textAlign: "right" }}>
          {value || prompt}
        </T>
      </View>
      <ChevronDown size={16} color={look.muted} />
    </View>
  );
  const extrasLabel = extras
    ? "Ocultar notas y descuentos"
    : [
        draft.notes?.trim() && "Notas",
        discounts && draft.discountCode && `Código ${draft.discountCode}`,
        percent > 0 && `Descuento ${percent} %`,
      ]
        .filter(Boolean)
        .join(" · ") || "Notas, código y descuento";
  // Pulled up, the summary; down, only the total.
  const summaryPull = usePanGesture({
    activeOffsetY: [-10, 10],
    failOffsetX: [-20, 20],
    onDeactivate: ({ translationY, velocityY }) => {
      if (translationY < -20 || velocityY < -400) runOnJS(setSummary)(true);
      else if (translationY > 20 || velocityY > 400) runOnJS(setSummary)(false);
    },
  });
  const delivery = (v: string) => v === "Pedidos Express"
    ? "Encomienda · Pedidos Express"
    : v === "C807" ? "Domicilio · C807 Express" : v;
  return (
    <View style={[{ flex: 1 }, withinScreen]}>
      <FormFrame
        background={look.page}
        header={
          <View style={[space.between, { paddingTop: 8 }]}>
            <Round
              icon={ChevronLeft}
              label={backLabel}
              side="left"
              onPress={onBack}
            />
            <SelectMenu
              actions
              label="Opciones del pedido"
              value=""
              options={Object.keys(menu)}
              onChange={(option) => menu[option]?.()}
            >
              <Ellipsis size={25} strokeWidth={3} color={c.ink} />
            </SelectMenu>
          </View>
        }
      >
        <View
          style={{ flex: 1 }}
          onLayout={(e) => setRoom(e.nativeEvent.layout.height)}
        >
          <GestureDetector
            gesture={overGarments}
            touchAction={open && list > REST + max ? "pan-y" : "none"}
          >
            <View style={StyleSheet.absoluteFill}>
              <ScrollView
                scrollEnabled={open && list > REST + max}
                showsVerticalScrollIndicator={false}
                bounces={false}
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => strip.set("")}
                style={{ height: REST + max, flexGrow: 0 }}
                contentContainerStyle={{ paddingTop: TOP }}
              >
                {cart.lines.map((line, index) => (
                  <Uncovered
                    key={keyOf(line)}
                    top={index ? TOP + index * LINE : -REST}
                    shift={shift}
                    shown={!index || open}
                  >
                    <SwipeStrip
                      id={keyOf(line)}
                      open={strip}
                      label="Eliminar"
                      accessibilityLabel={`Eliminar ${cart.name(line)} talla ${line.size}`}
                      icon={Trash2}
                      tucked={false}
                      fill={look.remove}
                      ink={look.ink}
                      onAction={() => cart.remove(line)}
                    >
                      <OrderLine
                        line={line}
                        cart={cart}
                        onPress={tap(() => panel.edit(line))}
                        badge={
                          !index && cart.lines.length > 1 ? (
                            <Animated.View
                              style={less}
                              pointerEvents={open ? "none" : "auto"}
                            >
                              <Pressable
                                motionDisabled
                                accessibilityRole="button"
                                accessibilityLabel={`Ver las ${cart.lines.length} prendas`}
                                hitSlop={12}
                                onPress={tap(() => rest(true))}
                                style={{
                                  height: 22,
                                  borderRadius: 11,
                                  paddingHorizontal: 9,
                                  justifyContent: "center",
                                  backgroundColor: look.button,
                                }}
                              >
                                <T size={12} weight="600" color={look.ink}>
                                  {`+${cart.lines.length - 1} más`}
                                </T>
                              </Pressable>
                            </Animated.View>
                          ) : null
                        }
                      />
                    </SwipeStrip>
                  </Uncovered>
                ))}
                {cart.lines.length ? (
                  <Uncovered
                    top={Math.min(TOP + cart.lines.length * LINE, REST + max - 60)}
                    shift={shift}
                    shown={open}
                    style={{ height: ADD, paddingHorizontal: 24 }}
                  >
                    <AddGarment onPress={tap(onAdd)} />
                  </Uncovered>
                ) : (
                  <View style={{ paddingHorizontal: 24, paddingTop: 14 }}>
                    <AddGarment onPress={tap(onAdd)} />
                  </View>
                )}
              </ScrollView>
            </View>
          </GestureDetector>

          <GestureDetector
            gesture={overSheet}
            touchAction={fits || open ? "none" : "pan-y"}
          >
            <Animated.View
              testID="order-form-sheet"
              style={[
                {
                  position: "absolute",
                  top: REST,
                  left: 0,
                  right: 0,
                  bottom: -EXTRA,
                  borderTopLeftRadius: 28,
                  borderTopRightRadius: 28,
                  borderCurve: "continuous",
                  backgroundColor: look.card,
                },
                layer,
                sheet,
              ]}
            >
              <GestureDetector gesture={overHandle} touchAction="none">
                <View
                  accessible
                  accessibilityRole="adjustable"
                  accessibilityLabel="Prendas del pedido"
                  accessibilityHint="Desliza hacia abajo para verlas todas."
                  accessibilityActions={[
                    { name: "increment", label: "Ver las prendas" },
                    { name: "decrement", label: "Ver los datos" },
                  ]}
                  onAccessibilityAction={(e) =>
                    rest(e.nativeEvent.actionName === "increment")
                  }
                  style={{ height: GRIP, paddingTop: 8, alignItems: "center" }}
                >
                  <View
                    style={{
                      width: 42,
                      height: 4,
                      borderRadius: 2,
                      backgroundColor: look.line,
                    }}
                  />
                </View>
              </GestureDetector>
              <ScrollView
                ref={fields}
                scrollEnabled={!fits && !open}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                bounces={false}
                style={{
                  flex: 1,
                  marginBottom: EXTRA + (editing && !isWeb ? 0 : foot),
                }}
                contentContainerStyle={{
                  flexGrow: 1,
                  // Room to read what the keyboard leaves in sight.
                  paddingBottom: editing && !isWeb ? 320 : 0,
                }}
              >
                <View
                  onLayout={(e) => setContent(e.nativeEvent.layout.height + GRIP)}
                  style={{ paddingHorizontal: 16, minHeight: room ? seen - GRIP : 0 }}
                >
                  <View style={block}>
                  <View style={[lineStyle, { minHeight: 46, borderBottomColor: writing === "name" ? look.active : look.line }]}>
                    <UserRound size={20} color={writing === "name" ? look.active : look.muted} strokeWidth={1.7} />
                    <View style={{ flex: 1 }}>
                      <TextInput
                        accessibilityLabel="Nombre del cliente"
                        placeholder="Nombre"
                        placeholderTextColor={look.hint}
                        value={draft.customer}
                        onChangeText={(customer) => update({ customer })}
                        autoCapitalize="words"
                        autoCorrect={false}
                        returnKeyType="done"
                        {...fieldFocus("name")}
                        style={{
                          height: 44,
                          padding: 0,
                          fontFamily: WHATSAPP_FONT,
                          fontSize: 17,
                          fontWeight: "400",
                          color: look.ink,
                        }}
                      />
                    </View>
                    {!!draft.customer && (
                      <View {...keepFocus}>
                        <Pressable
                          motionDisabled
                          accessibilityRole="button"
                          accessibilityLabel="Borrar el nombre"
                          onPress={tap(() => update({ customer: "" }))}
                          style={{
                            width: 44,
                            height: 44,
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <View
                            style={{
                              width: 20,
                              height: 20,
                              borderRadius: 10,
                              backgroundColor: look.clear,
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <X size={12} color={look.soft} strokeWidth={3} />
                          </View>
                        </Pressable>
                      </View>
                    )}
                  </View>
                  <View style={[lineStyle, { alignItems: "flex-start", paddingVertical: 2, borderBottomColor: writing === "destination" ? look.active : "transparent" }]}>
                    <MapPin size={20} style={{ marginTop: 11 }} color={writing === "destination" ? look.active : look.muted} strokeWidth={1.7} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <DestinationField
                        label="Entrega"
                        hideLabel
                        placeholder="Entrega"
                        accessibilityLabel="Destino"
                        carrier={draft.carrier}
                        value={draft.destination}
                        onChangeText={(destination) => update({ destination })}
                        placeholderTextColor={look.hint}
                        {...fieldFocus("destination")}
                        boxStyle={{
                          borderWidth: 0,
                          borderRadius: 0,
                          backgroundColor: "transparent",
                          paddingHorizontal: 0,
                          paddingVertical: 9,
                          paddingRight: 0,
                        }}
                        // Smaller, the iPhone zooms the page in as it is touched.
                        style={{
                          fontFamily: WHATSAPP_FONT,
                          fontSize: 17,
                          fontWeight: "400",
                          backgroundColor: "transparent",
                        }}
                      />
                    </View>
                  </View>
                  </View>
                  {flagged.length > 0 && (
                    // Discreet: it never blocks saving, sometimes the customer is forgiven.
                    <Pressable
                      testID="blacklist-alert"
                      accessibilityRole="button"
                      accessibilityLabel={`Revisar a ${flagged[0].name} en la lista negra`}
                      onPress={tap(() =>
                        router.push({
                          pathname: "/lista-negra/[id]",
                          params: { id: flagged[0].id },
                        }),
                      )}
                      style={[
                        space.row,
                        {
                          gap: 10,
                          padding: 14,
                          marginTop: 10,
                          borderRadius: 17,
                          backgroundColor: red.bg,
                        },
                      ]}
                    >
                      <ShieldAlert size={18} color={red.color} />
                      <T size={13} color={red.color} style={{ flex: 1 }}>
                        {`Quizá haya que revisar este pedido: ${flagged[0].name} (${flagged[0].destination}) está en tu lista negra · ${flagged[0].reason}.`}
                      </T>
                      <T size={13} weight="700" color={red.color}>
                        Ver
                      </T>
                    </Pressable>
                  )}
                  <View style={block}>
                    <SelectMenu
                      alignEnd
                      label={draft.channel ? `Origen: ${draft.channel}` : "Origen"}
                      value={draft.channel}
                      options={[...CHANNELS]}
                      onChange={(value) => {
                        const channel = CHANNELS.find(item => item === value);
                        if (channel) update({ channel });
                      }}
                    >
                      {selector("Origen", draft.channel, "Elegir canal")}
                    </SelectMenu>
                    <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: look.line }} />
                    <SelectMenu
                      alignEnd
                      label={draft.carrier ? `Envío: ${delivery(draft.carrier)}` : "Método de envío"}
                      value={delivery(draft.carrier)}
                      options={CARRIERS.map(delivery)}
                      onChange={(value) => {
                        const carrier = CARRIERS.find(item => delivery(item) === value);
                        if (carrier) update(carrier === "C807" && !c807
                          ? { carrier, shipping: (C807_BASE / 100).toFixed(2) }
                          : { carrier });
                      }}
                    >
                      {selector("Envío", delivery(draft.carrier), "Elegir método")}
                    </SelectMenu>
                  </View>
                  <View style={block}>
                  <Pressable
                    motionKind="card"
                    accessibilityRole="button"
                    accessibilityLabel={`Fecha de retiro: ${pickupLabel(draft.pickupDate)}`}
                    onPress={tap(() => {
                      setPicking(true);
                    })}
                  >
                    <View style={lineStyle}>
                      <CalendarDays size={19} color={look.muted} strokeWidth={1.7} />
                      <T size={14} weight="500">Fecha de retiro</T>
                      <View style={{ flex: 1, alignItems: "flex-end" }}>
                        <T size={14} weight="600" style={{ textAlign: "right" }}>{pickupLabel(draft.pickupDate)}</T>
                      </View>
                      <ChevronRight size={16} color={look.faint} />
                    </View>
                  </Pressable>
                  <View style={lineStyle}>
                    <Wallet size={19} color={look.muted} strokeWidth={1.7} />
                    <T size={14} weight="500" color={look.ink}>Cobro</T>
                    <View style={{ flex: 1 }} />
                    {charges && (
                      <LiquidSwitch
                        label="Cobro"
                        value={paid}
                        on={PAID.on}
                        off={look.off}
                        onChange={(next) =>
                          update({ payment: next ? "En caja" : "Pendiente" })
                        }
                      />
                    )}
                  </View>
                  <Pressable
                    motionKind="card"
                    accessibilityRole="button"
                    accessibilityLabel={extras ? "Ocultar notas y descuentos" : "Mostrar notas y descuentos"}
                    accessibilityState={{ expanded: extras }}
                    onPress={tap(() => setExtras(!extras))}
                    style={[space.row, { minHeight: 46, gap: 12 }]}
                  >
                    <T size={14} weight="500" color={look.muted} style={{ flex: 1 }}>
                      {extrasLabel}
                    </T>
                    {extras ? (
                      <ChevronUp size={16} color={look.faint} />
                    ) : (
                      <ChevronDown size={16} color={look.faint} />
                    )}
                  </Pressable>
                  </View>
                  {extras && (
                  <View style={block}>
                  <View style={discounts || !draft.exchangeOf ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: look.line } : null}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={draft.notes?.trim() ? "Editar notas" : "Añadir notas"}
                      accessibilityState={{ expanded: notesOpen }}
                      onPress={tap(() => {
                        setNotesOpen(!notesOpen);
                      })}
                      style={[space.row, { minHeight: 48, gap: 10 }]}
                    >
                      <ExpandMark expanded={notesOpen} />
                      <T size={15} weight="600">{draft.notes?.trim() ? "Notas" : "Añadir notas"}</T>
                      {!notesOpen && !!draft.notes?.trim() && (
                        <T size={14} lines={1} color={look.muted} style={{ flex: 1, textAlign: "right" }}>
                          {draft.notes.trim().replace(/\s+/g, " ")}
                        </T>
                      )}
                    </Pressable>
                    {notesOpen && (
                      <TextInput
                        {...focus}
                        autoFocus
                        multiline
                        maxLength={NOTES_MAX}
                        accessibilityLabel="Notas del pedido"
                        placeholder="Escribe una nota sobre el pedido"
                        placeholderTextColor={look.muted}
                        value={draft.notes ?? ""}
                        onChangeText={(notes) => update({ notes })}
                        style={{
                          borderWidth: 1, borderColor: look.line, height: 92, marginBottom: 10, padding: 12, borderRadius: 12,
                          fontFamily: "DM Sans", fontSize: 16, textAlignVertical: "top",
                          backgroundColor: look.soft, color: look.ink,
                        }}
                      />
                    )}
                  </View>
                  {discounts && (
                    <DiscountField
                      value={draft.discountCode ?? ""}
                      onChange={(discountCode) => update({ discountCode })}
                      focus={focus}
                      tap={tap}
                    />
                  )}
                  {!draft.exchangeOf && (
                    <PercentField
                      value={draft.discountPercent ?? ""}
                      onChange={(discountPercent) => update({ discountPercent })}
                      focus={focus}
                      tap={tap}
                    />
                  )}
                  </View>
                  )}
                  <View style={{ flexGrow: 1, minHeight: 12 }} />
                  {children && (
                    <View style={{ gap: 12, paddingTop: 12, paddingBottom: 12 }}>
                      {children}
                    </View>
                  )}
                </View>
              </ScrollView>
            </Animated.View>
          </GestureDetector>

          {/* On the web the keyboard covers it, and leaves it as it was. */}
          {(isWeb || !editing) && (
            <View
              testID="order-form-foot"
              onLayout={(e) => setFoot(e.nativeEvent.layout.height)}
              style={[
                {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: look.card,
                  paddingHorizontal: 24,
                  paddingTop: 10,
                  paddingBottom: Math.max(18, insets.bottom + 6),
                },
              ]}
            >
              {isWeb && (
                // What goes under it fades out instead of being cut.
                <View
                  pointerEvents="none"
                  style={
                    {
                      position: "absolute",
                      left: 0,
                      right: 0,
                      top: -18,
                      height: 18,
                      backgroundImage: `linear-gradient(to top, ${look.card}, color-mix(in srgb, ${look.card} 55%, transparent) 50%, color-mix(in srgb, ${look.card} 0%, transparent))`,
                    } as object
                  }
                />
              )}
              {summary && (
                <Animated.View
                  entering={animate ? FadeInDown.duration(200) : undefined}
                  exiting={animate ? FadeOutDown.duration(140) : undefined}
                  style={{
                    marginHorizontal: -8,
                    marginBottom: 12,
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 17,
                    backgroundColor: look.soft,
                  }}
                >
                    {percent > 0 && cart.total > subtotal ? (
                    <>
                      {row("Prendas", money(cart.total))}
                      {row(`Descuento ${percent} %`, `−${money(cart.total - subtotal)}`)}
                    </>
                  ) : (
                    row("Prendas", money(subtotal))
                  )}
                  {freeShipping ? (
                    row("Envío gratis (código)", money(0))
                  ) : (
                    <View style={[space.between, { minHeight: 28 }]}>
                      <T size={13} weight="500" color={look.muted}>
                        {c807 ? "Envío C807" : "Envío"}
                      </T>
                      {/* Written at 16, as the iPhone wants, shown at 13. */}
                      <TextInput
                        accessibilityLabel={c807 ? "Envío C807" : "Envío"}
                        value={`$${draft.shipping}`}
                        onChangeText={(v) =>
                          update({ shipping: v.replace(/\$/g, "") })
                        }
                        keyboardType="decimal-pad"
                        inputMode="decimal"
                        maxLength={8}
                        {...focus}
                        style={
                          {
                            width: 84,
                            backgroundColor: look.soft,
                            borderRadius: 10,
                            height: 40,
                            marginVertical: -3,
                            paddingHorizontal: 10,
                            textAlign: "right",
                            fontFamily: "DM Sans",
                            fontSize: 16,
                            fontWeight: "600",
                            color: look.ink,
                            transform: [{ scale: 13 / 16 }],
                            transformOrigin: "right center",
                          } as object
                        }
                      />
                    </View>
                  )}
                  {c807 &&
                    row(
                      paid && !commission
                        ? "Comisión C807 (ya cobrado)"
                        : "Comisión C807 (se resta)",
                      `−${money(commission)}`,
                    )}
                  {c807 &&
                    row("Recibes", money(subtotal + shipping - commission), true)}
                  {c807 && !!note && (
                    <T size={12} color={look.muted} style={{ paddingVertical: 6 }}>
                      {note}
                    </T>
                  )}
                </Animated.View>
              )}
              {!!problem && (
                <T size={12} color={red.color} style={{ paddingBottom: 8 }}>
                  {problem}
                </T>
              )}
              <View style={space.between}>
              <GestureDetector gesture={summaryPull} touchAction="none">
              <View>
              <Pressable
                motionDisabled
                accessibilityRole="button"
                accessibilityLabel={`Total ${money(subtotal + shipping)}. ${summary ? "Ocultar" : "Ver"} el resumen`}
                accessibilityState={{ expanded: summary }}
                hitSlop={10}
                onPress={() => setSummary(!summary)}
                style={{ gap: 2 }}
              >
                <View style={[space.row, { gap: 4 }]}>
                  {label("Total")}
                  {summary ? (
                    <ChevronDown size={14} color={look.muted} strokeWidth={2.2} />
                  ) : (
                    <ChevronUp size={14} color={look.muted} strokeWidth={2.2} />
                  )}
                </View>
                <T
                  size={27}
                  weight="700"
                  color={look.ink}
                  style={{ letterSpacing: -0.6 }}
                >
                  {money(subtotal + shipping)}
                </T>
              </Pressable>
              </View>
              </GestureDetector>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Guardar pedido"
                accessibilityState={{ disabled: busy || !ready, busy }}
                disabled={busy || !ready}
                onPress={onSave}
                style={{
                  width: 184,
                  height: 55,
                  borderRadius: 27.5,
                  backgroundColor: ready ? look.strong : look.button,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {busy ? (
                  <ActivityIndicator color={look.onStrong} />
                ) : (
                  <T size={15} weight="700" color={ready ? look.onStrong : look.faint}>
                    Guardar
                  </T>
                )}
              </Pressable>
              </View>
            </View>
          )}
        </View>
      </FormFrame>
      <CalendarPicker
        visible={picking}
        title="Fecha de retiro"
        value={draft.pickupDate}
        onClose={() => setPicking(false)}
        onChange={(pickupDate) => update({ pickupDate })}
      />
      <MotionSheet
        visible={panel.visible}
        veil={look.veil}
        onClose={panel.close}
        header={panel.header}
      >
        {panel.body}
      </MotionSheet>
    </View>
  );
}

/** The phone's screen; on the computer, the detail pane, with the form in a
 * column as wide as a phone's, more or less. */
function FormFrame({
  background,
  header,
  children,
}: {
  background: string;
  header: ReactNode;
  children: ReactNode;
}) {
  const desktop = useDesktopWeb();
  if (!desktop)
    return (
      <Screen
        scroll={false}
        background={background}
        headerStyle={{ paddingHorizontal: 20, paddingBottom: 10 }}
        headerChildren={header}
      >
        {children}
      </Screen>
    );
  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <View
        style={{
          width: "100%",
          maxWidth: 640,
          alignSelf: "center",
          flex: 1,
        }}
      >
        <View style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 10 }}>
          {header}
        </View>
        {children}
      </View>
    </View>
  );
}

/** Something under the sheet, which comes in as the sheet uncovers it: it is
 * never seen cut by its edge. */
function Uncovered({
  top,
  shift,
  shown,
  style,
  children,
}: {
  /** Where it starts (pt). */
  top: number;
  shift: SharedValue<number>;
  shown: boolean;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const seen = useAnimatedStyle(() => {
    const t =
      (REST + shift.get() - top - UNCOVERED.from) / UNCOVERED.over;
    const part = t < 0 ? 0 : t > 1 ? 1 : t;
    return {
      opacity: part,
      transform: [{ scale: 0.97 + 0.03 * part }],
    };
  });
  return (
    <Animated.View
      style={[style, seen]}
      pointerEvents={shown ? "auto" : "none"}
      aria-hidden={!shown}
    >
      {children}
    </Animated.View>
  );
}

function AddGarment({ onPress }: { onPress: () => void }) {
  const look = useFormLook();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Añadir otra prenda"
      onPress={onPress}
      style={{
        height: 44,
        borderRadius: 22,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: look.button,
      }}
    >
      <Plus size={17} color={look.add} strokeWidth={2} />
      <T size={14} weight="600" color={look.ink}>
        Añadir otra prenda
      </T>
    </Pressable>
  );
}

function ExpandMark({ expanded }: { expanded: boolean }) {
  const c = usePalette();
  return (
    <View
      accessible={false}
      style={{
        width: 20, height: 20, borderRadius: 10,
        alignItems: "center", justifyContent: "center",
        backgroundColor: c.dark ? "#168555" : "#078343",
      }}
    >
      {expanded ? (
        <View style={{ width: 10, height: 2, borderRadius: 1, backgroundColor: "#fff" }} />
      ) : (
        <Plus size={14} color="#fff" strokeWidth={3} />
      )}
    </View>
  );
}

/** A code is written, and then applied. */
function DiscountField({
  value,
  onChange,
  focus,
  tap,
}: {
  value: string;
  onChange: (code: string) => void;
  focus: { onFocus: () => void; onBlur: () => void };
  tap: (then: () => void) => () => void;
}) {
  const { state } = useAdmin();
  const look = useFormLook();
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState(value);
  // Written from elsewhere (a pasted quote): that is the one.
  const [known, setKnown] = useState(value);
  if (known !== value) {
    setKnown(value);
    setText(value);
  }
  const error = draftCodeError(state, value);
  const applied = !!value && text === value && !error;
  const shown = expanded || !!error;
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: look.line }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Código de creador"
        accessibilityState={{ expanded: shown }}
        onPress={tap(() => {
          if (shown) onChange(text);
          setExpanded(!shown);
        })}
        style={[space.row, { minHeight: 48, gap: 10 }]}
      >
        <ExpandMark expanded={shown} />
        <T size={15} weight="600">Código de creador</T>
        {!!value && !shown && <T size={14} color={look.settled} lines={1} style={{ flex: 1, textAlign: "right" }}>{value}</T>}
      </Pressable>
      {shown && (
      <View
        style={{
          marginBottom: 10,
          borderWidth: 1, borderColor: look.line,
          marginLeft: 29,
          height: 44,
          borderRadius: 12,
          borderCurve: "continuous",
          backgroundColor: look.soft,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 14,
          paddingRight: 8,
          gap: 10,
        }}
      >
        <TextInput
          autoFocus={expanded}
          accessibilityLabel="Código de creador"
          placeholder="Código"
          placeholderTextColor={look.muted}
          value={text}
          onChangeText={(v) =>
            setText(v.replace(/\s+/g, "").toUpperCase().slice(0, 30))
          }
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={30}
          returnKeyType="done"
          onSubmitEditing={() => onChange(text)}
          onFocus={focus.onFocus}
          onBlur={() => {
            focus.onBlur();
            // Never left out of the order by not having touched the button.
            onChange(text);
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: "100%",
            fontFamily: "DM Sans",
            fontSize: 16,
            fontWeight: "500",
            color: look.ink,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={applied ? "Quitar el código" : "Aplicar el código"}
          disabled={!text}
          hitSlop={7}
          onPress={tap(() => {
            if (applied) setText("");
            onChange(applied ? "" : text);
          })}
          style={{
            width: 80,
            height: 30,
            borderRadius: 9,
            backgroundColor: look.button,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <T size={12} weight="600" color={text ? look.ink : look.muted}>
            {applied ? "Quitar" : "Aplicar"}
          </T>
        </Pressable>
      </View>
      )}
      {!!error && (
        <T
          size={13}
          color={statusAppearance["No retirado"].color}
          style={{ marginTop: 8 }}
        >
          {error}
        </T>
      )}
    </View>
  );
}

/** Mario (17/12): a discount in percent for this order, apart from the
 * creator code. Written as a whole number, 1 to 90. */
function PercentField({
  value,
  onChange,
  focus,
  tap,
}: {
  value: string;
  onChange: (percent: string) => void;
  focus: { onFocus: () => void; onBlur: () => void };
  tap: (then: () => void) => () => void;
}) {
  const look = useFormLook();
  const [expanded, setExpanded] = useState(false);
  const percent = draftPercent({ discountPercent: value });
  const wrong = !!value.trim() && !percent;
  const shown = expanded || wrong;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Añadir descuento"
        accessibilityState={{ expanded: shown }}
        onPress={tap(() => setExpanded(!shown))}
        style={[space.row, { minHeight: 48, gap: 10 }]}
      >
        <ExpandMark expanded={shown} />
        <T size={15} weight="600">{percent ? "Descuento" : "Añadir descuento"}</T>
        {!!percent && !shown && (
          <T size={14} color={look.settled} lines={1} style={{ flex: 1, textAlign: "right" }}>{`${percent} %`}</T>
        )}
      </Pressable>
      {shown && (
        <View
          style={{
            marginBottom: 10,
            borderWidth: 1, borderColor: look.line,
            marginLeft: 29,
            height: 44,
            borderRadius: 12,
            borderCurve: "continuous",
            backgroundColor: look.soft,
            flexDirection: "row",
            alignItems: "center",
            paddingLeft: 14,
            paddingRight: 8,
            gap: 10,
          }}
        >
          <TextInput
            autoFocus={expanded}
            accessibilityLabel="Descuento en porcentaje"
            placeholder="Porcentaje"
            placeholderTextColor={look.muted}
            value={value}
            onChangeText={(v) => onChange(v.replace(/[^0-9]/g, "").slice(0, 2))}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={2}
            returnKeyType="done"
            onFocus={focus.onFocus}
            onBlur={focus.onBlur}
            style={{
              flex: 1,
              minWidth: 0,
              height: "100%",
              fontFamily: "DM Sans",
              fontSize: 16,
              fontWeight: "500",
              color: look.ink,
            }}
          />
          <T size={15} weight="600" color={look.muted}>%</T>
          {!!value && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quitar el descuento"
              hitSlop={7}
              onPress={tap(() => onChange(""))}
              style={{
                width: 70,
                height: 30,
                borderRadius: 9,
                backgroundColor: look.button,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T size={12} weight="600" color={look.ink}>Quitar</T>
            </Pressable>
          )}
        </View>
      )}
      {wrong && (
        <T size={13} color={statusAppearance["No retirado"].color} style={{ marginBottom: 8 }}>
          El descuento debe ser de 1 a 90 %.
        </T>
      )}
    </View>
  );
}

/** A garment of the order, over the colour of the page. */
function OrderLine({
  line,
  cart,
  badge,
  onPress,
}: {
  line: Line;
  cart: Cart;
  badge?: ReactNode;
  onPress: () => void;
}) {
  const look = useFormLook();
  const tap = useStripTap();
  const p = cart.product(line.productId);
  const name = cart.name(line);
  const price = cart.price(line);
  return (
    <Pressable
      motionDisabled
      accessibilityRole="button"
      accessibilityLabel={`${name}, talla ${line.size}, ${units(line.quantity)}, ${money(price)}`}
      onPress={() => tap(onPress)}
      style={{
        height: LINE - 5,
        marginBottom: 5,
        marginHorizontal: 16,
        paddingHorizontal: 10,
        backgroundColor: look.soft,
        borderRadius: 0,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: look.line,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
      }}
    >
      <Photo square uri={p?.images?.[0]} index={p?.photos?.[0]} size={56} />
      <View style={{ flex: 1, gap: 6 }}>
        <T size={15} weight="600" color={look.ink} lines={1}>
          {name}
        </T>
        <View style={[space.row, { gap: 9, minHeight: 22 }]}>
          <SizeAndCount line={line} color={look.muted} />
          {badge}
          <View style={{ flex: 1 }} />
          <T size={13} weight="600" color={look.ink}>
            {money(price)}
          </T>
        </View>
      </View>
    </Pressable>
  );
}

/** The form of a new order. */
export function NewOrderForm() {
  const { state, mutate, startOrder } = useAdmin();
  const { draft, setDraft } = useDraft();
  const task = useTask();
  const cart = useCart();
  const panel = useGarmentPanel(cart);
  const update = (field: Partial<Draft>) =>
    setDraft((previous) => ({ ...previous, ...field }));
  let subtotal = cart.total;
  let shipping = 0;
  let commission = 0;
  try {
    // A code that is not valid says so under its field, and takes nothing off.
    const priced = priceDraft(
      state,
      draftCodeError(state, draft.discountCode)
        ? { ...draft, discountCode: "" }
        : draft,
    );
    subtotal = priced.subtotal;
    shipping = priced.shipping;
    commission = priced.commission;
  } catch {}
  const review = () =>
    void task.run(() => {
      validateDraft(state, draft);
      router.push("/nuevo/revisar");
    });
  // Saving straight from the form returns to Ventas.
  const save = () =>
    void task.run(async () => {
      validateDraft(state, draft);
      const id = draft.id;
      const saved = await mutate({ type: "save-order", draft, date: localDate() });
      if (!saved.orders.some((o) => o.id === id))
        throw new Error("El pedido no se pudo guardar.");
      startOrder();
      goHome("/");
    }, "Pedido guardado");
  const desktop = useDesktopWeb();
  // The computer chooses garments in the list beside the form.
  const addMore = () =>
    desktop
      ? focusGarmentSearch()
      : router.canGoBack()
        ? goBack()
        : router.replace("/nuevo");
  return (
    <OrderForm
      draft={draft}
      update={update}
      cart={cart}
      panel={panel}
      subtotal={subtotal}
      shipping={shipping}
      commission={commission}
      busy={task.busy}
      discounts={!draft.exchangeOf}
      freeShipping={draftFreeShipping(state, draft)}
      backLabel="Volver a las prendas"
      menu={{
        "Revisar pedido": review,
        "Añadir otra prenda": addMore,
      }}
      onBack={desktop ? () => goHome("/") : addMore}
      onAdd={addMore}
      onSave={save}
    >
      {draft.exchangeOf && <ReturnedItemsPicker />}
    </OrderForm>
  );
}

/** The same form for an order already saved. Whether it is paid and its photo
 * wait, as everything else, until it is saved. */
export function EditOrderForm({ order }: { order: Order }) {
  const { state, mutate } = useAdmin();
  const task = useTask();
  const [first] = useState<Draft>(() => draftFromOrder(order));
  const [draft, setDraft] = useState(first);
  // One from before they had an id is only there or not.
  const [photoBefore] = useState(
    order.photoRef ??
      order.packagePhotoId ??
      (order.packagePhoto ? "old" : undefined),
  );
  const [photo, setPhoto] = useState<string | undefined>(photoBefore);
  const [adding, setAdding] = useState(false);
  const update = (field: Partial<Draft>) =>
    setDraft((old) => ({ ...old, ...field }));
  // What a line costs: the price it was sold at, or today's for a new one.
  const kept = (productId: string, size?: Size) =>
    order.items.find((i) => i.productId === productId && i.size === size);
  const product = (id: string) => state.products.find((p) => p.id === id);
  const unit = (p: Product, size?: Size) =>
    kept(p.id, size)?.unitPrice ?? (order.exchangeOf ? 0 : salePrice(state, p));
  const holds = holdsSale(order); // its garments are out of stock
  const cart = cartOf(draft, setDraft, {
    product,
    name: (line) =>
      kept(line.productId, line.size)?.name ??
      product(line.productId)?.name ??
      "Prenda",
    unit,
    stock: (p, size) =>
      p.stock[size] + (holds ? (kept(p.id, size)?.quantity ?? 0) : 0),
    price: (line) => {
      const p = product(line.productId);
      const each =
        kept(line.productId, line.size)?.unitPrice ??
        (p ? unit(p, line.size) : 0);
      return each * line.quantity;
    },
  });
  const panel = useGarmentPanel(cart);
  let priced: ReturnType<typeof priceOrderEdit> | undefined;
  let problem = "";
  try {
    priced = priceOrderEdit(state, order, draft);
  } catch (error) {
    problem = (error as Error).message;
  }
  // Back to pending, C807 collects it again.
  const commission =
    priced &&
    draft.carrier === "C807" &&
    draft.payment !== order.payment &&
    draft.payment === "Pendiente"
      ? c807Commission(priced.total, "Pendiente")
      : (priced?.commission ?? 0);
  const back = () =>
    router.canGoBack()
      ? goBack()
      : router.replace({ pathname: "/pedido/[id]", params: { id: order.id } });
  const save = () =>
    void task.run(async () => {
      const id = order.id;
      const { payment, ...now } = draft;
      const { payment: paymentBefore, ...before } = first;
      if (JSON.stringify(now) !== JSON.stringify(before))
        await mutate({ type: "edit-order", id, draft });
      if (payment !== paymentBefore)
        await mutate({ type: "payment", id, payment, at: localDate() });
      if (photo !== photoBefore)
        await mutate({ type: "package-photo", id, photoId: photo ?? null });
      back();
    }, "Pedido actualizado");
  return (
    <>
      <OrderForm
        saved
        draft={draft}
        update={update}
        cart={cart}
        panel={panel}
        subtotal={priced?.subtotal ?? cart.total}
        shipping={priced?.shipping ?? 0}
        commission={commission}
        freeShipping={
          !!priced && !!order.discountCode && priced.shipping === 0
        }
        problem={cart.lines.length ? problem : ""}
        busy={task.busy}
        charges={holds}
        backLabel="Volver al pedido"
        menu={{ "Añadir otra prenda": () => setAdding(true) }}
        onBack={back}
        onAdd={() => setAdding(true)}
        onSave={save}
      >
        <DraftPackagePhoto photoId={photo} onChange={setPhoto} />
      </OrderForm>
      <AddGarmentSheet
        visible={adding}
        cart={cart}
        onClose={() => setAdding(false)}
        onPick={(p) => {
          setAdding(false);
          panel.open(p);
        }}
      />
    </>
  );
}

function AddGarmentSheet({
  visible,
  cart,
  onClose,
  onPick,
}: {
  visible: boolean;
  cart: Cart;
  onClose: () => void;
  onPick: (product: Product) => void;
}) {
  const { state } = useAdmin();
  const [search, setSearch] = useState("");
  const products = mostStockFirst(state.products).filter((p) =>
    `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <Sheet visible={visible} title="Añadir prenda" onClose={onClose}>
      <View style={{ gap: 8 }}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder="Buscar prenda"
        />
        <ScrollView
          style={{ maxHeight: 380 }}
          keyboardShouldPersistTaps="handled"
        >
          {products.slice(0, 40).map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Elegir ${p.name}`}
              onPress={() => onPick(p)}
              style={[space.row, { minHeight: 60, gap: 12, paddingVertical: 4 }]}
            >
              <Photo square uri={p.images?.[0]} index={p.photos[0]} size={48} />
              <T size={15} weight="600" lines={1} style={{ flex: 1 }}>
                {garmentName(p.name)}
              </T>
              <T size={13} weight="600">
                {money(cart.unit(p))}
              </T>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Sheet>
  );
}
