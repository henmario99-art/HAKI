/** The round buttons at the top of a screen (pt), as in the native bars
 * (measured on the owner's WhatsApp video, 08/12): 42 pt, 16 pt from the
 * edges, 11 pt apart. */
export const BAR_BUTTON = 42;
export const BAR_EDGE = 16;
export const BAR_GAP = 11;
/** A screen's title, on a line of its own under them. */
export const TITLE = { size: 20, height: 44, left: 4 };
/** Phone web, screens with a search bar under the title (Ventas, Gastos,
 * Cobros), measured on the WhatsApp video (08/12, iPhone of 393 pt): the
 * large title's capitals start 17 pt under the buttons and the search bar
 * 55 pt under them, 38 pt tall, 18 pt above the filters. While the list
 * moves, the title waits `pin` pt (the bar's height and 8 more) as the bar
 * loses height from below; then everything goes up together. */
export const LARGE_TITLE = { size: 32, top: 7, height: 55 };
export const SEARCH_BAR = { height: 38, below: 18, pin: 46 };
/** Phone web (Mario, 31/12): the list passes under a strip of glass, as in the
 * native bars (top-glass.web.tsx). `false` brings back what he chose on 17/12:
 * the page's own colour over the list and a thin line at its foot. */
export const TOP_GLASS = true;
