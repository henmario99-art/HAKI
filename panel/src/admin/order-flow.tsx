// A new order on the phone: garments, cart and form (Forma, "HAKI · Formulario
// claro"). The desktop layout keeps its own (desktop/order-pane.tsx, orders.tsx).
import {
  Check,
  ChevronLeft,
  Plus,
  Search,
  X,
} from "@/admin/icons";
import { router } from "expo-router";
import { memo, startTransition, useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { BAR_BUTTON, TITLE } from "./bar-button";
import { CartSheet } from "./cart-sheet";
import { useDesktopWeb } from "./desktop/use-desktop";
import { headerFade, listRowStyle, titleFade } from "./list-row";
import { money, mostStockFirst, SIZES, type Product, garmentName } from "./model";
import { MotionPressable as Pressable, useMotion } from "./motion";
import { MotionSheet, withinScreen } from "./motion-sheet";
import { NewOrderForm } from "./order-form";
import { Round, useCart, useGarmentPanel, useLook } from "./order-parts";
import { goBack } from "./page-stack";
import { PasteQuoteButton } from "./paste-quote";
import {
  collectionNames,
  matchesFilter,
  PICKER_FILTERS,
  type PickerFilter,
} from "./product-filters";
import { useAdmin, usePalette } from "./store";
import {
  Empty,
  IconButton,
  Photo,
  Screen,
  space,
  T,
  useProgressive,
} from "./ui";

// Mario (17/12): the computer has the phone's form too, beside its list of
// garments (desktop/shell.tsx), without the liquid glass.
export function ChooseProductsScreen() {
  return useDesktopWeb() ? <NewOrderForm /> : <GarmentsScreen />;
}
export function CompleteOrderScreen() {
  return <NewOrderForm />;
}

// ---- Choosing garments ------------------------------------------------------

const ALL = "Todas";
/** What stays of the header while the list moves: the search, with its air. */
const SEARCH = { air: 10, height: 47, below: 6 };
function GarmentsScreen() {
  const { state, storeConfig } = useAdmin();
  const c = usePalette();
  const look = useLook();
  const cart = useCart();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const panel = useGarmentPanel(cart);
  const collections = collectionNames(storeConfig);
  const products = mostStockFirst(state.products).filter(
    (p) =>
      `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()) &&
      (!category || matchesFilter(p, category as PickerFilter, collections)),
  );
  // What fills the screen: the less there is to draw, the sooner it opens.
  const shown = useProgressive(products.length, 9);
  const some = cart.count > 0;
  const page = c.bg;
  // One row swiped open at a time.
  const swiped = useSharedValue("");
  // Mario (17/12): the "+" stumbled. While the screen slides in its rows are
  // only drawn; what moves them under a finger comes once it is still.
  const [live, setLive] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setLive(true)), 380);
    return () => clearTimeout(timer);
  }, []);
  // The same function always: choosing a garment does not draw them all again.
  const openPanel = useRef(panel.open);
  useEffect(() => {
    openPanel.current = panel.open;
  });
  const onAdd = useCallback((p: Product) => openPanel.current(p), []);
  return (
    <View style={[{ flex: 1 }, withinScreen]}>
      <Screen
        pinnedHeader
        background={page}
        headerKeeps={SEARCH.air + SEARCH.height + SEARCH.below}
        listKey={`${category}|${search}`}
        headerStyle={{ paddingHorizontal: 0, paddingBottom: SEARCH.below }}
        headerChildren={
          <View style={{ paddingTop: 8 }}>
            <View style={{ paddingHorizontal: 19 }}>
              <View {...headerFade} style={space.between}>
              <Round
                icon={ChevronLeft}
                label="Volver"
                side="left"
                onPress={() =>
                  router.canGoBack() ? goBack() : router.replace("/")
                }
              />
              <PasteQuoteButton size={BAR_BUTTON} bar />
              </View>
              <View
                {...titleFade}
                style={{
                  height: TITLE.height + 8,
                  justifyContent: "center",
                  paddingLeft: TITLE.left + 1,
                }}
              >
                <T size={TITLE.size} weight="700" lines={1}>
                  Elegir prendas
                </T>
              </View>
            </View>
            <View
              style={{
                marginHorizontal: 19,
                height: SEARCH.height,
                borderRadius: 15,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: look.line,
                backgroundColor: look.row,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 14,
                paddingRight: 5,
                gap: 10,
              }}
            >
              <Search size={18} color={look.muted} />
              <TextInput
                accessibilityLabel="Buscar prenda"
                placeholder="Buscar prenda"
                placeholderTextColor={look.faint}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: "100%",
                  fontFamily: "DM Sans",
                  // Smaller, the iPhone zooms the page in as it is touched.
                  fontSize: 16,
                  fontWeight: "500",
                  color: c.ink,
                }}
              />
              {!!search && (
                <IconButton
                  icon={X}
                  size={36}
                  motionDisabled
                  label="Borrar búsqueda"
                  color={look.muted}
                  onPress={() => setSearch("")}
                />
              )}
            </View>
          </View>
        }
        headerTail={
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{
                paddingHorizontal: 19,
                paddingTop: 6,
                paddingBottom: 12,
                gap: 6,
              }}
            >
              {[ALL, ...PICKER_FILTERS].map((option) => {
                const picked = (category || ALL) === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected: picked }}
                    hitSlop={{ top: 6, bottom: 6 }}
                    onPress={() => setCategory(option === ALL ? "" : option)}
                    style={{
                      height: 32,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: picked ? look.pickedLine : look.line,
                      backgroundColor: picked ? look.picked : page,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <T
                      size={12}
                      weight={picked ? "700" : "500"}
                      color={picked ? look.pickedInk : c.ink}
                    >
                      {option}
                    </T>
                  </Pressable>
                );
              })}
            </ScrollView>
        }
      >
        <View style={{ paddingTop: 2, paddingBottom: some ? 118 : 60 }}>
          {products.slice(0, shown).map((p) => (
            <GarmentRow
              key={p.id}
              product={p}
              price={cart.unit(p)}
              chosen={cart.inOrder(p)}
              open={swiped}
              live={live}
              onAdd={onAdd}
            />
          ))}
        </View>
        {!products.length && (
          <Empty
            title="Sin coincidencias"
            subtitle="Prueba otro nombre, código o categoría."
          />
        )}
      </Screen>
      {/* After the entrance too: nothing to show until something is chosen. */}
      {(live || some) && (
        <CartSheet
          onEdit={panel.edit}
          onContinue={() => router.push("/nuevo/completar")}
        />
      )}
      {(live || panel.visible) && (
        <MotionSheet
          visible={panel.visible}
          veil={look.veil}
          onClose={panel.close}
          header={panel.header}
        >
          {panel.body}
        </MotionSheet>
      )}
    </View>
  );
}

/** How far a row moves to show "Añadir" (pt). */
const ACTION = 90;
/** The rows of Inventario (inventory.tsx), the same size and in the same
 * order: like WhatsApp chats. A tap, or a swipe to the left, adds it. */
const ROW = { height: 74, avatar: 51, edge: 18, gap: 11, right: 15 };

type RowProps = {
  product: Product;
  price: number;
  chosen: number;
  open: SharedValue<string>;
  /** Moved by a finger; before, only drawn (lighter). */
  live: boolean;
  onAdd: (product: Product) => void;
};

const GarmentRow = memo(function GarmentRow(props: RowProps) {
  const c = usePalette();
  if (props.live) return <LiveRow {...props} />;
  return (
    <View style={[listRowStyle, { height: ROW.height, overflow: "hidden" }]}>
      <View style={[faceStyle, { backgroundColor: c.bg }]}>
        <GarmentFace product={props.product} price={props.price} chosen={props.chosen} />
      </View>
    </View>
  );
});

const faceStyle = {
  height: ROW.height,
  flexDirection: "row",
  alignItems: "flex-start",
  paddingLeft: ROW.edge,
  gap: ROW.gap,
} as const;

function LiveRow({ product: p, price, chosen, open, onAdd: add }: RowProps) {
  const look = useLook();
  const c = usePalette();
  const { animate } = useMotion();
  const onAdd = () => add(p);
  const id = p.id;
  const x = useSharedValue(0);
  // The press that ends a swipe is not a tap.
  const swiped = useSharedValue(false);
  const settle = (to: number) => {
    "worklet";
    x.set(animate ? withSpring(to, { duration: 320, dampingRatio: 1 }) : to);
  };
  useAnimatedReaction(
    () => open.get() === id,
    (isOpen, wasOpen) => {
      if (!isOpen && wasOpen) settle(0);
    },
  );
  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    shouldCancelWhenOutside: false,
    // @ts-expect-error accepted at run time, missing from the public types.
    touchAction: "pan-y",
    onBegin: () => {
      swiped.set(false);
      if (open.get() !== id) open.set("");
    },
    onActivate: () => {
      swiped.set(true);
      open.set(id);
    },
    onUpdate: ({ translationX }) => {
      const to = Math.min(0, translationX);
      // Past the action it follows with resistance.
      x.set(to < -ACTION ? -ACTION + (to + ACTION) * 0.25 : to);
    },
    onDeactivate: ({ velocityX }) => {
      // Far enough, or quick enough: it is added, and the row comes back.
      const adds = velocityX < -400 || x.get() < -ACTION / 2;
      settle(0);
      open.set("");
      if (adds) runOnJS(onAdd)();
    },
  });
  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const action = useAnimatedStyle(() => ({
    opacity: Math.min(1, -x.get() / 8),
    transform: [{ translateX: x.get() > -1 ? 500 : ACTION + x.get() }],
  }));
  return (
    <View style={[listRowStyle, { height: ROW.height, overflow: "hidden" }]}>
      <Animated.View
        style={[
          {
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: ACTION + 60,
            marginRight: -60,
            backgroundColor: look.picked,
          },
          action,
        ]}
      >
        <View style={{ width: ACTION, height: ROW.height, alignItems: "center", justifyContent: "center", gap: 6 }}>
          <Plus size={22} strokeWidth={2.2} color={look.pickedInk} />
          <T size={12} weight="600" color={look.pickedInk}>Añadir</T>
        </View>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={strip}>
          <Pressable
            motionDisabled
            onPress={() => {
              if (swiped.get()) return;
              if (open.get()) open.set("");
              else onAdd();
            }}
            accessibilityRole="button"
            accessibilityLabel={`Elegir ${p.name}, ${money(price)}${chosen ? `, ${chosen} en el pedido` : ""}`}
            accessibilityHint="Desliza a la izquierda o toca para añadirla."
            style={[faceStyle, { backgroundColor: c.bg }]}
          >
            <GarmentFace product={p} price={price} chosen={chosen} />
          </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** What a row shows: its photo, name, price and sizes. */
function GarmentFace({ product: p, price, chosen }: { product: Product; price: number; chosen: number }) {
  const look = useLook();
  const c = usePalette();
  const sizes = SIZES.filter((s) => p.stock[s] > 0).join(", ");
  return (
    <>
            <View style={{ marginTop: 8.5 }}>
              <Photo round uri={p.images?.[0]} index={p.photos[0]} size={ROW.avatar} />
            </View>
            <View
              style={{
                flex: 1,
                alignSelf: "stretch",
                justifyContent: "center",
                gap: 6,
                marginRight: ROW.right,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: c.line,
              }}
            >
              <View style={space.between}>
                <T size={15} weight="600" lines={1} style={{ flex: 1 }}>{garmentName(p.name)}</T>
                {price < p.price && (
                  <T size={12} color={c.muted} style={{ textDecorationLine: "line-through", marginRight: 6 }}>{money(p.price)}</T>
                )}
                <T size={13} weight="600">{money(price)}</T>
              </View>
              <View style={space.between}>
                <T size={13} color={c.muted} lines={1} style={{ flex: 1 }}>{sizes || "Agotada"}</T>
                {chosen > 0 && (
                  <View
                    style={{
                      minWidth: 22,
                      height: 22,
                      paddingHorizontal: 6,
                      borderRadius: 11,
                      backgroundColor: look.picked,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {chosen > 1 ? (
                      <T size={12} weight="800" color={look.pickedInk}>{chosen}</T>
                    ) : (
                      <Check size={13} color={look.pickedInk} strokeWidth={2.6} />
                    )}
                  </View>
                )}
              </View>
            </View>
    </>
  );
}
