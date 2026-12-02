import { Platform, type ViewProps, type ViewStyle } from "react-native";

const isWeb = Platform.OS === "web";

/** A row of a long list. Web: it lights up while touched and while its screen
 * is open (page-stack.web.tsx)... */
export const listRow = (
  isWeb ? { dataSet: { row: "" } } : {}
) as Partial<ViewProps>;
/** ...and costs nothing while it is off screen: the browser neither lays out
 * nor paints it, however long the list is. */
export const listRowStyle = (
  isWeb
    ? { contentVisibility: "auto", containIntrinsicHeight: "auto 76px" }
    : {}
) as ViewStyle;

/** The rows of a header that go as it scrolls away (scroll-screen.web.tsx): the
 * one with its buttons, and its title below. */
export const headerFade = (
  isWeb ? { dataSet: { headerFade: "" } } : {}
) as Partial<ViewProps>;
export const titleFade = (
  isWeb ? { dataSet: { headerFade: "title" } } : {}
) as Partial<ViewProps>;
/** The filters under a header, which go before they meet its glass. */
export const headerChips = (
  isWeb ? { dataSet: { headerChips: "" } } : {}
) as Partial<ViewProps>;
/** Under a bar that stays: the week, which goes after the title, and the small
 * title that takes its place in the middle of the bar. */
export const headerWeek = (
  isWeb ? { dataSet: { headerWeek: "" } } : {}
) as Partial<ViewProps>;
export const barTitle = (
  isWeb ? { dataSet: { barTitle: "" } } : {}
) as Partial<ViewProps>;
