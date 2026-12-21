// The cart of a new order: one single card that comes out of the bottom of the
// screen. Resting, only its first rows show; pulled up, the rest of the same
// card does. Everything in it (its height, its corners, its veil, the size of
// its title, its garments, its total and its button) comes out of one number,
// `p`, from 0 (resting) to 1 (open), which the finger carries.
import { ShoppingBag, Trash2 } from "@/admin/icons";
import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import {
  BackHandler,
  Platform,
  Pressable as Touch,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  GestureDetector,
  useNativeGesture,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { money } from "./model";
import { MotionPressable as Pressable, sheetSpring, useMotion } from "./motion";
import {
  EXTRA,
  garments,
  keyOf,
  layer,
  SizeAndCount,
  units,
  useCart,
  useLook,
  Wide,
  type Cart,
  type Line,
} from "./order-parts";
import { SheetGlass } from "./sheet-glass";
import { usePalette } from "./store";
import { SwipeStrip, useStripTap } from "./swipe-strip";
import { useTopVeil } from "./top-veil";
import { Photo, space, T } from "./ui";

/** The card, open (pt). */
const HANDLE = 10;
const TITLE = { y: 38, size: 26, small: 17, rest: 22 };
const COUNT = 72;
const LIST = 106;
/** Room over and under the list, where what scrolls fades out. */
const FADE = 12;
const ROW = { height: 76, gap: 9, photo: 60 };
/** Subtotal, air and button, with the air over them. */
const FOOTER = 16 + 32 + 16 + 52;
/** The card at rest: its first garment, smaller, under its title. */
const REST = { some: 97, empty: 44, photo: 42, row: 76.4 };
const RADIUS = 28;
/** How the first garment changes on its way to the resting strip. */
const FIRST = {
  up: LIST + ROW.height / 2 - REST.row,
  photo: REST.photo / ROW.photo,
  text: 14 / 15,
  left: ROW.photo - REST.photo,
};
/** How far the button gets before it is gone, and how much it stays behind. */
const LEAVES = { over: 48, behind: 0.62 };

const clamp = (v: number) => {
  "worklet";
  return v < 0 ? 0 : v > 1 ? 1 : v;
};
/** 0 before `from`, 1 after `to`, without corners. */
const between = (v: number, from: number, to: number) => {
  "worklet";
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** Web: on its own layer while it changes; still, it is drawn sharp again. */
const moving = (p: number, what: string) => {
  "worklet";
  return Platform.OS === "web"
    ? { willChange: p <= 0.001 || p >= 0.999 ? "auto" : what }
    : {};
};

/** Web: no pull of the page starts here, and the list does not pull it. */
const touchNone = (
  Platform.OS === "web" ? { touchAction: "none" } : {}
) as object;
const kept = (
  Platform.OS === "web" ? { overscrollBehavior: "contain" } : {}
) as object;
const faded = (
  Platform.OS === "web"
    ? {
        maskImage: `linear-gradient(to bottom, transparent, #000 ${FADE}px, #000 calc(100% - ${FADE}px), transparent)`,
      }
    : {}
) as object;
const pageHeld = (
  Platform.OS === "web" ? { dataSet: { pageHeld: "" } } : {}
) as object;

export function CartSheet({
  onEdit,
  onContinue,
}: {
  onEdit: (line: Line) => void;
  onContinue: () => void;
}) {
  const cart = useCart();
  const look = useLook();
  const { animate } = useMotion();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { height: viewport } = useWindowDimensions();
  const some = cart.count > 0;
  // The last one first: it is the one the resting strip shows.
  const lines = [...cart.lines].reverse();
  const [total, setTotal] = useState(cart.total);
  if (some && total !== cart.total) setTotal(cart.total);
  const [open, setOpen] = useState(false);
  if (!some && open) setOpen(false);

  // ---- Its two heights ----
  const pad = Math.max(insets.bottom + 10, 22);
  const footer = FOOTER + pad;
  const list = Math.max(1, lines.length) * (ROW.height + ROW.gap) - ROW.gap;
  const available = Math.max(
    LIST + ROW.height + footer,
    Math.min(viewport * 0.94, viewport - Math.max(insets.top, 24) - 12),
  );
  const fullHeight = Math.min(available, LIST + list + footer);
  // Mario (17/12): no card at all until a garment is in the cart.
  const restHeight = some
    ? REST.some + Math.max(14, insets.bottom - 6)
    : 0;
  const scrolls = LIST + list + footer > fullHeight + 1;
  const full = useSharedValue(fullHeight);
  const rest = useSharedValue(restHeight);
  const p = useSharedValue(0);
  /** Past its ends, with resistance (pt). */
  const past = useSharedValue(0);
  const shown = useSharedValue(some ? 1 : 0);
  /** Where it rests, or is on its way to. */
  const goal = useSharedValue<number>(0);
  const scrollY = useSharedValue(0);
  const scroller = useAnimatedRef<Animated.ScrollView>();

  const go = (to: number, velocity = 0) => {
    "worklet";
    goal.set(to);
    past.set(animate ? withSpring(0, sheetSpring) : 0);
    p.set(
      animate
        ? withSpring(to, {
            ...sheetSpring,
            velocity,
            overshootClamping: to === 0 || Math.abs(velocity) < 2,
          })
        : to,
    );
    runOnJS(setOpen)(to === 1);
  };
  useEffect(() => {
    if (full.get() !== fullHeight)
      full.set(animate ? withSpring(fullHeight, sheetSpring) : fullHeight);
  }, [fullHeight, animate, full]);
  useEffect(() => {
    if (rest.get() !== restHeight)
      rest.set(animate ? withSpring(restHeight, sheetSpring) : restHeight);
  }, [restHeight, animate, rest]);
  useEffect(() => {
    const to = some ? 1 : 0;
    shown.set(animate ? withTiming(to, { duration: 180 }) : to);
    // Emptied while open: there is nothing left to show.
    if (some) return;
    goal.set(0);
    past.set(0);
    p.set(
      animate ? withSpring(0, { ...sheetSpring, overshootClamping: true }) : 0,
    );
  }, [some, animate, shown, goal, p, past]);
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      go(0);
      return true;
    });
    return () => back.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ---- The finger ----
  const grip = useSharedValue({ p: 0, at: 0 });
  const fromList = useSharedValue(false);
  const held = useSharedValue(false);
  /** When a pull last ended: the press it ends is not a tap. */
  const pulledAt = useSharedValue(0);
  const pan = usePanGesture({
    enabled: some,
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    shouldCancelWhenOutside: false,
    onBegin: ({ y }) => {
      held.set(false);
      // A list that is scrolled keeps its own drags.
      fromList.set(y > LIST && p.get() > 0.999 && scrollY.get() > 1);
      // Touched on its way, it stops there.
      if (p.get() > 0 && p.get() < 1) cancelAnimation(p);
    },
    onActivate: ({ translationY }) => {
      if (fromList.get()) return;
      held.set(true);
      cancelAnimation(p);
      cancelAnimation(past);
      grip.set({ p: p.get(), at: translationY });
    },
    onUpdate: ({ translationY }) => {
      if (!held.get()) return;
      const range = Math.max(1, full.get() - rest.get());
      const up = grip.get().p * range - (translationY - grip.get().at);
      p.set(clamp(up / range));
      past.set(
        up > range
          ? Math.min(18, (up - range) * 0.18)
          : up < 0
            ? Math.max(-12, up * 0.2)
            : 0,
      );
    },
    onDeactivate: ({ velocityY, canceled }) => {
      if (!held.get()) return;
      const range = Math.max(1, full.get() - rest.get());
      const speed = canceled ? 0 : -velocityY / range;
      // Where it would stop on its own.
      const end = p.get() + speed * 0.12;
      const opens = canceled
        ? goal.get() === 1
        : velocityY < -450
          ? true
          : velocityY > 450
            ? false
            : goal.get() === 1
              ? end > 0.72
              : end > 0.28;
      go(opens ? 1 : 0, speed);
    },
    onFinalize: () => {
      // It was only touched: it goes on to where it was going.
      if (!held.get() && p.get() !== goal.get()) go(goal.get());
      if (held.get()) pulledAt.set(Date.now());
      held.set(false);
    },
  });
  const scrolling = useNativeGesture({ simultaneousWith: pan });
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => scrollY.set(e.contentOffset.y),
  });
  // Closed, the list is back at its first garment.
  useAnimatedReaction(
    () => p.get() <= 0.001,
    (closed, before) => {
      if (!closed || before !== false || scrollY.get() === 0) return;
      scrollY.set(0);
      scrollTo(scroller, 0, 0, false);
    },
  );

  /** Touched at rest: it comes up, unless the touch was a pull. */
  const lift = () => {
    if (Date.now() - pulledAt.get() > 300) go(1);
  };

  // ---- What it does ----
  const height = useDerivedValue(
    () => rest.get() + (full.get() - rest.get()) * p.get() + past.get(),
  );
  const shade = useDerivedValue(() => (focused ? clamp(p.get()) : 0));
  useTopVeil(look.veil, shade);
  const veil = useAnimatedStyle(() => ({ opacity: clamp(p.get()) }));
  const card = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: -height.get() }],
  }));
  const lifted = useAnimatedStyle(() => ({ opacity: clamp(p.get()) }));
  const title = useAnimatedStyle(() => {
    const t = clamp(p.get());
    return {
      opacity: shown.get(),
      transform: [
        { translateY: (TITLE.rest - TITLE.y) * (1 - t) },
        { scale: (TITLE.small + (TITLE.size - TITLE.small) * t) / TITLE.size },
      ],
      ...moving(t, "transform"),
    };
  });
  const sum = useAnimatedStyle(() => ({
    opacity: shown.get() * (1 - between(p.get(), 0.02, 0.3)),
    ...moving(p.get(), "opacity"),
  }));
  const count = useAnimatedStyle(() => ({
    opacity: shown.get() * between(p.get(), 0.76, 1),
    ...moving(p.get(), "opacity"),
  }));
  const body = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: -FIRST.up * (1 - clamp(p.get())) }],
    ...moving(p.get(), "transform"),
  }));
  const content = useAnimatedStyle(() => ({
    // However far it was scrolled, what rests is the first garment.
    transform: [
      { translateY: scrollY.get() * (1 - between(p.get(), 0.3, 0.9)) },
    ],
  }));
  const bottom = useAnimatedStyle(() => {
    const down = (full.get() - rest.get()) * (1 - clamp(p.get()));
    return {
      opacity: shown.get() * clamp(1 - down / LEAVES.over),
      transform: [
        {
          translateY:
            full.get() - footer - Math.min(down, LEAVES.over) * LEAVES.behind,
        },
      ],
      ...moving(p.get(), "transform, opacity"),
    };
  });
  const empty = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));

  return (
    <>
      <Animated.View
        pointerEvents={open ? "auto" : "none"}
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: look.veil, zIndex: 6 },
          touchNone,
          veil,
        ]}
      >
        <Touch
          accessibilityLabel="Cerrar carrito"
          accessible={open}
          aria-hidden={!open}
          onPress={() => go(0)}
          style={{ flex: 1 }}
        />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="none">
        <Animated.View
          testID="cart-sheet"
          accessibilityViewIsModal={open}
          onAccessibilityEscape={() => go(0)}
          {...(open ? pageHeld : null)}
          // Web: the pull holds the pointer, so a click lands on the card
          // itself, never on what is inside it.
          {...(Platform.OS === "web" && some && !open
            ? ({ onClick: lift } as object)
            : null)}
          style={[
            {
              position: "absolute",
              zIndex: 7,
              left: 0,
              right: 0,
              top: "100%",
              height: fullHeight + EXTRA,
              borderTopLeftRadius: RADIUS,
              borderTopRightRadius: RADIUS,
              borderCurve: "continuous",
              boxShadow: "0px -2px 12px rgba(0,0,0,.05)",
            },
            layer,
            card,
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderTopLeftRadius: RADIUS,
                borderTopRightRadius: RADIUS,
                boxShadow: "0px -8px 30px rgba(0,0,0,.09)",
              },
              lifted,
            ]}
          />
          <SheetGlass radius={RADIUS} />
          {some && !open && (
            // Mario (17/12): touched at rest, it comes up, as if pulled.
            // The web takes it below, as a click of the whole card.
            <Touch
              accessible={false}
              disabled={Platform.OS === "web"}
              onPress={lift}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: restHeight,
                zIndex: 1,
              }}
            />
          )}
          <View
            testID="cart-handle"
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={
              some
                ? `Carrito, ${garments(cart.count)}, ${money(cart.total)}`
                : "Carrito vacío"
            }
            accessibilityHint={
              some
                ? "Tócalo o desliza hacia arriba para ver el carrito, hacia abajo para cerrarlo."
                : undefined
            }
            accessibilityActions={
              some
                ? [
                    { name: "increment", label: "Ver el carrito" },
                    { name: "decrement", label: "Cerrar el carrito" },
                  ]
                : []
            }
            onAccessibilityAction={(e) =>
              go(e.nativeEvent.actionName === "increment" ? 1 : 0)
            }
            style={{ height: 22, paddingTop: HANDLE, alignItems: "center" }}
          >
            <View
              style={{
                width: 42,
                height: 4,
                borderRadius: 2,
                backgroundColor: look.handle,
              }}
            />
          </View>
          <Animated.View
            pointerEvents="none"
            aria-hidden={some}
            style={[
              space.row,
              {
                position: "absolute",
                left: 22,
                top: 22,
                gap: 11,
                minHeight: 22,
              },
              empty,
            ]}
          >
            <ShoppingBag size={20} color={look.muted} strokeWidth={1.7} />
            <T size={15} weight="600" color={look.ink}>
              Carrito vacío
            </T>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                left: 22,
                top: TITLE.y,
                transformOrigin: "left top",
              },
              title,
            ]}
          >
            <T
              size={TITLE.size}
              weight="700"
              color={look.ink}
              style={{ letterSpacing: -0.6 }}
            >
              Carrito
            </T>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", right: 22, top: TITLE.rest }, sum]}
          >
            <T size={17} weight="700" color={look.ink}>
              {money(total)}
            </T>
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", left: 22, top: COUNT }, count]}
          >
            <T size={13} color={look.muted}>
              {garments(Math.max(1, cart.count))}
            </T>
          </Animated.View>
          <Animated.View
            pointerEvents={open ? "auto" : "none"}
            style={[
              {
                position: "absolute",
                left: 0,
                right: 0,
                top: LIST - FADE,
                height: fullHeight - LIST - footer + FADE * 2,
              },
              body,
            ]}
          >
            <GestureDetector
              gesture={scrolling}
              touchAction={open && scrolls ? "pan-y" : "none"}
            >
              <Animated.ScrollView
                ref={scroller}
                bounces={false}
                scrollEnabled={open && scrolls}
                showsVerticalScrollIndicator={false}
                onScroll={onScroll}
                scrollEventThrottle={16}
                style={[{ flex: 1 }, kept, scrolls && faded]}
              >
                <Animated.View
                  style={[{ height: list + FADE * 2, paddingTop: FADE }, content]}
                >
                  <CartLines lines={lines} cart={cart} p={p} onEdit={onEdit} />
                </Animated.View>
              </Animated.ScrollView>
            </GestureDetector>
          </Animated.View>
          <Animated.View
            pointerEvents={open ? "auto" : "none"}
            style={[
              {
                position: "absolute",
                left: 20,
                right: 20,
                top: 0,
                height: footer,
                paddingTop: 16,
                gap: 16,
              },
              bottom,
            ]}
          >
            <View style={[space.between, { height: 32 }]}>
              <T size={14} weight="600" color={look.muted}>
                Subtotal
              </T>
              <T size={24} weight="800" color={look.ink}>
                {money(total)}
              </T>
            </View>
            <Wide
              title="Continuar"
              onPress={() => {
                onContinue();
                // Under the screen that is arriving it goes back to its place.
                setTimeout(() => go(0), 450);
              }}
            />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </>
  );
}

