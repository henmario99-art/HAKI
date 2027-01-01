import type { RefObject } from "react";

export type ButtonGlassLook = {
  /** The glass's own colour, and the page's plain one under everything it
   * shows: both "#RRGGBB". */
  tint: string;
  background: string;
  dark: boolean;
};

/** Native: the button's own glass already bends what is behind it. */
export function useButtonGlass(_ref: RefObject<unknown>, _look: ButtonGlassLook) {}
