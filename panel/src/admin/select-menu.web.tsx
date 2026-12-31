import { Check } from "@/admin/icons";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { createPortal } from "react-dom";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BAR_BUTTON } from "./bar-button";
import { useDesktopWeb } from "./desktop/use-desktop";
import { menuGlass } from "./menu-glass.web";
import { MenuMotion } from "./menu-motion.web";
import { MotionPressable, useMotion } from "./motion";
import { SelectMenu as PlainMenu, type SelectMenuProps } from "./select-menu-plain";
import { usePalette } from "./store";

/** As in the native menu of Mario's videos (31/12), and its width (pt). */
const ROW = 39;
const PAD = 10;
const WIDTH = 234;
/** A finger that stays this long on the button opens the menu under it (ms). */
const HOLD = 200;
/** Touched just after writing, the keyboard leaves and the form slides back
 * into place (form-keyboard.web.ts): the menu waits for its button to be
 * still, or it would open where the button was (Mario, 14/12: "la tarjeta
 * aparece arriba y el texto abajo"). `recent`: how long after a field lost the
 * focus that may happen; `least`: never before; `frames`: still for that many
 * frames; `most`: never later (ms). */
const SETTLE = { recent: 900, least: 90, frames: 4, most: 800 };

/** When a field last lost the focus. */
let leftField = -Infinity;
if (typeof document !== "undefined")
  document.addEventListener(
    "focusout",
    (event) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches("input, textarea")
      )
        leftField = performance.now();
    },
    true,
  );
const leftFieldLately = () => performance.now() - leftField < SETTLE.recent;

/** Calls `then` as soon as `top()` stays put (see SETTLE); returns a way to
 * give up waiting. */
function whenStill(top: () => number, then: () => void) {
  const begun = performance.now();
  let last = NaN;
  let calm = 0;
  let frame = 0;
  const watch = () => {
    const now = top();
    calm = Math.abs(now - last) < 0.5 ? calm + 1 : 0;
    last = now;
    const at = performance.now();
    if (
      (calm >= SETTLE.frames && at - leftField > SETTLE.least) ||
      at - begun > SETTLE.most
    )
      then();
    else frame = requestAnimationFrame(watch);
  };
  frame = requestAnimationFrame(watch);
  return () => cancelAnimationFrame(frame);
}

const CSS = `
.haki-menu { position: fixed; inset: 0; z-index: 2147482000; touch-action: none; }
.haki-menu-rows { position: absolute; box-sizing: border-box; overflow: hidden; border-radius: 30px; padding: ${PAD}px; opacity: 0; }
.haki-menu-rows[data-plain] { transition: opacity .12s; box-shadow: 0 0 0 .5px rgba(128,128,128,.3), 0 14px 24px -2px rgba(0,0,0,.16); -webkit-backdrop-filter: blur(22px) saturate(1.7); backdrop-filter: blur(22px) saturate(1.7); }
.haki-menu-row { appearance: none; -webkit-appearance: none; display: flex; align-items: center; gap: 11px; width: 100%; height: ${ROW}px; margin: 0; padding: 0 18px; border: 0; background: none; color: inherit; font: 400 16px "DM Sans", system-ui, sans-serif; text-align: left; white-space: nowrap; border-radius: 999px; position: relative; }
.haki-menu-row > span { overflow: hidden; text-overflow: ellipsis; }
.haki-menu-row:focus { outline: none; }
.haki-menu-row:focus-visible { box-shadow: inset 0 0 0 2px currentColor; }
.haki-menu-light { position: absolute; left: 9px; right: 9px; top: ${PAD}px; height: ${ROW}px; border-radius: 999px; background: currentColor; opacity: 0; transition: opacity .24s cubic-bezier(.1,.6,.35,1), transform .17s cubic-bezier(.3,.7,.3,1.02); }
.haki-menu-light[data-on] { opacity: var(--lit); transition: opacity .15s .05s linear, transform .17s cubic-bezier(.3,.7,.3,1.02); }
.haki-menu-icon { position: absolute; display: grid; place-items: center; pointer-events: none; }
[data-menu-away] { visibility: hidden; }
`;

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Desktop keeps the plain list; phones get the liquid one. */
export function SelectMenu(props: SelectMenuProps) {
  return useDesktopWeb() ? <PlainMenu {...props} /> : <LiquidMenu {...props} />;
}

