import type { RefObject } from "react";

export type ButtonGlassLook = {
  /** The glass's own veil, as in GlassSurface: red, green, blue (0–255), alpha. */
  tint: readonly [number, number, number, number];
  /** The page's plain colour, under everything it shows. */
  background: string;
  dark: boolean;
};

/** Native: the button's own glass already bends what is behind it. */
export function useButtonGlass(_ref: RefObject<unknown>, _look: ButtonGlassLook) {}