/** Every garment of the cart. Swiped to the left, a line offers "Eliminar";
 * touched, it is changed. */
function CartLines({
  lines,
  cart,
  p,
  onEdit,
}: {
  lines: Line[];
  cart: Cart;
  p: SharedValue<number>;
  onEdit: (line: Line) => void;
}) {
  const open = useSharedValue("");
  useAnimatedReaction(
    () => p.get() < 0.98,
    (closing) => {
      if (closing && open.get()) open.set("");
    },
  );
  return lines.map((line, index) => (
    <CartLine
      key={keyOf(line)}
      line={line}
      index={index}
      more={index ? 0 : lines.length - 1}
      cart={cart}
      p={p}
      open={open}
      onEdit={() => onEdit(line)}
    />
  ));
}

function CartLine({
  line,
  index,
  more,
  cart,
  p,
  open,
  onEdit,
}: {
  line: Line;
  index: number;
  /** The others, at rest, beside the first. */
  more: number;
  cart: Cart;
  p: SharedValue<number>;
  open: SharedValue<string>;
  onEdit: () => void;
}) {
  const look = useLook();
  const c = usePalette();
  const { animate } = useMotion();
  const product = cart.product(line.productId);
  const at = index * (ROW.height + ROW.gap);
  const slot = useSharedValue(at);
  useEffect(() => {
    if (slot.get() !== at)
      slot.set(animate ? withSpring(at, sheetSpring) : at);
  }, [at, animate, slot]);
  const first = index === 0;
  const place = useAnimatedStyle(() => ({
    opacity: first ? 1 : between(p.get(), 0.2, 0.65),
    transform: [{ translateY: slot.get() }],
    ...moving(p.get(), "transform, opacity"),
  }));
  return (
    <Animated.View
      style={[{ position: "absolute", left: 0, right: 0, top: FADE }, place]}
    >
      <SwipeStrip
        id={keyOf(line)}
        open={open}
        label="Eliminar"
        accessibilityLabel={`Eliminar ${product?.name ?? "prenda"} talla ${line.size}`}
        icon={Trash2}
        fill={look.remove}
        ink={c.ink}
        onAction={() => cart.remove(line)}
      >
        <CartRow
          line={line}
          cart={cart}
          first={first}
          more={more}
          p={p}
          onEdit={onEdit}
        />
      </SwipeStrip>
    </Animated.View>
  );
}

