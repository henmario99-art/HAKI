// Web. A form and the keyboard of the iPhone, like in a native app: the
// keyboard comes over the page, which stays where it is, and the list of the
// form moves only what is needed to keep the field being written in sight.
// Left to itself, Safari slides the whole page up, and that would be a second
// thing moving. Outside React: nothing renders while the keyboard moves.
import { useEffect, useRef, type ComponentRef, type RefObject } from "react";
import type { ScrollView } from "react-native";

/** Air between a field and the keyboard, where its own bar may float (pt). */
const AIR = 34;
/** Air over a field (its label is there), and the fade over the keyboard. */
const ABOVE = 30;
const FADE = 22;
/** The part of the screen the keyboard takes, until it has been seen once. */
const GUESS = 0.42;
/** By when the keyboard is up, and the list is back where it was (ms). */
const UP = 520;
const BACK = 420;

/** The height it had the last time. */
let known = 0;

/** `foot`: what is under the list, down to the edge of the screen (pt). */
export function useFormKeyboard(
  list: RefObject<ComponentRef<typeof ScrollView> | null>,
  foot: number,
) {
  const under = useRef(foot);
  useEffect(() => {
    under.current = foot;
  }, [foot]);
  useEffect(() => {
    const view = window.visualViewport;
    const node = list.current?.getScrollableNode() as unknown as
      | HTMLElement
      | undefined;
    const content = node?.firstElementChild as HTMLElement | null | undefined;
    if (!view || !node || !content) return;
    let active = false;
    /** Where the list was before the first field. */
    let saved = 0;
    let covered = 0;
    let leaving = 0;
    let settled = 0;
    let cleared = 0;

    // `scroll`, not `scrollTo`: that one, on this node, is React Native's.
    const writing = (el: EventTarget | null): el is HTMLElement =>
      el instanceof HTMLElement &&
      node.contains(el) &&
      el.matches("input, textarea");
    const measured = () =>
      Math.max(0, window.innerHeight - view.height - view.offsetTop);
    /** Room at the end of the list for what the keyboard covers of it. */
    const cover = (height: number) => {
      covered = height;
      const room = height ? Math.max(0, height + AIR - under.current) : 0;
      content.style.paddingBottom = room ? `${room}px` : "";
    };
    /** Nothing shows behind the bar of the keyboard. */
    const fade = (on: boolean) => {
      const hidden = Math.max(0, covered - under.current);
      const look =
        on && covered
          ? `linear-gradient(to top, transparent ${hidden}px, #000 ${hidden + FADE}px)`
          : "";
      node.style.setProperty("mask-image", look);
      node.style.setProperty("-webkit-mask-image", look);
    };
    const reveal = () => {
      const el = document.activeElement;
      if (!active || !writing(el) || !covered) return;
      const field = el.getBoundingClientRect();
      let low = field.bottom;
      // The places suggested for a destination are read with it.
      if (el.getAttribute("aria-label") === "Destino")
        low = Math.max(
          low,
          node
            .querySelector('[data-testid="agency-suggestions"]')
            ?.getBoundingClientRect().bottom ?? 0,
        );
      const edge = window.innerHeight - covered - AIR;
      const highest = field.top - ABOVE - node.getBoundingClientRect().top;
      const by = low > edge ? Math.min(low - edge, highest) : Math.min(0, highest);
      if (Math.abs(by) > 1)
        node.scroll({ top: node.scrollTop + by, behavior: "smooth" });
    };
    /** Safari looks for the field as it takes the focus, and slides the page
     * to it: for that instant it finds it at the top of the page already. */
    const steady = (el: HTMLElement) => {
      const own = el.style.transform;
      el.style.transform = "translateY(-2000px)";
      requestAnimationFrame(() => {
        el.style.transform = own;
        reveal();
      });
    };
    const still = () => {
      if (active && (window.scrollY || view.offsetTop)) window.scrollTo(0, 0);
    };

    const onFocus = (event: FocusEvent) => {
      if (!writing(event.target)) return;
      clearTimeout(leaving);
      clearTimeout(cleared);
      clearTimeout(settled);
      if (!active) {
        active = true;
        saved = node.scrollTop;
      }
      if (navigator.maxTouchPoints > 0) {
        if (!covered) cover(known || Math.round(window.innerHeight * GUESS));
        steady(event.target);
      }
      settled = window.setTimeout(onResize, UP);
    };
    const onBlur = () => {
      clearTimeout(leaving);
      // Straight to another field: the keyboard stays.
      leaving = window.setTimeout(() => {
        if (writing(document.activeElement)) return;
        clearTimeout(settled);
        active = false;
        fade(false);
        node.scroll({ top: saved, behavior: "smooth" });
        cleared = window.setTimeout(() => cover(0), BACK);
      }, 30);
    };
    const onResize = () => {
      if (!active) return;
      const height = measured();
      // Still on its way up.
      if (height < 120 && performance.now() < blind) return;
      if (height > 120) known = height;
      cover(height > 120 ? height : 0);
      fade(height > 120);
      still();
      reveal();
    };
    let blind = 0;
    const onFirst = (event: FocusEvent) => {
      if (writing(event.target)) blind = performance.now() + UP - 20;
    };
    // Suggestions come and go under the field.
    const grown = new ResizeObserver(() => reveal());
    grown.observe(content.firstElementChild ?? content);
    node.addEventListener("focusin", onFirst);
    node.addEventListener("focusin", onFocus);
    node.addEventListener("focusout", onBlur);
    view.addEventListener("resize", onResize);
    view.addEventListener("scroll", still);
    window.addEventListener("scroll", still, { passive: true });
    return () => {
      for (const timer of [leaving, settled, cleared]) clearTimeout(timer);
      grown.disconnect();
      node.removeEventListener("focusin", onFirst);
      node.removeEventListener("focusin", onFocus);
      node.removeEventListener("focusout", onBlur);
      view.removeEventListener("resize", onResize);
      view.removeEventListener("scroll", still);
      window.removeEventListener("scroll", still);
      cover(0);
      fade(false);
    };
  }, [list]);
}
