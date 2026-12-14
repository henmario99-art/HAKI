import { router, usePathname, type Href } from "expo-router";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProfileImage } from "./avatar";
import { DARK_GLASS, GLASS_MARGIN, glassTint, SATURATION } from "./dock-glass";
import { DockIcon, type DockIconName } from "./dock-icons";
import {
  BAR,
  DockMotion,
  REST_HEIGHT,
  dockLayout,
  type DockSettings,
} from "./dock-motion";
import { useLaunchReady } from "./launch";
import { useMotion } from "./motion";
import { useAdmin, usePalette } from "./store";

const items: [string, Href, DockIconName][] = [
  ["Ventas", "/", "bag"],
  ["Inventario", "/inventario", "box"],
  ["Gastos", "/gastos", "receipt"],
  ["Cobros", "/cobros", "card"],
  ["Perfil", "/perfil", "person"],
];
/** Widths of those labels at 10.5 pt DM Sans semibold. */
const LABELS = [36, 52, 36, 37, 26];
const ICON = 27;
const LABEL = { size: 10.5, line: 12.6, gap: 1.9 };

/** When the sections are made ready, and the calm they wait for (ms). */
const PRELOAD = { after: 1500, each: 320 };
const QUIET = 700;

const sectionOf = (path: string) =>
  items.findIndex(([, href]) => href === path);

/** Like WhatsApp's bar: about 19 pt over the screen's bottom edge on an
 * iPhone with a home indicator (Mario's captures of 11/12: 35 px of 1600). */
const dockBottom = (inset: number) => Math.max(18, inset - 15);

const CSS = `
.haki-dock-tab { appearance: none; -webkit-appearance: none; background: none; border: 0; margin: 0; cursor: pointer; touch-action: none; color: inherit; font: inherit; }
.haki-dock-tab, .haki-dock-copy { position: absolute; top: 0; bottom: 0; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; border-radius: 999px; }
.haki-dock-tab:focus { outline: none; }
.haki-dock-tab:focus-visible { outline: 2px solid currentColor; outline-offset: -5px; }
.haki-dock-icon { display: grid; place-items: center; }
.haki-dock-icon > * { grid-area: 1 / 1; display: grid; }
.haki-dock-filled { visibility: hidden; }
[aria-current="page"] .haki-dock-filled { visibility: visible; }
[aria-current="page"] .haki-dock-plain { visibility: hidden; }
[data-held] .haki-dock-filled { visibility: hidden; }
[data-held] .haki-dock-plain { visibility: visible; }
.haki-dock-glass { -webkit-backdrop-filter: blur(0.5px) saturate(${SATURATION}); backdrop-filter: blur(0.5px) saturate(${SATURATION}); }
.haki-dock-rim { -webkit-backdrop-filter: blur(2px) saturate(1.8) brightness(1.06); backdrop-filter: blur(2px) saturate(1.8) brightness(1.06); -webkit-mask-image: linear-gradient(to bottom, #000, transparent 8px, transparent calc(100% - 8px), #000), linear-gradient(to right, #000, transparent 14px, transparent calc(100% - 14px), #000); mask-image: linear-gradient(to bottom, #000, transparent 8px, transparent calc(100% - 8px), #000), linear-gradient(to right, #000, transparent 14px, transparent calc(100% - 14px), #000); }
@media (prefers-reduced-transparency: reduce) { .haki-dock-glass { background: var(--haki-dock-solid) !important; } .haki-dock-rim { display: none; } }
.haki-dock-shine { box-shadow: inset var(--haki-sx, .7px) var(--haki-sy, 1.22px) 1px -.3px rgba(255,255,255,var(--haki-sa)), inset calc(var(--haki-sx, .7px) * -.7) calc(var(--haki-sy, 1.22px) * -.7) 1px -.3px rgba(255,255,255,var(--haki-sb)); }
`;

/** Phone web: a floating glass bar like the native iOS one. Its middle is the
 * page's own live glass; its edge bends the page under it, at rest too, and
 * the capsule that travels over it refracts. */