function CartRow({
  line,
  cart,
  first,
  more,
  p,
  onEdit,
}: {
  line: Line;
  cart: Cart;
  first: boolean;
  more: number;
  p: SharedValue<number>;
  onEdit: () => void;
}) {
  const look = useLook();
  const tap = useStripTap();
  const product = cart.product(line.productId);
  const fill = useAnimatedStyle(() => ({
    opacity: first ? between(p.get(), 0, 0.9) : 1,
    ...(first ? moving(p.get(), "opacity") : null),
  }));
  const photo = useAnimatedStyle(() => ({
    transform: [
      { scale: first ? FIRST.photo + (1 - FIRST.photo) * clamp(p.get()) : 1 },
    ],
    ...(first ? moving(p.get(), "transform") : null),
  }));
  const text = useAnimatedStyle(() => ({
    transform: [
      { translateX: first ? -FIRST.left * (1 - clamp(p.get())) : 0 },
      { scale: first ? FIRST.text + (1 - FIRST.text) * clamp(p.get()) : 1 },
    ],
    ...(first ? moving(p.get(), "transform") : null),
  }));
  const price = useAnimatedStyle(() => ({
    opacity: first ? between(p.get(), 0.35, 0.8) : 1,
  }));
  const others = useAnimatedStyle(() => ({
    opacity: 1 - between(p.get(), 0, 0.3),
  }));
  return (
    <View
      style={{
        marginHorizontal: 14,
        height: ROW.height,
        paddingLeft: 8,
        paddingRight: 11,
      }}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: 20,
            borderCurve: "continuous",
            backgroundColor: look.glassRow,
          },
          fill,
        ]}
      />
      <Pressable
        motionDisabled
        accessibilityRole="button"
        accessibilityLabel={`Editar ${product?.name ?? "prenda"}, talla ${line.size}, ${units(line.quantity)}`}
        onPress={() => tap(onEdit)}
        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <Animated.View style={[{ transformOrigin: "left center" }, photo]}>
          <Photo
            square
            uri={product?.images?.[0]}
            index={product?.photos?.[0]}
            size={ROW.photo}
          />
        </Animated.View>
        <Animated.View
          style={[{ flex: 1, gap: 6, transformOrigin: "left center" }, text]}
        >
          <View style={space.between}>
            <T
              size={15}
              weight="600"
              color={look.ink}
              lines={1}
              style={{ flex: 1 }}
            >
              {product?.name ?? "Prenda"}
            </T>
            <Animated.View style={price}>
              <T size={13} weight="600" color={look.ink}>
                {money(cart.price(line))}
              </T>
            </Animated.View>
          </View>
          <SizeAndCount line={line} color={look.muted} />
        </Animated.View>
      </Pressable>
      {more > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              right: 8,
              top: 0,
              bottom: 0,
              justifyContent: "center",
            },
            others,
          ]}
        >
          <T size={12} weight="600" color={look.muted}>
            {`+${more} más`}
          </T>
        </Animated.View>
      )}
    </View>
  );
}