function LiquidMenu({
  label,
  value,
  options,
  onChange,
  actions = false,
  alignEnd = false,
  children,
}: SelectMenuProps) {
  const c = usePalette();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  /** The button as it was touched, and whether a finger is still on it. */
  const [open, setOpen] = useState<{
    from: Place;
    back: Place;
    finger: number | null;
  }>();
  const hold = useRef(0);
  const held = useRef(false);
  /** Where the button was as it was touched, and the wait for it to settle. */
  const touchedAt = useRef<number | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const button = () => trigger.current as unknown as HTMLElement | null;
  const face = () => button()?.firstElementChild ?? button();

  // The glass is made ready once, long after the screen has settled.
  useEffect(() => {
    const timer = setTimeout(menuGlass, 2500);
    return () => {
      clearTimeout(timer);
      clearTimeout(hold.current);
      waiting.current?.();
    };
  }, []);

  const show = (finger: number | null) => {
    if (open || waiting.current) return;
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && typing.matches("input, textarea"))
      typing.blur();
    const top = face()?.getBoundingClientRect().top;
    const moved =
      top !== undefined &&
      touchedAt.current !== null &&
      Math.abs(top - touchedAt.current) > 1;
    if (!moved && !leftFieldLately()) {
      place(finger);
      return;
    }
    waiting.current = whenStill(
      () => face()?.getBoundingClientRect().top ?? NaN,
      () => {
        waiting.current = null;
        place(finger);
      },
    );
  };
  const place = (finger: number | null) => {
    const el = face() as HTMLElement | null;
    const around = button()?.getBoundingClientRect();
    if (!el || !around) return;
    // As it looks right now, swollen by the finger.
    const { left, top, width, height } = el.getBoundingClientRect();
    // And as it is at rest, where the menu flows back to: where it is laid out,
    // since what swells it may be an animation, that no style undoes.
    const back = {
      left: around.left + (el.offsetParent === button() ? el.offsetLeft : 0),
      top: around.top + (el.offsetParent === button() ? el.offsetTop : 0),
      width: el.offsetWidth,
      height: el.offsetHeight,
    };
    setOpen({ from: { left, top, width, height }, back, finger });
  };
  // A menu under a finger opens by holding, as well as by a tap.
  const onDown = (event: React.PointerEvent) => {
    held.current = false;
    clearTimeout(hold.current);
    touchedAt.current = face()?.getBoundingClientRect().top ?? null;
    if (!actions) return;
    const { pointerId } = event;
    hold.current = window.setTimeout(() => {
      held.current = true;
      show(pointerId);
    }, HOLD);
  };
  const onUp = () => clearTimeout(hold.current);

  return (
    <>
      <View
        ref={trigger}
        collapsable={false}
        {...({
          onPointerDown: onDown,
          onPointerUp: onUp,
          onPointerCancel: onUp,
        } as object)}
      >
        <MotionPressable
          accessibilityRole="button"
          accessibilityLabel={label}
          aria-expanded={!!open}
          onPress={() => {
            clearTimeout(hold.current);
            if (!held.current) show(null);
          }}
          {...(actions
            ? {
                motionKind: "icon" as const,
                glass: true,
                glassDark: c.dark,
                glassTint: c.dark ? "#222222" : "#F2F2F7",
                barSide: "left" as const,
                style: {
                  width: BAR_BUTTON,
                  height: BAR_BUTTON,
                  borderRadius: BAR_BUTTON / 2,
                  alignItems: "center" as const,
                  justifyContent: "center" as const,
                },
              }
            : null)}
        >
          {children}
        </MotionPressable>
      </View>
      {open && (
        <OpenMenu
          label={label}
          value={value}
          options={options}
          actions={actions}
          alignEnd={alignEnd}
          from={open.from}
          back={open.back}
          finger={open.finger}
          button={button}
          onChange={onChange}
          onClosed={() => setOpen(undefined)}
        />
      )}
    </>
  );
}