export function Dock() {
  const c = usePalette();
  const { animate } = useMotion();
  const hasPhoto = !!useAdmin().state.profile.photo;
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Under a pushed screen (an order) the bar keeps its section.
  const section = sectionOf(path);
  const [active, setActive] = useState(Math.max(0, section));
  if (section >= 0 && section !== active) setActive(section);

  const barWidth = Math.min(BAR.maxWidth, width - BAR.side * 2);
  const scale = Math.min(1.1, Math.max(0.86, barWidth / BAR.width));
  const barHeight = BAR.height * scale;
  const layout = dockLayout(barWidth, scale, LABELS);
  const iconSize = ICON * scale;

  const frame = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const ink = useRef<HTMLDivElement>(null);
  const capsule = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = useRef<DockMotion | null>(null);

  const open = (index: number) => {
    const href = items[index][1];
    if (href !== path) router.navigate(href);
  };
  const settings: DockSettings = {
    layout,
    active,
    animate,
    dark: c.dark,
    background: c.bg,
    scale,
    barWidth,
    // Mario (14/12): scrolling, the page under the bar is not bent; the bubble
    // is still glass when touched or dragged.
    refractRest: false,
    open,
  };
  useLayoutEffect(() => {
    if (motion.current) motion.current.update(settings);
    else if (
      frame.current &&
      bar.current &&
      ink.current &&
      capsule.current &&
      canvas.current
    )
      motion.current = new DockMotion(
        {
          frame: frame.current,
          bar: bar.current,
          ink: ink.current,
          capsule: capsule.current,
          canvas: canvas.current,
        },
        settings,
      );
  });
  useEffect(
    () => () => {
      motion.current?.dispose();
      motion.current = null;
    },
    [],
  );

  // The other sections are made ready while nothing is going on, so the first
  // time they are opened they are simply there.
  const ready = useLaunchReady();
  useEffect(() => {
    if (!ready) return;
    const rest = items.slice(1).map(([, href]) => href);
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
  }, [ready]);

  const fill: CSSProperties = {
    position: "absolute",
    inset: 0,
    borderRadius: 999,
  };
  const row: CSSProperties = {
    position: "absolute",
    inset: 0,
    // Above the refraction at rest (dock-motion.ts lifts it over them when held).
    zIndex: 1,
    color: c.ink,
    fontFamily: '"DM Sans", system-ui, sans-serif',
    fontWeight: 600,
    fontSize: LABEL.size * scale,
    lineHeight: LABEL.line / LABEL.size,
  };
  const glass = {
    ...fill,
    "--haki-dock-solid": c.dark ? "#363636" : "#FFFFFF",
    background: c.dark
      ? `rgba(${DARK_GLASS.join(",")},${glassTint(true)})`
      : `rgba(255,255,255,${glassTint(false)})`,
    boxShadow: c.dark
      ? "0 0 0 .5px rgba(255,255,255,.3), 0 6px 22px rgba(0,0,0,.35)"
      : "0 0 0 .33px rgba(0,0,0,.12), 0 .5px .4px rgba(0,0,0,.12), 0 8px 26px rgba(0,0,0,.07)",
  } as CSSProperties;

  const iconBox: CSSProperties = {
    width: iconSize,
    height: iconSize,
    // Icon and label together sit a little below the middle.
    marginTop: 3.2 * scale,
  };
  // Laid out like the icons, so its label lines up with the others.
  const photo = (selected: boolean) => (
    <span
      style={{
        overflow: "hidden",
        width: iconSize - 2,
        height: iconSize - 2,
        margin: 1,
      }}
    >
      <ProfileImage size={iconSize - 2} ring={selected ? c.ink : undefined} />
    </span>
  );
  const face = (i: number, filled: boolean) => {
    const [, , name] = items[i];
    if (name === "person" && hasPhoto) return photo(filled);
    return (
      <DockIcon name={name} size={iconSize} color={c.ink} filled={filled} />
    );
  };
  const label = (i: number) => (
    <span style={{ marginTop: LABEL.gap * scale, whiteSpace: "nowrap" }}>
      {items[i][0]}
    </span>
  );

  // Content sits on the tab's own centre, not on its touch area's.
  const cell = (i: number): CSSProperties => {
    const [left, right] = layout.bounds[i];
    const lean = layout.centres[i] * 2 - left - right;
    return {
      left,
      width: right - left,
      padding: 0,
      paddingLeft: Math.max(0, lean),
      paddingRight: Math.max(0, -lean),
    };
  };

  return (
    <nav
      aria-label="Secciones"
      data-dock=""
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: dockBottom(insets.bottom),
        height: barHeight,
        // The held lens may reach past the screen edge.
        overflowX: "clip",
        overflowY: "visible",
        pointerEvents: "none",
      }}
    >
      <style href="haki-dock" precedence="default">
        {CSS}
      </style>
      <div
        ref={frame}
        style={{
          position: "absolute",
          top: 0,
          left: "50%",
          marginLeft: -barWidth / 2,
          width: barWidth,
          height: barHeight,
        }}
      >
        <div
          ref={bar}
          data-testid="liquid-dock"
          style={{ ...fill, touchAction: "none", pointerEvents: "auto" }}
        >
          <div className="haki-dock-glass" style={glass} />
          {/* The thick edge of the glass: live, so it never lags the page. */}
          <div aria-hidden className="haki-dock-rim" style={{ ...fill, pointerEvents: "none" }} />
          {/* Light on the bar's edge, moved by finger and tilt: CSS only. */}
          <div
            aria-hidden
            className="haki-dock-shine"
            style={
              {
                ...fill,
                zIndex: 1,
                pointerEvents: "none",
                "--haki-sa": c.dark ? 0.2 : 0.9,
                "--haki-sb": c.dark ? 0.07 : 0.4,
              } as CSSProperties
            }
          />
          <div
            ref={capsule}
            data-testid="liquid-dock-lens"
            style={{
              position: "absolute",
              left: 0,
              top: (barHeight - REST_HEIGHT * scale) / 2,
              width: layout.widths[active],
              height: REST_HEIGHT * scale,
              borderRadius: 999,
              background: c.dark ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.09)",
              pointerEvents: "none",
              willChange: "transform",
              zIndex: 1,
            }}
          />
          <div style={row}>
            {items.map(([name], i) => (
              <button
                key={name}
                type="button"
                className="haki-dock-tab"
                style={cell(i)}
                aria-label={name}
                aria-current={active === i ? "page" : undefined}
                onClick={(event) => {
                  // detail 0 = keyboard or screen reader: never part of a drag.
                  const ended = motion.current?.endedDrag();
                  if (event.detail === 0) open(i);
                  else if (!ended) motion.current?.tap(i);
                }}
              >
                <span className="haki-dock-icon" style={iconBox}>
                  <span className="haki-dock-plain">{face(i, false)}</span>
                  <span className="haki-dock-filled">{face(i, true)}</span>
                </span>
                {label(i)}
              </button>
            ))}
          </div>
          {/* What the lens shows: every tab as if selected. Never seen itself. */}
          <div
            ref={ink}
            aria-hidden
            style={{ ...row, clipPath: "inset(50%)", pointerEvents: "none" }}
          >
            {items.map(([name], i) => (
              <div key={name} className="haki-dock-copy" style={cell(i)}>
                <span className="haki-dock-icon" style={iconBox}>
                  <span>{face(i, true)}</span>
                </span>
                {label(i)}
              </div>
            ))}
          </div>
          <canvas
            ref={canvas}
            aria-hidden
            data-testid="liquid-dock-refraction"
            style={{
              position: "absolute",
              left: -GLASS_MARGIN,
              top: -GLASS_MARGIN,
              width: barWidth + GLASS_MARGIN * 2,
              height: barHeight + GLASS_MARGIN * 2,
              opacity: 0,
              pointerEvents: "none",
            }}
          />
        </div>
      </div>
    </nav>
  );
}
