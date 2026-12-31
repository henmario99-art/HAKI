import { router, usePathname, type Href } from "expo-router";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProfileImage } from "./avatar";
import { Control, type Settings } from "./barra-nueva-control";
import { CAPSULE, planOf } from "./barra-nueva-movimiento";
import { DockIcon, type DockIconName } from "./dock-icons";
import { Dock } from "./dock.web";
import { useMotion } from "./motion";
import { useSectionsReady } from "./sections-ready";
import { useAdmin, usePalette } from "./store";

const items: [string, Href, DockIconName][] = [
  ["Ventas", "/", "bag"],
  ["Inventario", "/inventario", "box"],
  ["Cobros", "/cobros", "card"],
  ["Gastos", "/gastos", "receipt"],
  ["Perfil", "/perfil", "person"],
];
const SECTIONS = items.map(([, href]) => href);
/** Widths of those names at 10.4 pt DM Sans semibold. */
const LABELS = [36, 52, 37, 36, 26];
/** The native bar on a 390 pt phone: 354 x 58, and where things sit in it. */
const SIZE = { most: 430, side: 18, height: 58 };
/** The native bar is as tall, and its names as large, on any iPhone: only a
 * window narrower than any of them (375 pt) makes ours smaller. */
const FULL = 375 - SIZE.side * 2;
const ICON = { size: 25, middle: 22 };
const NAME = { size: 10.4, line: 12, top: 35.6 };
const FONT = '"DM Sans", system-ui, sans-serif';
const bottomOf = (inset: number) => Math.max(18, inset - 15);

const CSS = `
.haki-nueva-tab { position: absolute; top: 0; bottom: 0; appearance: none; -webkit-appearance: none; background: none; border: 0; margin: 0; padding: 0; cursor: pointer; touch-action: none; color: inherit; font: inherit; border-radius: 999px; -webkit-tap-highlight-color: transparent; }
.haki-nueva-tab:focus { outline: none; }
.haki-nueva-tab:focus-visible { outline: 2px solid currentColor; outline-offset: -5px; }
.haki-nueva { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.haki-nueva[data-glass] .haki-nueva-own { visibility: hidden; }
html:not([data-paging]) nav[data-dock-under] { visibility: hidden; }
html:not([data-paging]) nav[data-dock-under] * { visibility: hidden !important; pointer-events: none !important; touch-action: auto !important; }
`;

const canDraw = () => {
  if (matchMedia("(prefers-reduced-transparency: reduce)").matches) return false;
  const gl = document.createElement("canvas").getContext("webgl2");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return !!gl;
};

/** The bottom bar with the glass and the motion of the native one, read frame
 * by frame on Mario's videos (29/12). Without WebGL 2, or asked for less
 * transparency, the bar there was (dock.web.tsx). */
export function BarraNueva() {
  const [draws] = useState(canDraw);
  return draws ? <Glass /> : <Dock />;
}

