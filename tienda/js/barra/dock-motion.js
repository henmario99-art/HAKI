// Copia de la barra de vidrio del admin HAKI (panel/src/admin/dock-motion.ts), pasada a JS sin cambios.
// Web only. Gesture, frame loop and upkeep of the bottom bar (dock.web.tsx).
// Lives outside React: nothing renders while the capsule moves.
import { DockGlass } from "./dock-glass.js";
import { Spring } from "./liquid-spring.js";
// Measured on the native iOS 26 tab bar, for a 390 pt wide bar (a 428 pt
// screen). Widths follow the screen; heights shrink only on narrow phones.
// The bar's sides follow WhatsApp's native one (4.6 % of the screen, about
// 17 pt), measured on Mario's video of 08/12 at 3.06 PM.
export const BAR = { width: 390, height: 63, side: 17, maxWidth: 430 };
export const REST_HEIGHT = 54;
/** The lens, before the bar's swell: 15 % wider than the tab and a fifth
 * taller than the bar, so it stands out above and below it (WhatsApp's). */
// 11/12: 20 % (was 15): held still over Cobros it is 92 pt, WhatsApp's over Chats.
const HELD = { grow: 0.2, height: 75 };
const INSET = 4;
/** A tab is as wide as its label plus this, and never narrower than that. */
const CELL = { label: 42, min: 84 };
/** The whole bar grows a hair while the lens is up (WhatsApp's: about 1 %),
 * and gives to a pull. */
const SWELL = 0.01;
/** Pulled past the first or last tab, the bar gives this much and the lens,
 * whole, goes this much further: it ends up outside the bar. */
const PULL = { bar: 3, lens: 5 };
/** Where the tabs go: wide labels get wider tabs, and they all overlap by the
 * same amount to fit the bar, like the native one. */
export function dockLayout(barWidth, scale, labels) {
    const widths = labels.map((label) => Math.max(CELL.min, label + CELL.label) * scale);
    const room = barWidth - INSET * 2;
    const total = widths.reduce((sum, w) => sum + w, 0);
    const overlap = (total - room) / (widths.length - 1);
    const centres = [];
    widths.forEach((w, i) => centres.push(i ? centres[i - 1] + (widths[i - 1] + w) / 2 - overlap : INSET + w / 2));
    const between = (i) => (centres[i] + centres[i + 1]) / 2;
    const bounds = centres.map((_, i) => [
        i ? between(i - 1) : 0,
        i < centres.length - 1 ? between(i) : barWidth,
    ]);
    return { widths, centres, bounds };
}
/** How long a still finger waits on another tab before the lens comes to it. */
const HOLD_MS = 90;
const DRAG_START = 5;
/** The page is pictured again at most this often while it scrolls. */
const REFRESH_MS = 110;
/** At rest the page is never measured while it scrolls: on the iPhone that
 * nudged the list by itself (Mario, 11/12, under a product name). The picture
 * slides with it, and is taken again this long after it stops... */
const CALM_MS = 120;
/** ...or, on a long scroll, before it runs out (it reaches 130 pt past the
 * bar, dock-glass.ts). */
const RUN_OUT = 100;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (a, b, t) => a + (b - a) * t;
// Place: it eases over some 350 ms, without bounce. Let go in motion, the lens
// keeps its speed and may pass its tab a little.
// Measured on WhatsApp's native bar: it settles in about half a second, and
// let go in motion it runs a little past the tab (even past the bar's end)
// and comes back once, softly.
const GLIDE = [16, 0.82];
const LAND = [14, 0.72];
// The capsule takes the width of the tab it is nearest to.
const WIDTH = [28, 1];
// The glass clears as it sets off, and clouds over as it arrives.
const CLEAR = [34, 1];
const CLOUD = [28, 1];
// Growing (about 130 ms) bounces a little; shrinking does not.
const GROW = [28, 0.66];
const SHRINK = [25, 1];
// Stretch: it trails the motion and, like the native liquid, does not stop
// dead with the finger: it overshoots, draws back and flows out once more,
// slowly (no quick jiggle). Held, it is looser than when it settles.
const JELLY = [11, 0.6];
const JELLY_HELD = [9.5, 0.42];
/** Held, the lens is tied to the finger by a firm spring: it stops with it,
 * and its ends do the flowing (FRONT, BACK). */
