// What the screens of an order share on the phone: its colours, its garments
// and the panel that chooses a size (order-flow.tsx, order-form.tsx).
import { Minus, Plus, type LucideIcon } from "@/admin/icons";
import { useEffect, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { BAR_BUTTON } from "./bar-button";
import { draftUnitPrice, money, SIZES, type Draft, type Product, type Size } from "./model";
import { MotionPressable as Pressable } from "./motion";
import { useAdmin, useDraft, usePalette } from "./store";
import { IconButton, Photo, space, T, useFeedback } from "./ui";

/** Web: what a panel moves is on its own layer, nothing is laid out again. */
export const layer = (
  Platform.OS === "web" ? { willChange: "transform" } : {}
) as object;
/** Glass of a panel below the edge of the screen, for when it is pulled up (pt). */
export const EXTRA = 90;

// ---- What both screens share -----------------------------------------------

export const PAID = { on: "#34C759", ink: "#318355", inkDark: "#63CB85" };

/** The colours of the design, and their equals on the dark palette. */
export function useLook() {
  const c = usePalette();
  return c.dark
    ? {
        page: c.bg,
        card: "#1B1B1B",
        ink: c.ink,
        muted: c.muted,
        faint: "#878787",
        chip: "#2F2F2F",
        soft: "#262626",
        line: "#2F2F2F",
        handle: "#505050",
        row: "#242424",
        strong: "#FFFFFF",
        onStrong: "#121212",
        // Mario (18/12): what is chosen is black (white in dark mode).
        picked: "#FFFFFF",
        pickedLine: "#FFFFFF",
        pickedInk: "#000000",
        add: "#383838",
        remove: "#3C3C3C",
        off: "#505050",
        green: PAID.inkDark,
        veil: "rgba(0,0,0,.5)",
        glassRow: "rgba(255,255,255,.07)",
        glassLine: "rgba(255,255,255,.13)",
      }
    : {
        page: "#F6F6F6",
        card: "#FFFFFF",
        ink: "#171717",
        muted: "#757575",
        faint: "#959595",
        chip: "#EEEEEE",
        soft: "#F0F0F0",
        line: "#E6E6E6",
        handle: "#CBCBCB",
        row: "#FFFFFF",
        strong: "#171717",
        onStrong: "#FFFFFF",
        picked: "#000000",
        pickedLine: "#000000",
        pickedInk: "#FFFFFF",
        add: "#EDEDED",
        remove: "#DADADA",
        off: "#E3E3E3",
        green: PAID.ink,
        veil: "rgba(218,224,219,.55)",
        // Over the glass of a panel.
        glassRow: "rgba(255,255,255,.72)",
        glassLine: "rgba(30,40,34,.09)",
      };
}

export type Line = { productId: string; size: Size; quantity: number };
export const keyOf = (line: Pick<Line, "productId" | "size">) =>
  `${line.productId}:${line.size}`;
export const units = (n: number) => `${n} ${n === 1 ? "unidad" : "unidades"}`;
export const garments = (n: number) => `${n} ${n === 1 ? "prenda" : "prendas"}`;

/** The garments of an order, and what can be done with them. */
export interface Cart {
  lines: Line[];
  count: number;
  total: number;
  product: (id: string) => Product | undefined;
  name: (line: Line) => string;
  price: (line: Line) => number;
  /** What one unit of a garment costs here. */
  unit: (product: Product, size?: Size) => number;
  inOrder: (product: Product) => number;
  /** What is left of a size, without the line being edited. */
  left: (product: Product, size: Size, editing?: Line) => number;
  remove: (line: Line) => void;
  /** Adds a line, or puts it in the place of the one being edited. */
  put: (line: Line, editing?: Line) => void;
}

type SetDraft = (change: (old: Draft) => Draft) => void;
/** What every cart does the same way, whatever its prices and its stock. */
export function cartOf(
  draft: Draft,
  setDraft: SetDraft,
  own: Pick<Cart, "product" | "name" | "unit"> & {
    /** Units of a size that can be in this order. */
    stock: (product: Product, size: Size) => number;
    price: Cart["price"];
  },
): Cart {
  const { product, name, unit, stock, price } = own;
  return {
    lines: draft.items as Line[],
    count: draft.items.reduce((n, i) => n + i.quantity, 0),
    total: draft.items.reduce((sum, i) => sum + price(i), 0),
    product,
    name,
    price,
    unit,
    inOrder: (p) =>
      draft.items
        .filter((i) => i.productId === p.id)
        .reduce((n, i) => n + i.quantity, 0),
    left: (p, size, editing) =>
      stock(p, size) -
      draft.items
        .filter(
          (i) =>
            i.productId === p.id &&
            i.size === size &&
            !(editing && keyOf(editing) === keyOf(i)),
        )
        .reduce((n, i) => n + i.quantity, 0),
    remove: (line) =>
      setDraft((old) => ({
        ...old,
        items: old.items.filter((i) => keyOf(i) !== keyOf(line)),
      })),
    put: (line, editing) =>
      setDraft((old) => {
        const same = old.items.find((i) => keyOf(i) === keyOf(line));
        const keepsSize = !!editing && keyOf(editing) === keyOf(line);
        const next = {
          ...line,
          quantity: line.quantity + (same && !keepsSize ? same.quantity : 0),
        };
        const at = old.items.findIndex(
          (i) => editing && keyOf(i) === keyOf(editing),
        );
        const rest = old.items.filter(
          (i) =>
            keyOf(i) !== keyOf(line) &&
            !(editing && keyOf(i) === keyOf(editing)),
        );
        if (at >= 0) rest.splice(Math.min(at, rest.length), 0, next);
        else rest.push(next);
        return { ...old, items: rest };
      }),
  };
}

/** The order being made. */
export function useCart(): Cart {
  const { state } = useAdmin();
  const { draft, setDraft } = useDraft();
  const product = (id: string) => state.products.find((p) => p.id === id);
  const unit = (p: Product) => draftUnitPrice(state, draft, p);
  return cartOf(draft, setDraft, {
    product,
    name: (line) => product(line.productId)?.name ?? "Prenda",
    unit,
    stock: (p, size) => p.stock[size],
    price: (line) => {
      const p = product(line.productId);
      return p ? unit(p) * line.quantity : 0;
    },
  });
}

export function Round({
  icon: Icon,
  label,
  onPress,
  side,
  size = BAR_BUTTON,
  children,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  side?: "left" | "right";
  size?: number;
  children?: ReactNode;
}) {
  const look = useLook();
  const c = usePalette();
  return (
    <IconButton
      icon={Icon}
      label={label}
      size={size}
      barSide={side}
      background={c.dark ? "#222222" : look.card}
      color={c.ink}
      onPress={onPress}
    >
      {children}
    </IconButton>
  );
}

/** Size and units of a line: the same in the cart and in the form. */
export function SizeAndCount({
  line,
  color,
}: {
  line: Pick<Line, "size" | "quantity">;
  color: string;
}) {
  return (
    <View style={[space.row, { gap: 14 }]}>
      <T size={13} color={color}>{`Talla ${line.size}`}</T>
      <T size={13} color={color}>{`×${line.quantity}`}</T>
    </View>
  );
}

/** The wide black button of a panel. */
export function Wide({
  title,
  disabled = false,
  onPress,
}: {
  title: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const look = useLook();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        height: 52,
        borderRadius: 17,
        borderCurve: "continuous",
        backgroundColor: look.strong,
        opacity: disabled ? 0.35 : 1,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T size={15} weight="700" color={look.onStrong}>
        {title}
      </T>
    </Pressable>
  );
}

/** Size and quantity of a garment: for a new line, or to change one. */
/** The red of a warning (iOS system red). */
const RED = "#E5383B";

export function useGarmentPanel(cart: Cart, onDone?: () => void) {
  const look = useLook();
  const { show } = useFeedback();
  const [product, setProduct] = useState<Product | null>(null);
  const [editing, setEditing] = useState<Line | undefined>();
  const [size, setSize] = useState<Size>("M");
  const [quantity, setQuantity] = useState(1);
  // Mario (18/12): asking for more than there is says so, in red.
  const [warning, setWarning] = useState("");
  const left = product ? cart.left(product, size, editing) : 0;
  useEffect(() => {
    if (!warning) return;
    const timer = setTimeout(() => setWarning(""), 2400);
    return () => clearTimeout(timer);
  }, [warning]);

  const open = (p: Product) => {
    setProduct(p);
    setEditing(undefined);
    setWarning("");
    setQuantity(1);
    setSize(
      SIZES.find((s) => s === "M" && cart.left(p, s) > 0) ??
        SIZES.find((s) => cart.left(p, s) > 0) ??
        "M",
    );
  };
  const edit = (line: Line) => {
    const p = cart.product(line.productId);
    if (!p) return;
    setProduct(p);
    setWarning("");
    setEditing(line);
    setQuantity(line.quantity);
    setSize(line.size);
  };
  const close = () => {
    setProduct(null);
    onDone?.();
  };
  const confirm = () => {
    if (!product) return;
    // The minus down to none takes the garment out of the order.
    if (quantity < 1) {
      if (editing) cart.remove(editing);
      close();
      return;
    }
    if (quantity > left) {
      show({
        title: "Revisa la cantidad",
        message: "No hay suficientes existencias para esa talla.",
      });
      return;
    }
    cart.put({ productId: product.id, size, quantity }, editing);
    close();
  };
  const header = (
    <View style={[space.row, { gap: 14, marginBottom: 18 }]}>
      <Photo
        square
        uri={product?.images?.[0]}
        index={product?.photos?.[0]}
        size={62}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={20} weight="700" color={look.ink} lines={2}>
          {product?.name ?? ""}
        </T>
        <T size={14} weight="600" color={look.muted}>
          {product ? money(cart.unit(product, size)) : ""}
        </T>
      </View>
    </View>
  );
  const body = (
    <>
      <T size={17} weight="700" color={look.ink}>
        Talla
      </T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {SIZES.map((s) => {
          const available = product ? cart.left(product, s, editing) : 0;
          const picked = size === s && available > 0;
          return (
            <Pressable
              key={s}
              accessibilityRole="button"
              accessibilityLabel={`Talla ${s}`}
              accessibilityState={{ selected: picked, disabled: available <= 0 }}
              disabled={available <= 0}
              onPress={() => {
                setSize(s);
                setWarning("");
                setQuantity(1);
              }}
              style={{
                flex: 1,
                height: 44,
                borderRadius: 12,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: picked ? look.pickedLine : look.glassLine,
                backgroundColor: picked
                  ? look.pickedLine
                  : available > 0
                    ? look.glassRow
                    : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <T
                size={15}
                weight={picked ? "700" : "600"}
                color={
                  picked ? look.pickedInk : available > 0 ? look.ink : look.faint
                }
                style={
                  available > 0 ? null : { textDecorationLine: "line-through" }
                }
              >
                {s}
              </T>
            </Pressable>
          );
        })}
      </View>
      <View style={space.between}>
        <View>
          <T size={16} weight="700" color={look.ink}>
            Cantidad
          </T>
          {warning || left < 1 ? (
            <T size={12} weight="600" color={RED}>
              {warning || "No quedan unidades"}
            </T>
          ) : (
            <T size={12} weight="600" color={look.green}>
              {`${left} disponibles`}
            </T>
          )}
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: 141,
            height: 44,
            borderRadius: 14,
            borderCurve: "continuous",
            backgroundColor: look.glassRow,
          }}
        >
          <IconButton
            icon={Minus}
            motionDisabled
            label="Quitar una unidad"
            color={quantity > 0 ? look.ink : look.faint}
            onPress={() => setQuantity((q) => Math.max(0, q - 1))}
          />
          <T size={16} weight="700" color={look.ink}>
            {quantity}
          </T>
          <IconButton
            icon={Plus}
            motionDisabled
            label="Sumar una unidad"
            color={quantity < left ? look.ink : look.faint}
            onPress={() => {
              if (quantity >= left) setWarning("No hay más unidades");
              else setQuantity((q) => q + 1);
            }}
          />
        </View>
      </View>
      <View
        style={[
          space.between,
          { borderTopWidth: 1, borderColor: look.glassLine, paddingTop: 14 },
        ]}
      >
        <T size={14} weight="600" color={look.muted}>
          Importe
        </T>
        <T size={23} weight="800" color={look.ink}>
          {money(product ? cart.unit(product, size) * quantity : 0)}
        </T>
      </View>
      <Wide
        title={quantity < 1 ? (editing ? "Quitar del pedido" : "Cerrar") : editing ? "Guardar" : "Añadir"}
        disabled={quantity > 0 && left < 1}
        onPress={confirm}
      />
    </>
  );
  return { visible: !!product, open, edit, close, header, body };
}
