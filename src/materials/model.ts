import type { Air } from '../breeze'
export type Materials = { grass: number; rain: number; wet: number; water?: number }
export function updateMaterials(
  state: Materials = { grass: 0, rain: 0, wet: 0 },
  patch: Partial<Materials> = {},
): Materials {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch))
    throw Error('Invalid material data')
  for (const [id, value] of Object.entries(patch)) {
    if (
      !['grass', 'rain', 'wet', 'water'].includes(id) ||
      !Number.isFinite(value) ||
      value < 0 ||
      value > 1
    )
      throw Error('Invalid material value for ' + id)
  }
  return { ...state, ...patch }
}
const tau = 2 * Math.PI

// All harmonics use integral multiples of the scene clock. The crosswind offset
// keeps the gust coherent without making it a straight line across the image.
export function windPhase(along: number, across: number, time: number) {
  return time - tau * (0.82 * along + 0.04 * across + 0.024 * Math.sin(10 * across + 2 * along))
}

export function pressure(angle: number, detail: number) {
  return (
    0.43 * Math.cos(angle) +
    0.17 * Math.cos(2 * angle + 0.42) +
    0.06 * Math.cos(3 * angle + 0.65) +
    0.032 * Math.sin(4 * angle + detail)
  )
}

export function gust(x: number, y: number, phase: number, c: number, s: number, variation: number) {
  const along = x * c + y * s
  const across = y * c - x * s
  return pressure(windPhase(along, across, phase * tau), 8 * across + 3 * along + variation)
}

// Coordinates are normalised to the image. Phase is measured in cycles.
export function blade(
  x: number,
  y: number,
  phase: number,
  direction: number,
  strength: number,
  variation: number,
  heightFactor = 0.6,
  air?: Air,
) {
  const axis = (direction * tau) / 360
  const eddy = Math.sin(12 * x + 7 * y) + 0.55 * Math.cos(21 * y - 6 * x)
  const fan = variation * 2 - 1
  const c = Math.cos(axis),
    s = Math.sin(axis)
  const detail = 0.5 + 0.28 * Math.sin(29 * x - 12 * y) + fan * 0.16
  const lag = 0.014 + 0.032 * heightFactor
  const along = x * c + y * s,
    across = y * c - x * s
  const front = windPhase(along, across, phase * tau)
  const wave = air
    ? air(x, y, lag * 4)
    : pressure(front - tau * lag, 8 * across + 3 * along + detail)
  // The stalk starts recovering before its tip. Its curvature therefore depends
  // on the direction of travel even as it crosses the same inclination.
  const push = air ? air(x, y) : pressure(front, 8 * across + 3 * along + detail)
  // A crosswind bends the blade sideways. Motion towards the viewer changes
  // its projected height independently, so diagonal winds cannot cancel out.
  const response = strength * c
  const lean = 0.29 * eddy + 0.49 * fan + response * (0.78 * wave + 0.15)
  const angle =
    Math.abs(lean) <= 1.15
      ? lean
      : Math.sign(lean) * (1.15 + 0.35 * Math.tanh((Math.abs(lean) - 1.15) / 0.35))
  const height =
    (0.009 + 0.021 * heightFactor) * (0.6 + 0.58 * y) * (1 - 0.18 * strength * s * wave)
  // Signed sagitta as a fraction of length. Bending increases towards the tip.
  const bend = -0.15 * Math.sin(1.7 * angle) - 0.028 * fan + 0.14 * response * (push - wave)
  return {
    x,
    y,
    tipX: x + (Math.sin(angle) * height) / 1.5,
    tipY: y - Math.cos(angle) * height,
    bend,
  }
}

// Seconds from the impact within a four-second reference period.
// Solve backwards from the same landing point used by the spray and the ring.
export function drop(
  x: number,
  y: number,
  seconds: number,
  depth: number,
  drift: number,
  impactPhase = 0,
  air?: Air,
) {
  const age = seconds - 4 * Math.floor((seconds + 2) / 4)
  const t = Math.max(0, -age)
  const velocity = 1.35 + 0.87 * depth
  const distance = t * (velocity - 0.38 * t)
  // Over the short flight, interpolate wind velocity from two samples of
  // the passing front. Integrate backwards so no gust can move the impact.
  const c = Math.sign(drift)
  const response = (phase: number) =>
    drift *
    velocity *
    (0.95 -
      0.26 * depth +
      0.87 * (air ? air(x, y, age + 4 * (impactPhase - phase)) : gust(x, y, phase, c, 0, 0.5)))
  const hitSpeed = response(impactPhase)
  const acceleration = (hitSpeed - response(impactPhase - 0.2)) / 0.8
  const speedX = hitSpeed - acceleration * t
  const duration = 0.48 + 0.32 * depth
  const life = Math.min(1, Math.max(0, age / duration))
  return {
    age,
    x: x - t * (hitSpeed - 0.5 * acceleration * t),
    slope: speedX / Math.max(0.4, velocity - 0.76 * t),
    y: y - distance,
    fall: age < 0 ? Math.min(1, -age * 75) : 0,
    splash: age < 0 ? 0 : Math.max(0, 1 - age / 0.12),
    ring: age < 0 ? 0 : (1 - life) * (1 - life),
    radius: (0.005 + 0.043 * (1 - (1 - life) ** 2)) * (0.55 + 0.45 * depth),
  }
}

// Secondary drops start at contact and follow separate ballistic arcs.
export function spray(age: number, depth: number, side: number, wind: number) {
  const skew = Math.sin(depth * 37) * side
  const duration = 0.14 + 0.075 * depth + 0.023 * skew
  const t = Math.max(0, Math.min(1, age / duration))
  return {
    height: (0.007 + 0.012 * depth + 0.003 * skew) * 4 * t * (1 - t),
    offset: t * (side * (0.011 + 0.01 * depth - 0.002 * skew) + 0.018 * wind * t),
    alpha: Math.min(1, 10 * t) * (1 - t * t) * (0.68 + 0.32 * depth),
  }
}

// The same seed gives a stable prefix when density changes.
function points(seed: number, count: number) {
  const result = new Float32Array(count * 4)
  let value = seed | 0
  for (let i = 0; i < result.length; i++) {
    value = (Math.imul(value, 1664525) + 1013904223) | 0
    result[i] = (value >>> 0) / 4294967296
  }
  return result
}

export const tuftSize = 5

// Leave gaps between fans rather than changing the coverage mask.
function meadow(seed: number) {
  const centers = points(seed, 3520)
  const roots = new Float32Array(centers.length * tuftSize)
  for (let i = 0; i < centers.length; i += 4) {
    const jitter = centers[i + 2]
    const size = 0.6 + 0.4 * centers[i + 3]
    const x = 0.003 + 0.994 * centers[i],
      y = 0.003 + 0.994 * centers[i + 1]
    for (let j = 0; j < tuftSize; j++) {
      const k = i * tuftSize + 4 * j
      const offset = (j - 2) * 0.5
      const detail = Math.sin(j * 13.47 + jitter * 23)
      roots[k] = x + offset * 0.0022 * size
      roots[k + 1] = y + detail * 0.00095
      roots[k + 2] = 0.5 + 0.435 * offset + 0.06 * detail
      roots[k + 3] = size * (0.92 - 0.46 * Math.abs(offset) + 0.08 * detail)
    }
  }
  return roots
}

export function distribution(seed: number) {
  return { grass: meadow(seed), rain: points(seed ^ 0x7f4a7c15, 1420) }
}