const FOLLOW = [60, 0.9];
/** Each end of the lens has its own spring (Mario, 10/12): the front is firm
 * and stops dead; the back is soft, so it trails, runs into the front when
 * it stops, bounces back and settles. A quick flick bounces a lot, a slow
 * slide a little: the same physics. Softened like a drop of water
 * (Mario, 10/12: "demasiado brusco"). Brought onto the 62e76e4 bar on 11/12
 * with nothing else of f022c31: only the motion. */
// Fitted on 11/12 to WhatsApp's lens, frame by frame, over the same drag
// (EJEMPLO.mp4): it draws out at once as it sets off (up to 1.42 times),
// shortens on the way, squashes about 9 % as it stops and is whole again in
// some 400 ms. The front is firmer, the back looser; once the back has run
// into the front (the lens is shorter than itself), both ends spring back
// together with BUMP, quickly, with a small bounce.
const FRONT = [68, 1.2];
const BACK = [8.7, 0.3];
const BUMP = [14, 0.53];
/** How much longer and shorter than itself the lens can get from that.
 * Shortest kept small (Mario, 11/12): stopped hard it barely squashes, yet a
 * small move still bounces (tanh is nearly straight for small amounts). */
const ENDS = { longest: 0.5, shortest: 0.1 };
/** Held still, it never quite rests: a slow breathing of its length. */
const BREATHE = { amount: 0.035, hz: 0.85 };
/** How much longer it gets at full speed (and at most), and how much lower. */
const STRETCH = { along: 0.3, most: 1.3, across: 0.04 };
/** Tapped, the capsule does not rise out of the bar: it turns to glass and flows
 * to the tab, longer and flatter the further it goes, and fills out as it
 * arrives. Times in seconds, `reach` in points. */
const FLOW = {
    /** When it starts to fill out, and when it starts to rest. */
    rise: 0.02,
    fall: 0.25,
    lift: 0.5,
    /** Stretch on the way: 1 at `reach` points, and `most` far away. */
    reach: 135,
    most: 1.9,
};
const FLOW_RISE = [28, 1];
const FLOW_FALL = [26, 1];
const FLOW_STRETCH = [18, 1];
const FLOW_SETTLE = [24, 1];
/** The lens enlarges what it shows this much. */
const ZOOM = 0.18;
/** The tab opens as the capsule gets halfway, so both arrive together. On a phone where opening
 * sections holds the motion up for longer than `stall` milliseconds, it waits until
 * the capsule is nearly there. */
const OPEN = { after: 0.05, late: 0.1, stall: 70 };
/** A sudden stop squashes the lens this much, and how long that lasts. */
const BRAKE = { gain: 0.25, time: 0.2 };
/** Light: how far the finger (from the lens's middle), its speed and the
 * phone's tilt move it, and how many degrees of tilt are a full turn. */
