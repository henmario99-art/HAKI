// Mario (18/12): the garments, in Inventario and in a new order, as squares in
// rows of two or three, so there is less to scroll. A sold-out garment is
// grey; in a new order it cannot be chosen.
import { Check } from "@/admin/icons";
import { memo, useState } from "react";
import { View } from "react-native";
import { garmentName, money, SIZES, type Product } from "./model";
import { MotionPressable as Pressable } from "./motion";
import { useLook } from "./order-parts";
import { usePalette } from "./store";
import { Photo, T } from "./ui";

/** Room between the squares, and from the edges of the screen (pt). */
const GAP = 10;

/** How many squares fit in a row of this width: three on a phone, more on a
 * wide window, never less than two. */
export const gridColumns = (width: number) => Math.max(2, Math.min(5, Math.floor((width + GAP) / 106)));

export function GarmentGrid({
  products,
  price,
  chosen,
  onPress,
  soldOutLocked = false,
  edge = 16,
}: {
  products: Product[];
  /** What it sells for now (store discount included). */
  price: (p: Product) => number;
  /** Units already in the order (new order only). */
  chosen?: (p: Product) => number;
  onPress: (p: Product) => void;
  /** New order: a sold-out garment cannot be chosen. */
  soldOutLocked?: boolean;
  /** Room on the left and right of the grid. */
  edge?: number;
}) {
  const [width, setWidth] = useState(0);
  const columns = gridColumns(width - edge * 2);
  const size = width ? Math.floor((width - edge * 2 - GAP * (columns - 1)) / columns) : 0;
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: edge, columnGap: GAP, rowGap: 14 }}
    >
      {size > 0 &&
        products.map((p) => (
          <GarmentSquare
            key={p.id}
            product={p}
            size={size}
            price={price(p)}
            chosen={chosen?.(p) ?? 0}
            onPress={onPress}
            locked={soldOutLocked}
          />
        ))}
    </View>
  );
}

const GarmentSquare = memo(function GarmentSquare({
  product: p,
  size,
  price,
  chosen,
  onPress,
  locked,
}: {
  product: Product;
  size: number;
  price: number;
  chosen: number;
  onPress: (p: Product) => void;
  locked: boolean;
}) {
  const c = usePalette();
  const look = useLook();
  const sizes = SIZES.filter((s) => p.stock[s] > 0).join(", ");
  const soldOut = !sizes;
  const name = garmentName(p.name);
  return (
    <Pressable
      calm
      disabled={soldOut && locked}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${money(price)}, ${soldOut ? "agotada" : `tallas ${sizes}`}${chosen ? `, ${chosen} en el pedido` : ""}`}
      accessibilityState={{ disabled: soldOut && locked }}
      onPress={() => onPress(p)}
      style={{ width: size, gap: 6, opacity: soldOut ? 0.42 : 1 }}
    >
      <View style={[{ width: size, height: size, borderRadius: 14, overflow: "hidden", backgroundColor: c.subtle }, soldOut ? GREY : null]}>
        <Photo square uri={p.images?.[0]} index={p.photos[0]} size={size} />
        {chosen > 0 && (
          <View
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              minWidth: 24,
              height: 24,
              paddingHorizontal: 6,
              borderRadius: 12,
              backgroundColor: look.picked,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {chosen > 1 ? (
              <T size={12} weight="800" color={look.pickedInk}>{chosen}</T>
            ) : (
              <Check size={14} color={look.pickedInk} strokeWidth={2.6} />
            )}
          </View>
        )}
      </View>
      <View style={{ gap: 2, paddingHorizontal: 2 }}>
        <T size={13} weight="600" lines={1}>{name}</T>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
          <T size={13} weight="700">{money(price)}</T>
          {price < p.price && (
            <T size={11} color={c.muted} style={{ textDecorationLine: "line-through" }}>{money(p.price)}</T>
          )}
        </View>
        <T size={12} color={c.muted} lines={1}>{soldOut ? "Agotada" : sizes}</T>
      </View>
    </Pressable>
  );
});

/** The photo of a sold-out garment, without its colours (web). */
const GREY = { filter: "grayscale(1)" } as object;
