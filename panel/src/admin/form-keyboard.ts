import type { ComponentRef, RefObject } from "react";
import type { ScrollView } from "react-native";

/** The phone app: the screen itself makes room for the keyboard. */
export function useFormKeyboard(
  _list: RefObject<ComponentRef<typeof ScrollView> | null>,
  _foot: number,
) {}