function Glass() {
  const c = usePalette();
  const { animate } = useMotion();
  const photo = useAdmin().state.profile.photo;
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Under a pushed screen (an order) the bar keeps its section.
  const section = items.findIndex(([, href]) => href === path);
  const [active, setActive] = useState(Math.max(0, section));
  if (section >= 0 && section !== active) setActive(section);

  const barWidth = Math.min(SIZE.most, width - SIZE.side * 2);
  const scale = Math.min(1, Math.max(0.84, barWidth / FULL));
  const height = SIZE.height * scale;
  const plan = useMemo(
    () =>
      planOf(barWidth, height, scale, LABELS, {
        middle: ICON.middle * scale,
        foot: NAME.top * scale,
      }),
    [barWidth, height, scale],
  );

  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const plain = useRef<HTMLDivElement>(null);
  const full = useRef<HTMLDivElement>(null);
  const control = useRef<Control | null>(null);

  const settings: Settings = {
    plan,
    active,
    animate,
    dark: c.dark,
    background: c.bg,
    look: `${c.bg} ${c.ink} ${photo ?? ""}`,
    // As the native one does (Mario, 30/12: "Déjala como nativa"). With false
    // the page is bent only under the bubble, as he had asked on 14/12.
    bendsAtRest: true,
    choose: (index) => {
      const href = items[index][1];
      if (href !== path) router.navigate(href);
    },
  };
  useLayoutEffect(() => {
    if (control.current) return control.current.update(settings);
    if (!frame.current || !canvas.current || !plain.current || !full.current)
      return;
    control.current = new Control(
      {
        frame: frame.current,
        canvas: canvas.current,
        plain: plain.current,
        full: full.current,
      },
      settings,
    );
    // Whoever measures it against the videos reaches it here.
    if (__DEV__)
      (canvas.current as unknown as { control: Control }).control =
        control.current;
  });
  useEffect(
    () => () => {
      control.current?.dispose();
      control.current = null;
    },
    [],
  );
  useSectionsReady(SECTIONS);

  const row: CSSProperties = {
    position: "absolute",
    inset: 0,
    color: c.ink,
    fontFamily: FONT,
    fontWeight: 600,
    fontSize: NAME.size * scale,
    lineHeight: `${NAME.line * scale}px`,
  };
  const size = ICON.size * scale;
  const face = (i: number, filled: boolean) =>
    items[i][2] === "person" && photo ? (
      <ProfileImage
        size={size - 2}
        ring={filled ? "currentColor" : undefined}
      />
    ) : (
      <DockIcon
        name={items[i][2]}
        size={size}
        color="currentColor"
        filled={filled}
      />
    );
  /** Icon and name of a tab, about its own middle. */
  const picture = (i: number, filled: boolean) => (
    <div
      key={items[i][0]}
      style={{
        position: "absolute",
        left: plan.centres[i] - 50,
        width: 100,
        top: 0,
        bottom: 0,
        textAlign: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: ICON.middle * scale - size / 2,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {face(i, filled)}
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: NAME.top * scale,
          whiteSpace: "nowrap",
        }}
      >
        {items[i][0]}
      </div>
    </div>
  );
  const filter = "blur(2px) saturate(1.7)";
  const capsule = CAPSULE.height * scale;

  return (
    <nav
      aria-label="Secciones"
      data-dock=""
      // Under a pushed screen it is out of sight and takes no touch: on the
      // iPhone its touch-action swallowed the taps on that screen's own button
      // at the bottom (dock.web.tsx, VERUM, 20/12).
      {...(section < 0 ? { "data-dock-under": "" } : {})}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: bottomOf(insets.bottom),
        height,
        overflowX: "clip",
        overflowY: "visible",
        pointerEvents: "none",
      }}
    >
      <style href="haki-nueva" precedence="default">
        {CSS}
      </style>
      <div
        ref={frame}
        className="haki-nueva"
        data-testid="barra-nueva"
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          marginLeft: -barWidth / 2,
          width: barWidth,
          height,
          touchAction: "none",
          pointerEvents: "auto",
        }}
      >
        {/* Seen only while nothing is drawn: plain live glass. */}
        <div
          aria-hidden
          className="haki-nueva-own"
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: 999,
            backdropFilter: filter,
            WebkitBackdropFilter: filter,
            background: c.dark ? "rgba(60,60,60,.56)" : "rgba(255,255,255,.56)",
            boxShadow: c.dark
              ? "inset 0 0 0 .5px rgba(255,255,255,.2), 0 5px 20px rgba(0,0,0,.28)"
              : "inset 0 0 0 .5px rgba(0,0,0,.1), 0 5px 20px rgba(0,0,0,.04)",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: plan.centres[active] - plan.widths[active] / 2,
              width: plan.widths[active],
              top: (height - capsule) / 2 - 0.5 * scale,
              height: capsule,
              borderRadius: 999,
              background: c.dark ? "rgba(0,0,0,.5)" : "rgba(0,0,0,.095)",
            }}
          />
        </div>
        <canvas
          ref={canvas}
          aria-hidden
          data-testid="barra-nueva-vidrio"
          style={{ position: "absolute", opacity: 0, pointerEvents: "none" }}
        />
        <div
          aria-hidden
          className="haki-nueva-own"
          style={{ ...row, pointerEvents: "none" }}
        >
          {items.map((_, i) => picture(i, i === active))}
        </div>
        {/* Pictured for the glass, never seen themselves. */}
        <div
          aria-hidden
          style={{
            position: "absolute",
            inset: 0,
            clipPath: "inset(50%)",
            // Out of the pictures others take of the page, too.
            opacity: 0,
            pointerEvents: "none",
          }}
        >
          <div ref={plain} style={row}>
            {items.map((_, i) => picture(i, false))}
          </div>
          <div ref={full} style={row}>
            {items.map((_, i) => picture(i, true))}
          </div>
        </div>
        {/* What a finger, the keyboard or a screen reader finds. */}
        <div style={{ position: "absolute", inset: 0, color: c.ink }}>
          {items.map(([name], i) => (
            <button
              key={name}
              type="button"
              className="haki-nueva-tab"
              aria-label={name}
              aria-current={i === active ? "page" : undefined}
              style={{
                left: plan.bounds[i][0],
                width: plan.bounds[i][1] - plan.bounds[i][0],
              }}
              onClick={() => control.current?.press(i)}
            />
          ))}
        </div>
      </div>
    </nav>
  );
}
