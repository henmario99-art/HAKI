import { useEffect, useId } from "react";
import { Platform } from "react-native";
import {
  runOnJS,
  useAnimatedReaction,
  type SharedValue,
} from "react-native-reanimated";
import { setTopVeil } from "./native-feel";

/** Shades of the status bar between none and the whole veil. */
const STEPS = 12;

/** Web: the status bar darkens with the veil of a panel, `amount` of 0 to 1. */
export function useTopVeil(color: string, amount: SharedValue<number>) {
  const id = useId();
  useAnimatedReaction(
    () => Math.round(amount.get() * STEPS) / STEPS,
    (now, before) => {
      if (Platform.OS === "web" && now !== before)
        runOnJS(setTopVeil)(id, color, now);
    },
    [color, id],
  );
  useEffect(() => () => setTopVeil(id, color, 0), [color, id]);
}
