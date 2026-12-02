// Web. A switch like the native iOS 26 one: under a finger its white knob turns
// into a drop of glass, larger than the track, that follows the finger; the
// track changes colour below it. At rest it is plain CSS.
import { useEffect, useLayoutEffect, useRef } from "react";
import { Spring, inSteps, type Feel } from "./liquid-spring";
import { SWITCH, type LiquidSwitchProps } from "./liquid-switch-size";
import { useMotion } from "./motion";
import { usePalette } from "./store";
import { SWITCH_MARGIN, switchGlass } from "./switch-glass.web";

const REST = { width: SWITCH.knob, height: SWITCH.height - SWITCH.inset * 2 };
/** The drop, measured on the native one. */
const HELD = { width: 58, height: 39 };
const ENDS = [
  SWITCH.inset + REST.width / 2,
  SWITCH.width - SWITCH.inset - REST.width / 2,
] as const;
const TRAVEL = ENDS[1] - ENDS[0];
/** Pulled past an end, it gives this much (pt). */
const GIVE = 7;
/** Finger travel that makes it a drag (pt). */
const SLACK = 4;
/** A tap shows the drop at least this long (s). */
const LEAST = 0.2;

const GROW: Feel = [30, 0.68];
const SHRINK: Feel = [27, 0.9];
const CLEAR: Feel = [44, 1];
const CLOUD: Feel = [30, 1];
const FOLLOW: Feel = [60, 1];
const GLIDE: Feel = [25, 0.86];
const TONE: Feel = [17, 1];
const JELLY: Feel = [26, 0.5];

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

interface Settings extends LiquidSwitchProps {
  animate: boolean;
  dark: boolean;
}

class SwitchMotion {
  private x: Spring;
  private tone: Spring;
  private grow = new Spring();
  private clear = new Spring();
  private jelly = new Spring();
  private finger: {
    id: number;
    from: number;
    x: number;
    /** The knob's place when it was touched. */
    start: number;
    dragging: boolean;
  } | null = null;
  /** Where it is going: what the page is told once the finger leaves. */
  private on: boolean;
  private held = 0;
  private frame = 0;
  private last = 0;

  constructor(
    private el: HTMLElement,
    private track: HTMLElement,
    private knob: HTMLElement,
    private settings: Settings,
  ) {
    this.on = settings.value;
    this.x = new Spring(ENDS[+this.on]);
    this.tone = new Spring(+this.on);
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
    this.render();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    const { el } = this;
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerup", this.onUp);
    el.removeEventListener("pointercancel", this.onUp);
    this.release();
  }

  update(settings: Settings) {
    this.settings = settings;
    if (this.finger) return;
    if (settings.value !== this.on) {
      this.on = settings.value;
      if (settings.animate) this.run();
    }
    if (!settings.animate) {
      this.x.set(ENDS[+this.on]);
      this.tone.set(+this.on);
    }
    if (!this.frame) this.render();
  }

  private onDown = (event: PointerEvent) => {
    if (this.finger || (event.pointerType === "mouse" && event.button !== 0))
      return;
    this.finger = {
      id: event.pointerId,
      from: event.clientX,
      x: event.clientX,
      start: ENDS[+this.on],
      dragging: false,
    };
    this.held = 0;
    try {
      this.el.setPointerCapture(event.pointerId);
    } catch {
      // Already gone: its up or cancel event follows.
    }
    if (!this.settings.animate) return;
    const glass = switchGlass();
    if (glass.ready) {
      glass.owner = this;
      Object.assign(glass.canvas.style, {
        position: "absolute",
        left: `${-SWITCH_MARGIN}px`,
        top: `${-SWITCH_MARGIN}px`,
        width: `${SWITCH.width + SWITCH_MARGIN * 2}px`,
        height: `${SWITCH.height + SWITCH_MARGIN * 2}px`,
        pointerEvents: "none",
      });
      this.track.append(glass.canvas);
    }
    this.run();
  };

  private onMove = (event: PointerEvent) => {
    const { finger } = this;
    if (!finger || finger.id !== event.pointerId) return;
    finger.x = event.clientX;
    if (Math.abs(finger.x - finger.from) > SLACK) finger.dragging = true;
    if (!finger.dragging) return;
    // Past the middle the track already changes, as on the phone.
    const at = this.target() - ENDS[0];
    if (this.on ? at < TRAVEL * 0.42 : at > TRAVEL * 0.58) this.on = !this.on;
  };

  private onUp = (event: PointerEvent) => {
    const { finger } = this;
    if (!finger || finger.id !== event.pointerId) return;
    this.finger = null;
    const { value, animate, onChange } = this.settings;
    const cancelled = event.type === "pointercancel";
    if (cancelled) this.on = value;
    else if (!finger.dragging) this.on = !value;
    if (!animate) {
      this.x.set(ENDS[+this.on]);
      this.tone.set(+this.on);
      this.render();
    } else this.run();
    if (this.on !== value) onChange(this.on);
  };

  /** The keyboard and screen readers. */
  toggle() {
    this.settings.onChange(!this.settings.value);
  }

