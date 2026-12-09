// Web. A screen whose header shrinks as the list moves under it, with nothing
// of it running in JavaScript: the header is sticky inside the list, so both
// move together on the compositor, bounce included. The list passes under
// glass that blurs and whitens little by little, like the native bars. With a
// bar, only the bar stays: the header goes away under it and leaves its title
// in the middle, smaller.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { ScrollView, View, type ViewStyle } from "react-native";
import { HeaderFocus } from "./header";
import type { ScrollScreenProps } from "./scroll-screen";

/** Length of the scroll indicator and how far it stays from what limits it. */
const THUMB = 40;
const AIR = 10;
/** How far below the header its glass fades out (pt). */
const TAIL = 34;
/** Scroll that brings the glass in, once the list passes under the header. */
const COMES = 22;
/** Scroll that takes the tail of the header away (pt). */
const TAIL_GOES = 20;
/** The part of the header's way up over which each of its rows goes: one after
 * the other, and both gone before the header is at its smallest. */
const GOES = { buttons: [0, 0.6], title: [0.22, 0.86] } as const;
/** Under a bar: scroll over which the big title goes, the small one comes, and
 * the week goes once it reaches the bar (pt). */
const UNDER_BAR = {
  title: [2, 24],
  small: [10, 30],
  rise: 7,
  /** What is left under the bar once the header is away. */
  air: 14,
} as const;
/** Under a bar, the week (or the search bar in its place) goes first, while
 * the title waits: its words fade over the first part of its way, then the
 * empty shape flattens into a line and is gone. */
const SQUASH = { words: 0.45, shape: [0.35, 1] } as const;
/** How much the title blurs on its way under the bar (px). */
const TITLE_BLUR = 6;
/** Scroll under the header over which the filters go, before the glass (pt). */
const CHIPS_GO = 16;
/** Height over which what leaves by the top of the page dissolves (pt). */
const DISSOLVES = 30;
/** Stillness after which a header left halfway goes to its nearest end (ms). */
const HALFWAY = 110;
const RESTS = 750;

const mask = (stops: string) => ({
  maskImage: `linear-gradient(to bottom, ${stops})`,
  WebkitMaskImage: `linear-gradient(to bottom, ${stops})`,
});
const blur = (size: number) => ({
  backdropFilter: `blur(${size}px)`,
  WebkitBackdropFilter: `blur(${size}px)`,
});

/** `#000` until `from` points before the end, and from there to nothing at `to`
 * points before it, without a corner anywhere the eye could catch. */
const dies = (from: number, to: number) =>
  [
    [0, 100],
    [0.2, 90],
    [0.4, 65],
    [0.6, 35],
    [0.8, 10],
    [1, 0],
  ]
    .map(
      ([at, left]) =>
        `rgba(0,0,0,${left / 100}) calc(100% - ${from + (to - from) * at}px)`,
    )
    .join(", ");

/** Glass: the list keeps showing under it, its shapes and colours, more and
 * more blurred towards the top, under a light wash of the page's own colour.
 * Only the very top, under the status bar, is nearly the page itself. */
function EdgeGlass({ background }: { background: string }) {
  const layer = { position: "absolute", inset: 0 } as const;
  const wash = (amount: number) =>
    `color-mix(in srgb, ${background} ${amount}%, transparent)`;
  const at = (before: number) => `calc(100% - ${before}px)`;
  return (
    <>
      <div style={{ ...layer, ...blur(2), ...mask(dies(TAIL - 6, 0)) }} />
      <div style={{ ...layer, ...blur(5), ...mask(dies(TAIL + 4, 8)) }} />
      <div style={{ ...layer, ...blur(10), ...mask(dies(TAIL + 16, TAIL - 6)) }} />
      <div style={{ ...layer, ...blur(18), ...mask(dies(TAIL + 30, TAIL + 4)) }} />
      <div
        style={{
          ...layer,
          backgroundImage: `linear-gradient(to bottom, ${wash(92)}, ${wash(72)} ${at(TAIL + 30)}, ${wash(52)} ${at(TAIL + 6)}, ${wash(36)} ${at(TAIL - 4)}, ${wash(20)} ${at(TAIL - 13)}, ${wash(9)} ${at(TAIL - 21)}, ${wash(3)} ${at(TAIL - 28)}, ${wash(0)})`,
        }}
      />
    </>
  );
}

