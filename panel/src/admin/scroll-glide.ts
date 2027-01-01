// Where a list is as it scrolls, finer than the browser says. Safari tells it
// in whole points: as a list slows down it goes a third of a point a frame and
// what follows it (the page behind the bar's glass) stood still and jumped.
// Measured on Mario's video of 31/12 (20:57).

/** How long a let go list takes to lose most of its speed on iOS (s). */
const COAST = 0.5;
/** What is told is the nearest whole point: it is at most this far (pt). */
const CELL = 0.5;
/** How much of what it was off by goes to its speed. */
const LEARN = 0.22;
/** Faster than this (pt/s) the whole points do not show. */
const FAST = 900;
/** Not told anew for this long (s), it rests where it was told to be. */
const QUIET = 0.14;
const SETTLE = 0.09;

export class ScrollGlide {
  value = 0;
  private speed = 0;
  private told = 0;
  private since = 0;

  /** It is there now, and nothing is known of how it moves. */
  set(told: number) {
    this.value = this.told = told;
    this.speed = this.since = 0;
  }

  /** `told` by the browser, `dt` seconds after the last time. */
  step(told: number, dt: number) {
    const moved = told - this.told;
    this.told = told;
    this.since = moved ? 0 : this.since + dt;
    // Somewhere else at once: a jump, not a scroll.
    if (Math.abs(moved) > 400) return this.set(told);
    this.speed *= Math.exp(-dt / COAST);
    const guess = this.value + this.speed * dt;
    const off = told - guess;
    const over = Math.sign(off) * Math.max(0, Math.abs(off) - CELL);
    this.speed += (LEARN * over) / dt;
    this.value = guess + over;
    if (Math.abs(this.speed) > FAST) this.value += (told - this.value) * 0.5;
    if (this.since > QUIET) {
      this.speed = 0;
      this.value += (told - this.value) * (1 - Math.exp(-dt / SETTLE));
    }
  }

  /** It is where it was told, and stays. */
  get still() {
    return this.since > QUIET && Math.abs(this.told - this.value) < 0.02;
  }
}