  /** Where the knob should be. */
  private target() {
    const { finger } = this;
    if (!finger?.dragging) return ENDS[+this.on];
    const to = finger.start + finger.x - finger.from;
    const inside = Math.min(ENDS[1], Math.max(ENDS[0], to));
    const past = to - inside;
    return inside + Math.sign(past) * GIVE * (1 - Math.exp(-Math.abs(past) / 34));
  }

  private run() {
    if (this.frame) return;
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    const time = performance.now();
    const elapsed = Math.min(34, Math.max(1, time - this.last)) / 1000;
    this.last = time;
    this.held += elapsed;
    const dragging = !!this.finger?.dragging;
    const up = !!this.finger || this.held < LEAST;
    const to = this.target();
    const before = this.x.value;
    inSteps(elapsed, (dt) => {
      this.x.step(to, ...(dragging ? FOLLOW : GLIDE), dt);
      this.tone.step(+this.on, ...TONE, dt);
      this.grow.step(up ? 1 : 0, ...(up ? GROW : SHRINK), dt);
      this.clear.step(up ? 1 : 0, ...(up ? CLEAR : CLOUD), dt);
    });
    const pace = Math.abs(this.x.value - before) / elapsed;
    inSteps(elapsed, (dt) =>
      this.jelly.step(Math.min(1, pace / 420), ...JELLY, dt),
    );
    const still =
      !up &&
      this.x.near(to, 0.05) &&
      this.tone.near(+this.on, 0.004) &&
      this.grow.near(0, 0.004) &&
      this.clear.near(0, 0.004) &&
      this.jelly.near(0, 0.01);
    if (still) {
      this.x.set(to);
      this.tone.set(+this.on);
      [this.grow, this.clear, this.jelly].forEach((s) => s.set(0));
      this.render();
      this.release();
      return;
    }
    this.render();
    this.frame = requestAnimationFrame(this.tick);
  };

  private release() {
    const glass = switchGlass();
    if (glass.owner !== this) return;
    glass.owner = null;
    glass.canvas.remove();
    this.knob.style.visibility = "";
    this.track.style.background = this.color();
  }

  private mixed() {
    const { on, off } = this.settings;
    const part = Math.min(1, Math.max(0, this.tone.value));
    const end = rgb(on);
    return rgb(off).map((value, i) => value + (end[i] - value) * part);
  }
  private color() {
    return `rgb(${this.mixed().map(Math.round).join(",")})`;
  }

  private render() {
    const x = this.x.value;
    const glass = switchGlass();
    const own = glass.owner === this && glass.ready;
    this.track.style.background = own ? "transparent" : this.color();
    this.knob.style.visibility = own ? "hidden" : "";
    this.knob.style.transform = `translate3d(${x - REST.width / 2}px,0,0)`;
    if (!own) return;
    const grow = this.grow.value;
    const jelly = Math.min(1.1, Math.max(-0.6, this.jelly.value)) * Math.min(1, grow);
    glass.draw({
      x,
      width: (REST.width + (HELD.width - REST.width) * grow) * (1 + 0.09 * jelly),
      height: (REST.height + (HELD.height - REST.height) * grow) * (1 - 0.08 * jelly),
      clear: Math.min(1, Math.max(0, this.clear.value)),
      color: this.mixed(),
      track: SWITCH,
      dark: this.settings.dark,
    });
  }
}

export function LiquidSwitch(props: LiquidSwitchProps) {
  const c = usePalette();
  const { animate } = useMotion();
  const button = useRef<HTMLButtonElement>(null);
  const track = useRef<HTMLSpanElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const motion = useRef<SwitchMotion | null>(null);
  const settings = { ...props, animate, dark: !!c.dark };
  const latest = useRef(settings);
  useLayoutEffect(() => {
    latest.current = settings;
    motion.current?.update(settings);
  });
  useLayoutEffect(() => {
    if (!button.current || !track.current || !knob.current) return;
    const made = new SwitchMotion(
      button.current,
      track.current,
      knob.current,
      latest.current,
    );
    motion.current = made;
    return () => {
      made.dispose();
      motion.current = null;
    };
  }, []);
  useEffect(() => {
    // Its glass is made ready once, long after the screen has settled.
    const timer = setTimeout(switchGlass, 1600);
    return () => clearTimeout(timer);
  }, []);
  return (
    <button
      ref={button}
      type="button"
      role="switch"
      aria-checked={props.value}
      aria-label={props.label}
      // detail 0 = keyboard or screen reader: fingers are followed above.
      onClick={(event) => event.detail === 0 && motion.current?.toggle()}
      style={{
        appearance: "none",
        WebkitAppearance: "none",
        background: "none",
        border: 0,
        // A touch area larger than the track.
        padding: 12,
        margin: -12,
        cursor: "pointer",
        touchAction: "none",
        display: "block",
        flexShrink: 0,
      }}
    >
      <span
        ref={track}
        style={{
          position: "relative",
          display: "block",
          width: SWITCH.width,
          height: SWITCH.height,
          borderRadius: SWITCH.height / 2,
        }}
      >
        <span
          ref={knob}
          style={{
            position: "absolute",
            left: 0,
            top: SWITCH.inset,
            width: REST.width,
            height: REST.height,
            borderRadius: REST.height / 2,
            background: "#FFFFFF",
            boxShadow: "0 1px 3px rgba(0,0,0,.16)",
          }}
        />
      </span>
    </button>
  );
}
