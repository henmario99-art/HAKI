// Web. The sections of a screen come in one after another, all of it CSS: the
// screen only says when, on its root, and nothing renders or runs meanwhile.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { entranceMs, useLaunchReady } from "./launch";

/** The screen under the launch screen shows at once; a screen opened later
 * comes in quickly. */
let launched = false;

export const ENTRANCE_CSS = `
@keyframes haki-entrance { from { opacity: 0; transform: translateY(10px); } }
@keyframes haki-entrance-soft { from { opacity: 0; } }
[data-entrance-root="wait"] [data-entrance] { opacity: 0; }
[data-entrance-root="play"] [data-entrance] { animation: haki-entrance .32s cubic-bezier(.22,1,.36,1) backwards; animation-delay: var(--entrance); }
[data-entrance-root="quick"] [data-entrance] { animation: haki-entrance .2s cubic-bezier(.22,1,.36,1) backwards; animation-delay: calc(var(--entrance) * .16); }
@media (prefers-reduced-motion: reduce) { [data-entrance-root] [data-entrance] { animation-name: haki-entrance-soft; } }
`;

export function ScreenEntrance({
  focused,
  children,
}: {
  focused: boolean;
  children: ReactNode;
}) {
  const ready = useLaunchReady();
  const root = useRef<HTMLDivElement>(null);
  // Once, the first time the screen is shown: coming back to it shows it
  // already loaded, like a native app.
  const played = useRef(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || played.current || !ready || !focused) return;
    played.current = true;
    // The screen under the launch screen is simply there when the white goes,
    // as WhatsApp's chats are: it does not come in.
    if (!launched) {
      launched = true;
      delete el.dataset.entranceRoot;
      return;
    }
    el.dataset.entranceRoot = "quick";
    // What is added later does not come in.
    setTimeout(() => delete el.dataset.entranceRoot, entranceMs + 80);
  }, [focused, ready]);
  return (
    <div ref={root} data-entrance-root="wait" style={{ display: "contents" }}>
      {children}
    </div>
  );
}

export function EntranceSection({
  delay,
  style,
  children,
}: {
  delay: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    <View
      testID="entrance-section"
      {...({ dataSet: { entrance: "" } } as object)}
      style={[style, { "--entrance": `${delay}ms` } as ViewStyle]}
    >
      {children}
    </View>
  );
}
