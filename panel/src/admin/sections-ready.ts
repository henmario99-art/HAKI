// Web only: what dock.web.tsx does for its bar, for barra-nueva.web.tsx.
import { router, type Href } from "expo-router";
import { useEffect } from "react";
import { useLaunchReady } from "./launch";

/** When the sections are made ready, and the calm they wait for (ms). */
const PRELOAD = { after: 1500, each: 320 };
const QUIET = 700;

/** The other sections are made ready while nothing is going on, so the first
 * time they are opened they are simply there. The first one is the one that
 * opens with the app. */
export function useSectionsReady(sections: readonly Href[]) {
  const ready = useLaunchReady();
  useEffect(() => {
    if (!ready) return;
    const rest = sections.slice(1);
    let touched = 0;
    const onTouch = () => (touched = performance.now());
    document.addEventListener("touchmove", onTouch, { passive: true });
    document.addEventListener("pointerdown", onTouch, { passive: true });
    let timer = 0;
    const next = () => {
      // Only with the tabs in sight: over another screen it would open on top.
      if (
        performance.now() - touched > QUIET &&
        rest.length &&
        !document.querySelector("[data-page-pushed]")
      )
        router.prefetch(rest.shift()!);
      if (rest.length) timer = window.setTimeout(next, PRELOAD.each);
      else stop();
    };
    const stop = () => {
      clearTimeout(timer);
      document.removeEventListener("touchmove", onTouch);
      document.removeEventListener("pointerdown", onTouch);
    };
    timer = window.setTimeout(next, PRELOAD.after);
    return stop;
  }, [ready, sections]);
}