function OpenMenu({
  label,
  value,
  options,
  actions,
  alignEnd = false,
  from,
  back,
  finger,
  button,
  onChange,
  onClosed,
}: Omit<SelectMenuProps, "children"> & {
  from: Place;
  back: Place;
  finger: number | null;
  button: () => HTMLElement | null;
  onClosed: () => void;
}) {
  const c = usePalette();
  const { animate } = useMotion();
  const insets = useSafeAreaInsets();
  const view = useWindowDimensions();
  const stage = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLDivElement>(null);
  const motion = useRef<MenuMotion | null>(null);
  const touch = useRef<{
    id: number;
    x: number;
    y: number;
    /** On a row at some point: letting go outside is not a way out. */
    inside: boolean;
    row: number;
  } | null>(
    finger === null ? null : { id: finger, x: 0, y: 0, inside: true, row: -1 },
  );

  // A round button turns into the menu; from anything wider it opens beside.
  const morphs = !!actions;
  const margin = 10;
  const natural = options.length * ROW + PAD * 2;
  const below = view.height - insets.bottom - margin - (from.top + from.height);
  const above = from.top - insets.top - margin;
  const up = !morphs && below < Math.min(natural, 200) && above > below;
  const room = morphs
    ? view.height - insets.bottom - margin - back.top
    : up
      ? above - 6
      : below - 6;
  const height = Math.min(natural, Math.max(ROW * 2, room));
  const width = Math.min(
    view.width - margin * 2,
    Math.max(
      actions ? WIDTH : 210,
      actions ? 0 : from.width * 0.74,
      Math.max(...options.map((option) => option.length)) * 8.4 +
        (actions ? 60 : 90),
    ),
  );
  const left = Math.max(
    margin,
    Math.min(
      view.width - margin - width,
      alignEnd ? back.left + back.width - width : back.left,
    ),
  );
  const top = morphs
    ? Math.max(margin, back.top)
    : up
      ? from.top - height - 6
      : from.top + from.height + 6;

  useLayoutEffect(() => {
    const el = button()?.firstElementChild as HTMLElement | null;
    if (!rows.current || !stage.current || !el) return;
    const print = el.querySelector("[data-liquid-ink]");
    const ink = print?.cloneNode(true);
    // Without motion nothing moves it out of the way: it would stay on the rows.
    if (animate && morphs && icon.current && ink instanceof HTMLElement) {
      ink.style.opacity = "1";
      icon.current.replaceChildren(ink);
    }
    rows.current.style.opacity = "1";
    const start = morphs
      ? from
      : {
          left: alignEnd
            ? left + width * 0.64
            : up || from.width < 80
              ? from.left
              : left,
          top: up ? top + height - 30 : top - 6,
          width: width * 0.36,
          height: 30,
        };
    if (animate)
      motion.current = new MenuMotion(
        {
          rows: rows.current,
          stage: stage.current,
          button: el,
          icon: morphs ? icon.current : null,
          iconSeen: print ? Number(getComputedStyle(print).opacity) : 1,
          onArrive: () => delete el.dataset.menuAway,
        },
        start,
        morphs ? back : start,
        morphs,
        c.bg,
        !!c.dark,
      );
    else rows.current.dataset.plain = "";
    if (animate) rows.current.style.opacity = "0";
    if (morphs) el.dataset.menuAway = "";
    return () => {
      motion.current?.dispose();
      motion.current = null;
      delete el.dataset.menuAway;
    };
    // Once, for the menu as it opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closing = useRef(false);
  const close = (choice?: string) => {
    if (closing.current) return;
    closing.current = true;
    // The page answers again at once, but for the click of this same touch.
    const el = stage.current;
    setTimeout(() => el && (el.style.pointerEvents = "none"), 90);
    // The choice acts while the menu is still leaving, like the native one.
    if (choice !== undefined) setTimeout(() => onChange(choice), 120);
    const done = () => {
      const el = button()?.firstElementChild as HTMLElement | null;
      if (el) delete el.dataset.menuAway;
      setTimeout(onClosed, 0);
    };
    if (motion.current) motion.current.close(done);
    else done();
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const all = [...(rows.current?.querySelectorAll("button") ?? [])];
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      all[(at + step + all.length) % all.length]?.focus();
    };
    const onHide = () => {
      if (document.hidden) close();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onHide);
    };
  });

  // ---- The finger: it lights rows as it goes over them and pulls the glass.
  const rowAt = (x: number, y: number) => {
    const list = rows.current;
    if (!list) return -1;
    const over = (el: Element) => {
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    return [...list.querySelectorAll("button")].findIndex(over);
  };
  const onMenu = (x: number, y: number) => {
    const r = rows.current?.getBoundingClientRect();
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const lightRow = (row: number) => {
    const el = light.current;
    if (!el) return;
    if (row < 0) {
      el.removeAttribute("data-on");
      return;
    }
    // Appearing, it does not come from the last row.
    if (!el.hasAttribute("data-on")) el.style.transitionProperty = "opacity";
    else el.style.transitionProperty = "";
    el.style.transform = `translateY(${row * ROW - (rows.current?.scrollTop ?? 0)}px)`;
    el.setAttribute("data-on", "");
  };
  const onDown = (event: React.PointerEvent) => {
    if (touch.current || closing.current) return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    const inside = onMenu(x, y);
    const row = rowAt(x, y);
    touch.current = { id, x, y, inside, row };
    lightRow(row);
    if (inside) motion.current?.light(x, y);
  };
  const onMove = (event: PointerEvent | React.PointerEvent) => {
    const own = touch.current;
    if (!own || own.id !== event.pointerId || closing.current) return;
    const { clientX: x, clientY: y } = event;
    if (!own.x && !own.y) {
      own.x = x;
      own.y = y;
    }
    if (!own.inside) return;
    motion.current?.light(x, y);
    const row = rowAt(x, y);
    if (row !== own.row) {
      own.row = row;
      lightRow(row);
    }
    // Only past the edge does the finger pull it.
    const r = rows.current?.getBoundingClientRect();
    if (!r || finger !== null) return;
    const past = (at: number, low: number, high: number) =>
      at < low ? at - low : at > high ? at - high : 0;
    const dx = past(x, r.left, r.right) || (x - own.x) * 0.12;
    const dy = past(y, r.top, r.bottom) || (y - own.y) * 0.12;
    motion.current?.pull(dx, dy);
  };
  const onUp = (event: PointerEvent | React.PointerEvent) => {
    const own = touch.current;
    if (!own || own.id !== event.pointerId) return;
    touch.current = null;
    lightRow(-1);
    motion.current?.letGo();
    if (event.type === "pointercancel") return;
    if (own.row >= 0) close(options[own.row]);
    else if (!own.inside) close();
  };
  // The finger that opened it belongs to the button, not to this menu.
  useEffect(() => {
    if (finger === null) return;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  });

  return createPortal(
    <div
      ref={stage}
      className="haki-menu"
      data-testid="liquid-menu"
      style={{ color: c.ink, "--lit": c.dark ? 0.16 : 0.045 } as object}
      onPointerDown={onDown}
      onClick={(event) => event.stopPropagation()}
      onPointerMove={finger === null ? onMove : undefined}
      onPointerUp={finger === null ? onUp : undefined}
      onPointerCancel={finger === null ? onUp : undefined}
    >
      <style href="haki-menu" precedence="default">
        {CSS}
      </style>
      <div
        ref={rows}
        role="menu"
        aria-label={label}
        className="haki-menu-rows"
        style={{
          left,
          top,
          width,
          height,
          ...(height < natural
            ? { overflowY: "auto" as const, touchAction: "pan-y" }
            : null),
        }}
      >
        <div ref={light} className="haki-menu-light" />
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="menuitem"
            className="haki-menu-row"
            aria-current={option === value ? "true" : undefined}
            // Only the keyboard and screen readers: fingers are handled above.
            onClick={(event) => event.detail === 0 && close(option)}
          >
            {!actions && (
              <span style={{ width: 18, display: "grid", flexShrink: 0 }}>
                {option === value && <Check color={c.ink} size={17} />}
              </span>
            )}
            <span>{option}</span>
          </button>
        ))}
      </div>
      <div
        ref={icon}
        className="haki-menu-icon"
        // Laid as the one of the button, to the same fraction of a pixel.
        style={{
          left: back.left,
          top: back.top,
          width: back.width,
          height: back.height,
        }}
      />
    </div>,
    document.body,
  );
}
