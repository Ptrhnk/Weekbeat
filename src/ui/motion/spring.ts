/**
 * The motion's timing. Opening and closing a panel ride a spring tuned with the
 * user in a prototype; it is baked into a CSS `linear()` curve so a View
 * Transition can play it, since a transition cannot take a JS spring.
 */

export type Spring = {
  /** A CSS `linear()` easing that traces the spring. */
  curve: string
  /** How long it runs: until the wobble is under 0.2%. */
  ms: number
  /** When it first reaches the target, before the overshoot. */
  arrive: number
}

const SAMPLES = 64

/**
 * A spring as react-spring takes it (tension, friction, mass 1), sampled from
 * its step response. The last point is forced to 1 so the curve ends exactly
 * where the transition does; the error there is below 0.2%.
 */
export function springCurve(tension: number, friction: number): Spring {
  const omega = Math.sqrt(tension)
  const zeta = friction / (2 * omega)
  const damped = omega * Math.sqrt(1 - zeta * zeta)
  const seconds = 6.2 / (zeta * omega)
  const points: number[] = []
  for (let i = 0; i <= SAMPLES; i++) {
    const t = (i / SAMPLES) * seconds
    const x = 1 - Math.exp(-zeta * omega * t) * (Math.cos(damped * t) + ((zeta * omega) / damped) * Math.sin(damped * t))
    points.push(Number(x.toFixed(4)))
  }
  points[points.length - 1] = 1
  return {
    curve: `linear(${points.join(', ')})`,
    ms: Math.round(seconds * 1000),
    arrive: Math.round(((Math.PI - Math.acos(zeta)) / damped) * 1000),
  }
}

/** Opening: a little bounce, quick to arrive. The user found 320 too lazy. */
export const OPEN = springCurve(450, 26.1)
/** Closing: barely overshoots, so the panel settles into the block. */
export const CLOSE = springCurve(387, 30.9)

/** Everything that is not a spring. */
export const EASE = 'cubic-bezier(.2, .8, .2, 1)'

export const MS = { look: 280, swap: 180, board: 200, settle: 160, enter: 180, exit: 160 } as const
