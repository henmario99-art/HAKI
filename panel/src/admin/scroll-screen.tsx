import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

export interface ScrollScreenProps {
  children: ReactNode;
  header: ReactNode;
  /** Over the header: it stays, and the header goes away under it. */
  bar?: ReactNode;
  /** Under the header, and the first thing to go as the list moves. */
  tail?: ReactNode;
  /** A new one starts the list again, unless it is at its top already. */
  listKey?: string;
  headerStyle: StyleProp<ViewStyle>;
  /** What stays in sight of the header under the status bar (pt). */
  retained: number;
  topInset: number;
  background: string;
  /** Colour of the scroll indicator. */
  ink: string;
  focused: boolean;
  paddingBottom: number;
  onSize: (height: number) => void;
  onUserScroll?: () => void;
  /** How far the line under the header sits below what stays (pt). */
  below?: number;
}

/** Web only (scroll-screen.web.tsx). */
export function ScrollScreen(_: ScrollScreenProps): ReactNode {
  return null;
}
