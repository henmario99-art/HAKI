import { Platform } from "react-native";

/** iPhone and iPad web only. Safari keeps a screen that was closed as its
 * "forward" page, and a sideways swipe from the right edge opens it again (a
 * new order, out of nowhere). It cannot be turned off from a page, so there is
 * never a page to go to: the app stays in a single browser entry and its own
 * stack of addresses is kept here. Going back inside the app is the app's own
 * gesture (page-stack.web.tsx). */
function keepOneEntry(history: History, target: EventTarget, address: () => string) {
  const replace = history.replaceState.bind(history);
  const stack: { state: unknown; url: string }[] = [
    { state: history.state, url: address() },
  ];
  let at = 0;
  const write = (state: unknown, url?: string | URL | null) => {
    replace(state, "", url);
    return { state, url: address() };
  };
  history.pushState = (state, _unused, url) => {
    stack.splice(at + 1);
    stack.push(write(state, url));
    at = stack.length - 1;
  };
  history.replaceState = (state, _unused, url) => {
    stack[at] = write(state, url);
  };
  history.go = (delta = 0) => {
    // Forward does not exist here, nor anything before the app.
    if (delta >= 0 || at + delta < 0) return;
    at += delta;
    stack.splice(at + 1);
    const entry = stack[at];
    replace(entry.state, "", entry.url);
    target.dispatchEvent(new PopStateEvent("popstate", { state: entry.state }));
  };
  history.back = () => history.go(-1);
  history.forward = () => {};
}

const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

if (Platform.OS === "web" && typeof window !== "undefined" && isApple())
  keepOneEntry(window.history, window, () => window.location.href);
