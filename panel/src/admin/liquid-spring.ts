/** A damped spring: `speed` is its frequency (rad/s), `damping` 1 = no bounce. */
export class Spring {
  velocity = 0;
  value: number;
  constructor(value = 0) {
    this.value = value;
  }
  step(target: number, speed: number, damping: number, dt: number) {
    const pull = (target - this.value) * speed * speed;
    this.velocity += (pull - 2 * damping * speed * this.velocity) * dt;
    this.value += this.velocity * dt;
  }
  set(value: number) {
    this.value = value;
    this.velocity = 0;
  }
  /** Close enough to its target to stop. */
  near(target: number, gap: number) {
    return (
      Math.abs(target - this.value) < gap && Math.abs(this.velocity) < gap * 40
    );
  }
}
export type Feel = readonly [speed: number, damping: number];

/** Longest step of a spring (s): shorter ones keep it exact at any frame rate. */
const STEP = 0.004;
/** Runs `move` in steps short enough for the springs it drives. */
export function inSteps(elapsed: number, move: (dt: number) => void) {
  const steps = Math.max(1, Math.ceil(elapsed / STEP));
  for (let i = 0; i < steps; i++) move(elapsed / steps);
}

/** What is left to travel (1 to 0) after `t` seconds, without bounce, when it
 * starts at `pull` lengths per second towards its end. */
export function settling(speed: number, t: number, pull = 0) {
  return (1 + (speed - pull) * t) * Math.exp(-speed * t);
}

/** Drawn out towards (x, y) by `amount`, thinner across: the linear part of a
 * CSS matrix. Glass keeps its volume, so what it gains along it loses across. */
export function stretched(
  x: number,
  y: number,
  amount: number,
): readonly [number, number, number, number] {
  const length = Math.hypot(x, y);
  if (length < 0.001 || amount <= 0) return [1, 0, 0, 1];
  const cos = x / length;
  const sin = y / length;
  const along = 1 + amount;
  const across = 1 / (along * along);
  const shear = (along - across) * cos * sin;
  return [
    along * cos * cos + across * sin * sin,
    shear,
    shear,
    along * sin * sin + across * cos * cos,
  ];
}

/** A finger's pull, with growing resistance: never more than `most`. */
export function rubber(
  x: number,
  y: number,
  most: number,
  reach: number,
): readonly [number, number] {
  const length = Math.hypot(x, y);
  if (length < 0.001) return [0, 0];
  const give = (most * (1 - Math.exp(-length / reach))) / length;
  return [x * give, y * give];
}