export function ScrollScreen({
  children,
  header,
  bar,
  tail,
  listKey,
  headerStyle,
  retained,
  topInset,
  background,
  ink,
  focused,
  paddingBottom,
  onSize,
  onUserScroll,
}: ScrollScreenProps) {
  const [ownHeight, setHeight] = useState(0);
  const [barHeight, setBarHeight] = useState(0);
  const hasBar = !!bar;
  const height = hasBar && !barHeight ? 0 : ownHeight && ownHeight + barHeight;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const glass = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLDivElement>(null);
  const brim = useRef<HTMLDivElement>(null);
  const range = hasBar
    ? height && Math.max(0, ownHeight - UNDER_BAR.air)
    : height && retained
      ? Math.max(0, height - topInset - retained)
      : 0;

  useEffect(() => {
    const node = list.current?.getScrollableNode() as unknown as
      | HTMLElement
      | undefined;
    if (!node) return;
    const fading = [
      ...(hasBar
        ? []
        : node.querySelectorAll<HTMLElement>("[data-header-fade]")),
    ].map((row) => ({
      row,
      goes: row.dataset.headerFade === "title" ? GOES.title : GOES.buttons,
      left: -1,
    }));
    let timer = 0;
    let lit = false;
    let veil = -1;
    const last = node.querySelector<HTMLElement>("[data-header-tail]");
    // While the rows climb over it, the header waits in place.
    const waits = last?.offsetHeight ?? 0;
    let ended = -1;
    let chips: HTMLElement | null = null;
    let chipsLeft = 1;
    let edge = -1;
    const within = (value: number) => Math.min(1, Math.max(0, value));
    const part = (name: string) =>
      hasBar ? node.querySelector<HTMLElement>(`[data-${name}]`) : null;
    const big = part('header-fade="title"');
    const small = part("bar-title");
    const week = part("header-week");
    // What is written in it (the days, or the bar's icon and words), and the
    // bar's own shape.
    const words = week
      ? [...week.querySelectorAll<HTMLElement>("input, svg, [data-week-day]")]
      : [];
    const squashes = week?.offsetHeight ?? 0;
    if (week) week.style.transformOrigin = "50% 0";
    let passed = -1;
    /** How much of `from`–`to` is already scrolled. */
    const along = (top: number, [from, to]: readonly [number, number]) =>
      within((top - from) / (to - from));
    const fade = (el: HTMLElement | null, left: number) => {
      if (!el) return;
      el.style.opacity = left === 1 ? "" : `${left}`;
      el.style.visibility = left ? "" : "hidden";
    };
    const underBar = (top: number) => {
      // Past all of it nothing is written.
      const at = Math.min(top, range);
      if (at === passed) return;
      passed = at;
      // First the week goes, and the title waits where it is.
      const gone = squashes ? Math.min(at, squashes) : 0;
      const k = squashes ? gone / squashes : 1;
      if (week) {
        const shape = 1 - along(k, SQUASH.shape);
        week.style.transform = k
          ? `translateY(${gone}px) scaleY(${Math.max(shape, 0.001)})`
          : "";
        week.style.opacity = shape === 1 ? "" : `${Math.min(1, shape * 2.2)}`;
        week.style.visibility = shape ? "" : "hidden";
        const left = within(1 - k / SQUASH.words);
        for (const el of words) el.style.opacity = left === 1 ? "" : `${left}`;
      }
      if (big) big.style.transform = gone ? `translateY(${gone}px)` : "";
      // Then the title goes under the bar, blurring, and comes back small.
      const after = at - squashes;
      const titleLeft = 1 - along(after, UNDER_BAR.title);
      fade(big, titleLeft);
      if (big)
        big.style.filter =
          titleLeft === 1 ? "" : `blur(${(1 - titleLeft) * TITLE_BLUR}px)`;
      const come = along(after, UNDER_BAR.small);
      if (!small) return;
      small.style.opacity = `${come}`;
      small.style.transform = `translateY(${(1 - come) * UNDER_BAR.rise}px)`;
      small.style.visibility = come ? "visible" : "";
      small.style.pointerEvents = come > 0.6 ? "" : "none";
      small.ariaHidden = come > 0.6 ? "false" : "true";
    };
    const place = () => {
      const top = Math.max(0, node.scrollTop);
      if (hasBar) underBar(top);
      // Only what changes is written: most frames of a scroll write nothing.
      // Until the header is at its smallest, nothing passes under it.
      const under = top - range;
      const shade = within((hasBar ? top - 6 : under) / COMES);
      if (shade !== veil && glass.current) {
        veil = shade;
        glass.current.style.opacity = `${shade}`;
        glass.current.style.visibility = shade ? "" : "hidden";
      }
      const far = range > waits ? within((top - waits) / (range - waits)) : 0;
      // Under a bar nothing reaches the edge of the page.
      const soft = hasBar ? 0 : within(far * 8) * within((1 - far) * 8);
      if (soft !== edge && brim.current) {
        edge = soft;
        brim.current.style.opacity = `${soft}`;
        brim.current.style.visibility = soft ? "" : "hidden";
      }
      for (const part of fading) {
        const [from, to] = part.goes;
        const left = range ? within((to - far) / (to - from)) : 1;
        if (left === part.left) continue;
        part.left = left;
        part.row.style.opacity = left === 1 ? "" : `${left}`;
        part.row.style.visibility = left ? "" : "hidden";
      }
      const keep = within(1 - under / CHIPS_GO);
      if (keep !== chipsLeft || (chips && !chips.isConnected)) {
        chips = node.querySelector<HTMLElement>("[data-header-chips]");
        chipsLeft = keep;
        if (chips) {
          chips.style.opacity = keep === 1 ? "" : `${keep}`;
          chips.style.visibility = keep ? "" : "hidden";
        }
      }
      const rest = Math.max(0, 1 - top / TAIL_GOES);
      if (rest !== ended && last) {
        ended = rest;
        last.style.opacity = rest === 1 ? "" : `${rest}`;
        // Gone for fingers and the keyboard too.
        last.style.visibility = rest ? "" : "hidden";
      }
      return top;
    };
    const onScroll = () => {
      const top = place();
      const bar = thumb.current;
      const long = node.scrollHeight - node.clientHeight;
      if (!bar || long < 8) return;
      const from = Math.max(0, height - Math.min(range, top)) + AIR;
      const to = node.clientHeight - paddingBottom + 24 - AIR - THUMB;
      const at = Math.min(1, top / long);
      bar.style.transform = `translateY(${from + at * Math.max(0, to - from)}px)`;
      if (!lit) {
        lit = true;
        bar.style.opacity = ".3";
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        lit = false;
        bar.style.opacity = "0";
      }, RESTS);
    };
    // Left halfway, the header goes on to the nearest of its two ends.
    let fingers = 0;
    let still = 0;
    const settle = () => {
      if (fingers || !range) return;
      const top = node.scrollTop;
      const go = (to: number) => node.scroll({ top: to, behavior: "smooth" });
      if (top > 0.5 && top < range - 0.5) go(top < range / 2 ? 0 : range);
      // Nor are the filters left half gone.
      const under = top - range;
      if (chips?.isConnected && under > 0.5 && under < CHIPS_GO)
        go(range + (under < CHIPS_GO / 2 ? 0 : chips.offsetHeight));
    };
    const waitStill = () => {
      clearTimeout(still);
      still = window.setTimeout(settle, HALFWAY);
    };
    const moved = () => {
      onScroll();
      waitStill();
    };
    const onFingers = (event: TouchEvent) => {
      fingers = event.touches.length;
      if (fingers) clearTimeout(still);
      else waitStill();
    };
    place();
    const passive = { passive: true };
    node.addEventListener("scroll", moved, passive);
    const touches = ["touchstart", "touchend", "touchcancel"] as const;
    for (const type of touches) node.addEventListener(type, onFingers, passive);
    return () => {
      node.removeEventListener("scroll", moved);
      for (const type of touches) node.removeEventListener(type, onFingers);
      clearTimeout(timer);
      clearTimeout(still);
    };
  }, [hasBar, height, range, paddingBottom]);

  useLayoutEffect(() => {
    if (height) onSize(height);
  }, [height, onSize]);

  // Another list (a search, a filter) is read from its first row, with the
  // header as it was.
  const shownKey = useRef(listKey);
  useLayoutEffect(() => {
    if (shownKey.current === listKey) return;
    shownKey.current = listKey;
    const node = list.current?.getScrollableNode() as unknown as
      | HTMLElement
      | undefined;
    if (node && node.scrollTop > range) node.scrollTop = range;
  }, [listKey, range]);

  const edge = (
      <div
        ref={glass}
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: -TAIL,
          height:
            (hasBar ? barHeight : Math.min(height, topInset + retained)) + TAIL,
          zIndex: -1,
          pointerEvents: "none",
          visibility: "hidden",
        }}
      >
        <EdgeGlass background={background} />
      </div>
  );
  const own = (style?: ViewStyle) => (
    <HeaderFocus.Provider value={focused}>
      <View style={[headerStyle, { backgroundColor: "transparent" }, style]}>
        {header}
      </View>
    </HeaderFocus.Provider>
  );
  const body = (
    <>
      {edge}
      {own()}
    </>
  );

  return (
    <>
      <ScrollView
        ref={list}
        testID="calendar-scroll"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={onUserScroll}
        contentContainerStyle={{
          paddingBottom,
          // Always long enough to put the header away.
          minHeight: `calc(100% + ${range}px)` as unknown as number,
        }}
        style={{ flex: 1 }}
      >
        {hasBar && (
          <View
            onLayout={({ nativeEvent: { layout } }) => {
              if (layout.height > 0) setBarHeight(layout.height);
            }}
            style={
              [
                headerStyle,
                {
                  position: "sticky",
                  top: 0,
                  zIndex: 3,
                  paddingBottom: 0,
                  backgroundColor: "transparent",
                },
              ] as unknown as ViewStyle
            }
          >
            {edge}
            {bar}
          </View>
        )}
        <View
          testID="week-elastic-header"
          onLayout={({ nativeEvent: { layout } }) => {
            // A covered screen may report nothing: it keeps what it had.
            if (layout.height > 0) setHeight(layout.height);
          }}
          style={
            (hasBar
              ? { zIndex: 2 }
              : {
                  position: "sticky",
                  top: -range,
                  zIndex: 2,
                }) as unknown as ViewStyle
          }
        >
          {hasBar ? (
            own({ paddingTop: 0 })
          ) : tail ? (
            <>
              {/* Waits in place while the rows climb over the tail's room,
                  which so never shows empty; then it goes as any header. */}
              <div style={{ position: "sticky", top: 0, zIndex: 1 }}>
                {body}
              </div>
              <div data-header-tail="">{tail}</div>
            </>
          ) : (
            body
          )}
        </View>
        {children}
      </ScrollView>
      {/* What leaves by the top of the page dissolves there, on its way only:
          the page ends in a straight line under the status bar. */}
      <div
        ref={brim}
        aria-hidden
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: DISSOLVES,
          zIndex: 3,
          pointerEvents: "none",
          visibility: "hidden",
          backgroundImage: `linear-gradient(to bottom, ${background}, color-mix(in srgb, ${background} 62%, transparent) 40%, color-mix(in srgb, ${background} 20%, transparent) 75%, color-mix(in srgb, ${background} 0%, transparent))`,
        }}
      />
      <div
        ref={thumb}
        aria-hidden
        style={{
          position: "absolute",
          top: 0,
          right: 3,
          width: 2.5,
          height: THUMB,
          borderRadius: 1.25,
          backgroundColor: ink,
          opacity: 0,
          zIndex: 3,
          pointerEvents: "none",
          transition: "opacity .22s",
        }}
      />
    </>
  );
}