const LIGHT = { finger: 0.6, speed: 0.35, tilt: 0.9, degrees: 24 };
/** Widest neck between the rising lens and the bar, in points. */
const NECK = 12;
/** The bar's resting edge light, in points from its edge. */
const SHINE = 1.4;
export class DockMotion {
    parts;
    settings;
    glass = null;
    x;
    /** The capsule's width at rest, where it is now. */
    rest;
    /** How far the lens has risen, and how much of it is glass. */
    lift = new Spring();
    clear = new Spring();
    /** Presence of the page's picture in the glass: none from the moment another
     * section opens until that one has been pictured. */
    seen = new Spring(1);
    old = false;
    /** Growth of the whole bar. */
    swell = new Spring();
    jelly = new Spring();
    /** The lens's two ends, and which way it last went (-1 left, 1 right). */
    left = new Spring();
    right = new Spring();
    heading = 1;
    pull = new Spring();
    /** Where the light is, eased: x follows finger and speed. */
    glow = new Spring();
    /** The phone's tilt, -1…1 each way, once allowed. */
    tilt = {
        x: 0,
        y: 0,
        base: null,
        asked: false,
        listening: false,
        frame: 0,
    };
    shone = "";
    /** Smoothed speed of the capsule, in points per second. */
    speed = 0;
    lastPush = 0;
    /** What is left of the last stops. */
    brake = 0;
    frame = 0;
    lastTime = 0;
    lastX = 0;
    pointer = null;
    grab = { offset: 0, time: 0 };
    settle = null;
    /** What that has been lately. */
    stall = 0;
    hold = 0;
    dragged = false;
    captured = 0;
    /** When the page last scrolled, and the picture waiting for it to stop. */
    scrolled = 0;
    calm = 0;
    cost = 0;
    scroll = { from: null, top: 0, by: 0 };
    warmUp = 0;
    /** The page has moved since it was pictured. */
    stale = true;
    paint = 0;
    arrival = 0;
    later = [];
    inkStale = true;
    constructor(parts, settings) {
        this.parts = parts;
        this.settings = settings;
        const { bar } = parts;
        bar.addEventListener("pointerdown", this.onDown);
        bar.addEventListener("pointermove", this.onMove);
        bar.addEventListener("pointerup", this.onUp);
        bar.addEventListener("pointercancel", this.onCancel);
        bar.addEventListener("lostpointercapture", this.onLostCapture);
        // iPhone asks once for the tilt, and only from a tap.
        bar.addEventListener("click", this.askTilt);
        // Released outside before the drag (and its capture) began.
        window.addEventListener("pointerup", this.onStray);
        window.addEventListener("pointercancel", this.onStray);
        window.addEventListener("blur", this.onCancel);
        window.addEventListener("keydown", this.onKey);
        document.addEventListener("scroll", this.onScroll, true);
        this.x = new Spring(this.centre(settings.active));
        this.rest = new Spring(settings.layout.widths[settings.active]);
        this.render();
        // At rest the bar is the page's own live glass. Compiling the shader of the
        // lens must not delay the first screen, nor the first touch.
        this.warmUp = window.setTimeout(this.prepare, 900);
    }
    dispose() {
        const { bar } = this.parts;
        cancelAnimationFrame(this.frame);
        cancelAnimationFrame(this.paint);
        cancelAnimationFrame(this.arrival);
        cancelAnimationFrame(this.retake);
        clearTimeout(this.calm);
        this.changes?.disconnect();
        clearTimeout(this.hold);
        clearTimeout(this.warmUp);
        this.later.forEach((id) => clearTimeout(id));
        bar.removeEventListener("pointerdown", this.onDown);
        bar.removeEventListener("pointermove", this.onMove);
        bar.removeEventListener("pointerup", this.onUp);
        bar.removeEventListener("pointercancel", this.onCancel);
        bar.removeEventListener("lostpointercapture", this.onLostCapture);
        bar.removeEventListener("click", this.askTilt);
        window.removeEventListener("deviceorientation", this.onTilt);
        cancelAnimationFrame(this.tilt.frame);
        window.removeEventListener("pointerup", this.onStray);
        window.removeEventListener("pointercancel", this.onStray);
        window.removeEventListener("blur", this.onCancel);
        window.removeEventListener("keydown", this.onKey);
        document.removeEventListener("scroll", this.onScroll, true);
        this.glass?.dispose();
        this.glass = null;
    }
    update(settings) {
        const before = this.settings;
        this.settings = settings;
        this.inkStale = true;
        if (settings.barWidth !== before.barWidth ||
            settings.scale !== before.scale) {
            // A turn of the phone ends the gesture: its picture no longer fits.
            this.pointer = null;
            this.settle = null;
            for (const s of [
                this.lift,
                this.clear,
                this.swell,
                this.jelly,
                this.pull,
                this.glow,
            ])
                s.set(0);
            clearTimeout(this.hold);
            this.x.set(this.centre(settings.active));
            this.rest.set(settings.layout.widths[settings.active]);
            this.stale = true;
            this.render();
            return;
        }
        if (settings.dark !== before.dark ||
            settings.background !== before.background) {
            this.stale = true;
            this.refreshSoon(30);
        }
        if (settings.active === before.active)
            return;
        // Another section shows through from its first frame on, and may still be
        // arriving. Pictured once that frame is out: never together with it.
        this.stale = true;
        this.forget();
        cancelAnimationFrame(this.arrival);
        this.refreshSoon(90, 220, 420);
        this.arrival = requestAnimationFrame(() => {
            this.later.push(window.setTimeout(this.arrive));
        });
        if (!this.frame)
            this.render();
        if (this.pointer?.dragging)
            return;
        const place = this.centre(settings.active);
        if (this.settle ? this.settle.to !== place : this.x.value !== place)
            this.glide(settings.active);
    }
    /** True once when a click is only the end of a drag. */
    endedDrag() {
        const ended = this.dragged;
        this.dragged = false;
        return ended;
    }
    /** Takes the capsule to a tab and, on the way, opens it if asked. */
    glide(index, open = null) {
        if (!this.settings.animate) {
            this.settle = null;
            this.x.set(this.centre(index));
            this.rest.set(this.settings.layout.widths[index]);
            this.render();
            if (open !== null)
                this.settings.open(open);
            return;
        }
        this.settle = {
            index,
            to: this.centre(index),
            open,
            stretch: null,
            age: 0,
            stall: null,
        };
        this.run();
    }
    /** A tap: the capsule turns to glass and flows to the tab. */
    tap(index) {
        const { animate, active, open, scale } = this.settings;
        if (!animate || index === active) {
            this.glide(index);
            open(index);
            return;
        }
        this.raise();
        this.glide(index, index);
        if (!this.settle)
            return;
        const far = Math.abs(this.settle.to - this.x.value);
        this.settle.stretch = Math.min(FLOW.most, far / (FLOW.reach * scale));
    }
    // ---- Pictures of the page -------------------------------------------
    page() {
        return document.getElementById("root") ?? document.body;
    }
    /** On screen, and not while a screen slides over it. */
    visible() {
        return (document.documentElement.dataset.paging === undefined &&
            !this.parts.frame.closest("[data-page-below]") &&
            this.parts.frame.getClientRects().length > 0);
    }
    capture = () => {
        // Tienda, modo ligero (14/12): sin lente de vidrio, la burbuja se desliza sola.
        if (this.settings.lens === false)
            return;
        const { background, dark } = this.settings;
        const { frame, canvas } = this.parts;
        const start = performance.now();
        this.glass ??= new DockGlass(canvas, () => (this.stale = this.inkStale = true));
        this.glass.capturePage(frame.getBoundingClientRect(), this.page(), frame.parentElement, background, dark);
        this.stale = this.old = false;
        // With nothing moving there is no one to bring it in little by little.
        if (!this.frame)
            this.seen.set(1);
        this.captured = performance.now();
        this.cost = this.captured - start;
        this.scroll.by = 0;
        this.scroll.top = this.scroll.from?.scrollTop ?? 0;
    };
    /** Another section: what was pictured of the last one is never shown again. */
    forget() {
        this.old = true;
        this.seen.set(0);
    }
    /** The first picture of a section cannot wait, however long it takes. */
    arrive = () => {
        if (!this.old || !this.drawing() || !this.visible())
            return;
        this.capture();
        if (!this.frame)
            this.render();
    };
    /** Fresh pictures before the lens goes up. Taken as the finger lands, so a
     * tap does not wait for them. */
    raise() {
        if (!this.settings.animate || this.clear.value > 0)
            return;
        if (this.stale || this.old || performance.now() - this.captured > 400)
            this.capture();
        if (!this.inkStale)
            return;
        const { frame, bar, ink } = this.parts;
        // Measured as laid out, not as swollen.
        const swollen = bar.style.transform;
        bar.style.transform = "none";
        this.glass?.captureInk(frame.getBoundingClientRect(), ink);
        bar.style.transform = swollen;
        this.inkStale = false;
    }
    refreshSoon(...delays) {
        this.later.forEach((id) => clearTimeout(id));
        this.later = delays.map((ms) => window.setTimeout(this.refresh, ms));
    }
    /** While anything is drawn from the picture: the lens, and since 11/12 the
     * bar's bending edge at rest. Never while a screen slides over it. */
    refresh = () => {
        if (!this.drawing() || !this.visible())
            return;
        // On a slow phone a picture would make the motion stumble: after it.
        if (this.frame && this.cost > 8 && !this.old) {
            this.later.push(window.setTimeout(this.refresh, 80));
            return;
        }
        this.capture();
        if (!this.frame)
            this.render();
    };
    showing() {
        return this.clear.value > 0;
    }
    /** At rest the bar's edge bends the page too (Mario, 11/12: "sin importar lo
     * caro que sea"): its picture slides with a scroll and is taken again once
     * it stops, and whenever the page changes. */
    still() {
        // Tienda (Mario, 14/12): la barra quieta no dobla el fondo; solo la
        // burbuja, al tocar o arrastrar. Quieta no fotografía la página.
        return (this.settings.refractRest !== false &&
            this.settings.animate &&
            this.visible() &&
            !matchMedia("(prefers-reduced-transparency: reduce)").matches);
    }
    drawing() {
        return this.showing() || this.still();
    }
    prepare = () => {
        if (this.glass || !this.settings.animate || this.settings.lens === false)
            return;
        this.glass = new DockGlass(this.parts.canvas, () => (this.stale = this.inkStale = true));
        this.refresh();
        this.watch();
    };
    /** Anything that changes on the page (not only a scroll) is pictured again
     * on the next frame, so the edge never shows an old picture. */
    changes = null;
    retake = 0;
    watch() {
        if (this.changes || typeof MutationObserver === "undefined")
            return;
        const own = this.parts.frame.parentElement;
        this.changes = new MutationObserver((records) => {
            if (records.every((r) => own?.contains(r.target)))
                return;
            this.stale = true;
            if (this.retake || !this.still() || this.showing())
                return;
            // Scrolling, it is pictured once it stops.
            if (performance.now() - this.scrolled < CALM_MS)
                return;
            this.retake = requestAnimationFrame(() => {
                this.retake = 0;
                // Once a frame is enough: a scroll may have pictured it already.
                if (performance.now() - this.captured > 6)
                    this.refresh();
            });
        });
        this.changes.observe(this.page(), {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
        });
    }
    onScroll = (event) => {
        const el = event.target instanceof Element
            ? event.target
            : document.scrollingElement;
        if (!el)
            return;
        this.stale = true;
        if (!this.glass || !this.drawing())
            return;
        if (el !== this.scroll.from) {
            // A row sliding sideways elsewhere does not move what is under the bar.
            const r = el.getBoundingClientRect();
            const bar = this.parts.frame.getBoundingClientRect();
            if (r.bottom < bar.top || el.scrollHeight <= el.clientHeight)
                return;
            this.scroll.from = el;
            this.scroll.top = el.scrollTop;
        }
        this.scroll.by = el.scrollTop - this.scroll.top;
        // The picture slides with the page; a new one is taken now and then.
        if (!this.paint)
            this.paint = requestAnimationFrame(() => {
                this.paint = 0;
                // Held, on a slow phone the slide alone must do until it stops.
                const rest = !this.showing();
                if (rest
                    ? Math.abs(this.scroll.by) > RUN_OUT
                    : this.cost < 10 && performance.now() - this.captured > REFRESH_MS)
                    this.capture();
                if (!this.frame)
                    this.render();
            });
        // At rest: a fresh picture once it has stopped.
        this.scrolled = performance.now();
        clearTimeout(this.calm);
        this.calm = window.setTimeout(this.refresh, CALM_MS);
    };
    // ---- Gesture ---------------------------------------------------------
    centre(index) {
        return this.settings.layout.centres[index];
    }
    nearest(x) {
        const { bounds } = this.settings.layout;
        const index = bounds.findIndex(([, right]) => x < right);
        return index < 0 ? bounds.length - 1 : index;
    }
    onDown = (event) => {
        if (this.pointer || (event.pointerType === "mouse" && event.button !== 0))
            return;
        this.dragged = false;
        this.pointer = {
            id: event.pointerId,
            startX: event.clientX,
            x: event.clientX,
            dragging: false,
        };
        clearTimeout(this.hold);
        if (!this.settings.animate)
            return;
        this.raise();
        // Touching the capsule lifts it at once; elsewhere a quick tap must still
        // be a tap, so the lens waits a moment before coming to the finger.
        const own = this.nearest(this.finger()) === this.nearest(this.x.value);
        if (own && !this.settle)
            this.begin();
        else
            this.hold = window.setTimeout(this.begin, HOLD_MS);
    };
    onMove = (event) => {
        const pointer = this.pointer;
        if (!pointer || pointer.id !== event.pointerId)
            return;
        pointer.x = event.clientX;
        if (Math.abs(event.clientX - pointer.startX) >= DRAG_START)
            this.begin();
    };
    /** The lens takes the finger. */
    begin = () => {
        const pointer = this.pointer;
        clearTimeout(this.hold);
        if (!pointer || pointer.dragging)
            return;
        pointer.dragging = true;
        this.dragged = true;
        try {
            this.parts.bar.setPointerCapture(pointer.id);
        }
        catch {
            // The pointer is already gone: its up or cancel event follows.
        }
        // Grabbed while settling: that release is no longer a choice.
        this.settle = null;
        this.raise();
        // The capsule eases under the finger instead of jumping there.
        this.grab = {
            offset: this.x.value - this.finger(),
            time: performance.now(),
        };
        this.run();
    };
    onUp = (event) => {
        const pointer = this.pointer;
        if (!pointer || pointer.id !== event.pointerId)
            return;
        pointer.x = event.clientX;
        // Where the capsule is headed, even if it is still catching up.
        const next = this.nearest(this.finger());
        clearTimeout(this.hold);
        this.pointer = null;
        if (pointer.dragging)
            this.glide(next, next);
    };
    onCancel = (event) => {
        const pointer = this.pointer;
        if (!pointer)
            return;
        if (event instanceof PointerEvent && event.pointerId !== pointer.id)
            return;
        clearTimeout(this.hold);
        this.pointer = null;
        if (pointer.dragging)
            this.glide(this.settings.active);
    };
    onLostCapture = (event) => {
        // A touch is first captured by the button it lands on; handing it over
        // to the bar also reports a loss, from that button.
        if (event.target === this.parts.bar)
            this.onCancel(event);
    };
    onStray = (event) => {
        if (this.pointer?.id !== event.pointerId || this.pointer.dragging)
            return;
        clearTimeout(this.hold);
        this.pointer = null;
    };
    onKey = (event) => {
        if (event.key === "Escape")
            this.onCancel(event);
    };
    // ---- Tilt ------------------------------------------------------------
    /** The light follows the phone's tilt where that needs no question. On the
     * iPhone it would ask for motion access on every opening of the app (the web
     * cannot keep the answer), so there it is not asked: the light follows the
     * finger and the motion only (Mario, 11/12). */
    askTilt = () => {
        const { tilt } = this;
        if (tilt.asked || !this.settings.animate)
            return;
        tilt.asked = true;
        if (typeof DeviceOrientationEvent === "undefined")
            return;
        const ask = DeviceOrientationEvent.requestPermission;
        const listen = () => {
            if (tilt.listening)
                return;
            tilt.listening = true;
            window.addEventListener("deviceorientation", this.onTilt);
        };
        if (typeof ask !== "function")
            listen();
    };
    onTilt = (event) => {
        const { beta, gamma } = event;
        if (beta === null || gamma === null)
            return;
        const { tilt } = this;
        // However the phone is held is "level"; held a new way, that slowly
        // becomes level too.
        tilt.base ??= { beta, gamma };
        tilt.base.beta += (beta - tilt.base.beta) * 0.01;
        tilt.base.gamma += (gamma - tilt.base.gamma) * 0.01;
        const turn = (by) => clamp(by / LIGHT.degrees, -1, 1);
        tilt.x = turn(gamma - tilt.base.gamma);
        tilt.y = turn(beta - tilt.base.beta);
        if (!this.frame && !tilt.frame)
            tilt.frame = requestAnimationFrame(() => {
                tilt.frame = 0;
                if (!this.frame)
                    this.render();
            });
    };
    /** Light moved from above-left: by the finger and speed, and by the tilt. */
    light() {
        const { x, y } = this.tilt;
        return [
            this.glow.value + LIGHT.tilt * x,
            LIGHT.tilt * 0.7 * y,
        ];
    }
    /** The bar's own edge light, in CSS: no picture of the page needed. */
    shine(light) {
        let dx = -0.5 + light[0];
        let dy = -0.87 + light[1];
        const length = Math.hypot(dx, dy) || 1;
        dx /= length;
        dy /= length;
        // Rounded so a steady hand does not restyle it every frame.
        const at = (v) => (Math.round(-v * SHINE * 20) / 20).toFixed(2);
        const value = `${at(dx)}px ${at(dy)}px`;
        if (value === this.shone)
            return;
        this.shone = value;
        const { style } = this.parts.frame;
        style.setProperty("--haki-sx", `${at(dx)}px`);
        style.setProperty("--haki-sy", `${at(dy)}px`);
    }
    /** The finger's place along the bar, free. */
    reach() {
        const left = this.parts.frame.getBoundingClientRect().left;
        return (this.pointer?.x ?? 0) - left;
    }
    /** Within the first and last tab. */
    finger() {
        return clamp(this.reach(), this.centre(0), this.centre(this.settings.layout.centres.length - 1));
    }
    // ---- Frames ----------------------------------------------------------
    run() {
        if (this.frame)
            return;
        this.lastTime = performance.now();
        this.lastX = this.x.value;
        this.frame = requestAnimationFrame(this.tick);
    }
    tick = () => {
        this.frame = 0;
        const time = performance.now();
        // After a freeze (a section rendering) the motion resumes where it was.
        const elapsed = clamp(time - this.lastTime, 1, 34) / 1000;
        const { animate, scale, layout } = this.settings;
        const dragging = !!this.pointer?.dragging;
        const { settle } = this;
        let past = 0;
        let target = null;
        if (settle) {
            settle.age += elapsed;
            if (settle.stall !== null)
                settle.stall = Math.max(settle.stall, time - this.lastTime);
        }
        if (dragging) {
            const held = (28 * Math.max(0, time - this.grab.time)) / 1000;
            const lag = animate ? this.grab.offset * (1 + held) * Math.exp(-held) : 0;
            const over = this.reach() - this.finger();
            past = Math.sign(over) * (1 - Math.exp(-Math.abs(over) / 30));
            // Let go in motion, the capsule keeps its speed (its spring's).
            target = this.finger() + lag;
        }
        // Tapped, it flows on its own; otherwise it answers to the finger.
        const flow = dragging ? null : (settle?.stretch ?? null);
        const early = flow !== null && settle.age < FLOW.fall;
        const up = dragging && animate;
        const push = clamp(this.speed / (800 * scale), -1, 1);
        const drop = Math.max(0, Math.abs(this.lastPush) - Math.abs(push));
        this.lastPush = push;
        // The light leans towards the finger, and the way it is going.
        const offset = dragging
            ? clamp((this.reach() - this.x.value) / Math.max(1, this.rest.value / 2), -1, 1)
            : 0;
        const glow = LIGHT.finger * offset + LIGHT.speed * push;
        this.brake =
            flow !== null
                ? 0
                : this.brake * Math.exp(-elapsed / BRAKE.time) + drop * BRAKE.gain;
        const clear = up || early ? 1 : 0;
        const cloud = clear ? CLEAR : CLOUD;
        const place = flow !== null ? GLIDE : LAND;
        let lift = up ? 1 : 0;
        let grow = up ? GROW : SHRINK;
        // Its ends do the stretching (see FRONT, BACK); this is only for the
        // breathing and for taps.
        let stretch = 0;
        let bend = JELLY;
        if (up) {
            bend = JELLY_HELD;
            // Fades in once it is up, and is drowned out by real motion.
            const t = time / 1000;
            const calm = 1 - Math.min(1, Math.abs(push) * 3);
            stretch +=
                BREATHE.amount *
                    calm *
                    this.lift.value *
                    (Math.sin(2 * Math.PI * BREATHE.hz * t) +
                        0.5 * Math.sin(2 * Math.PI * BREATHE.hz * 1.9 * t + 1.3));
        }
        if (flow !== null) {
            const filling = early && settle.age > FLOW.rise;
            lift = filling ? FLOW.lift : 0;
            grow = filling ? FLOW_RISE : FLOW_FALL;
            stretch = early ? flow * 0.5 : 0;
            bend = early ? FLOW_STRETCH : FLOW_SETTLE;
        }
        const width = layout.widths[settle ? settle.index : this.nearest(this.x.value)];
        // The way it is going: which end is the front.
        if (Math.abs(this.x.velocity) > 30 * scale)
            this.heading = Math.sign(this.x.velocity);
        // Hidden, or flowing to a tapped tab, the ends stay at the capsule's
        // sides: the two-spring drop is only for the finger's drag and its
        // release. A tap moves as before (Mario, 10/12: it went out of the bar).
        const hidden = this.clear.value < 0.01 || flow !== null;
        // Small steps keep the springs exact at any frame rate.
        const steps = Math.ceil(elapsed / 0.004);
        const dt = elapsed / steps;
        for (let i = 0; i < steps; i++) {
            if (target !== null)
                this.x.step(target, ...FOLLOW, dt);
            else if (settle)
                this.x.step(settle.to, ...place, dt);
            this.rest.step(width, ...WIDTH, dt);
            const half = this.half();
            if (hidden) {
                this.left.set(this.x.value - half);
                this.right.set(this.x.value + half);
            }
            else {
                const bumped = this.right.value - this.left.value < half * 2;
                const [front, back] = bumped ? [BUMP, BUMP] : [FRONT, BACK];
                this.left.step(this.x.value - half, ...(this.heading < 0 ? front : back), dt);
                this.right.step(this.x.value + half, ...(this.heading > 0 ? front : back), dt);
            }
            this.lift.step(lift, ...grow, dt);
            this.clear.step(clear, ...cloud, dt);
            this.swell.step(up ? 1 : 0, ...(up ? GROW : SHRINK), dt);
            this.jelly.step(stretch, ...bend, dt);
            this.pull.step(past, 20, 0.8, dt);
            this.glow.step(glow, 14, 1, dt);
            this.seen.step(this.old ? 0 : 1, 46, 1, dt);
        }
        const low = this.lift.value < 0.012 && this.clear.value < 0.012;
        if (!clear && !lift && low)
            [this.lift, this.clear].forEach((s) => s.set(0));
        if (!up && this.swell.value < 0.004)
            this.swell.set(0);
        const pace = (this.x.value - this.lastX) / elapsed;
        this.speed += (pace - this.speed) * (1 - Math.exp(-elapsed / 0.04));
        this.lastX = this.x.value;
        this.lastTime = time;
        let opens = null;
        let moving = dragging;
        if (settle) {
            const wait = this.stall > OPEN.stall ? OPEN.late : OPEN.after;
            if (settle.open !== null && settle.age > wait) {
                opens = settle.open;
                settle.open = null;
                settle.stall = 0;
            }
            const there = Math.abs(settle.to - this.x.value) < 0.3 &&
                Math.abs(this.x.velocity) < 12 &&
                Math.abs(width - this.rest.value) < 0.3;
            const still = this.lift.value + this.clear.value + this.swell.value === 0 &&
                this.glow.near(0, 0.004) &&
                this.jelly.near(0, 0.004) &&
                this.left.near(this.x.value - this.half(), 0.3) &&
                this.right.near(this.x.value + this.half(), 0.3);
            moving = !there || !still || settle.open !== null;
            if (!moving) {
                this.x.set(settle.to);
                this.rest.set(width);
                this.stall = Math.max(settle.stall ?? 0, this.stall * 0.8);
                this.settle = null;
            }
        }
        if (!moving) {
            this.speed = this.lastPush = this.brake = 0;
            for (const s of [this.jelly, this.pull, this.swell, this.glow])
                s.set(0);
        }
        this.render();
        if (moving)
            this.frame = requestAnimationFrame(this.tick);
        // Last: rendering a section holds the capsule still for a moment.
        if (opens === null)
            return;
        if (opens !== this.settings.active)
            this.forget();
        this.settings.open(opens);
    };
    /** Half the lens's own width, without its stretch. */
    half() {
        return (this.rest.value * (1 + HELD.grow * Math.max(0, this.lift.value))) / 2;
    }
    render() {
        const { scale: s, barWidth, layout } = this.settings;
        const { capsule, canvas, bar, frame } = this.parts;
        const lift = Math.max(0, this.lift.value);
        const clear = clamp(this.clear.value, 0, 1);
        const x = this.x.value + PULL.lens * s * this.pull.value;
        const rest = this.rest.value;
        const lens = clear > 0 && !!this.glass?.lensReady;
        const grown = Math.max(0, this.swell.value);
        const swell = 1 + SWELL * grown;
        const shift = PULL.bar * s * this.pull.value;
        bar.style.transform =
            grown > 0 || shift
                ? `translate3d(${shift}px,0,0) scale(${swell})`
                : "none";
        bar.toggleAttribute("data-held", lens);
        capsule.style.width = `${rest}px`;
        capsule.style.transform = `translate3d(${x - rest / 2}px,0,0)`;
        capsule.style.opacity = lens ? "0" : "1";
        // At rest the canvas draws only the bar's bending edge, under the capsule
        // and the tabs; held, it draws the lens over them.
        const still = this.still() && !!this.glass?.ready;
        canvas.style.opacity = lens || still ? "1" : "0";
        canvas.style.zIndex = lens ? "2" : "0";
        const light = this.light();
        this.shine(light);
        if (!lens && !still)
            return;
        // Like a liquid, as in the native bar: it draws out along the way it
        // goes, a lot in length and only a little in height.
        const jelly = clamp(this.jelly.value, -1.05, FLOW.most) * Math.min(1, 3 * clear);
        const along = jelly > 0 ? STRETCH.along * Math.min(jelly, STRETCH.most) : 0.14 * jelly;
        // Where its two ends are: longer when the back trails, shorter when it
        // runs into the front. It keeps its volume, a little: taller when short.
        const own = this.half() * 2;
        // Eased into its limits, never stopped at them.
        const raw = (this.right.value - this.left.value) / Math.max(1, own) - 1;
        const most = raw > 0 ? ENDS.longest : ENDS.shortest;
        const ends = most * Math.tanh(raw / most);
        const middle = (this.left.value + this.right.value) / 2 - this.x.value;
        this.glass?.draw({
            x: x + middle,
            width: own * (1 + ends) * (1 + along),
            height: mix(REST_HEIGHT, HELD.height, lift) *
                s *
                (1 - STRETCH.across * jelly) *
                (1 - 0.3 * ends),
            light,
            // Joined to the bar while it rises and sinks, free once it is up.
            neck: NECK * s * clamp(4 * lift * (1 - lift), 0, 1),
            rim: still ? 1 : clear,
            lift: clear,
            zoom: 1 + ZOOM * clear,
            motion: clamp(this.speed / (800 * s), -1, 1),
            swell,
            shift,
            page: clamp(this.seen.value, 0, 1),
            scroll: this.scroll.by,
            bar: { width: barWidth, height: frame.clientHeight },
            tabs: layout.centres.flatMap((c, i) => [c, ...layout.bounds[i]]),
        });
    }
}
