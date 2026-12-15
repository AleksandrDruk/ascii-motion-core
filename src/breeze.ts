// A periodic set of short, travelling impulses. In each patch the pressure rises,
// subsides and leaves a smaller elastic return. No simulation history on seek.
export type Air = (x: number, y: number, lag?: number) => number
const tau = 2 * Math.PI

function lobe(t: number) {
  if (Math.abs(t) >= 1) return 0
  const v = 1 - t * t
  return v * v * v
}

export function breeze(seed: number, direction: number, cycles: number): Air {
  let state = (seed ^ 0x73893a21) >>> 0
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const angle = (direction * tau) / 360
  const time = (cycles - Math.floor(cycles)) * 12
  const phase = random() * tau
  const patches: {
    x: number
    y: number
    age: number
    stretch: number
    width: number
    duration: number
    speed: number
    power: number
    c: number
    s: number
  }[] = []
  // Two staggered visits per neighbourhood, with different headings and reach.
  for (let i = 0; i < 32; i++) {
    const x = ((i % 4) + 0.2 + 0.6 * random()) / 4
    const y = ((Math.floor(i / 4) % 4) + 0.2 + 0.6 * random()) / 4
    // Spread neighbouring arrivals over the cycle instead of clustering them.
    const band = (Math.floor(i / 4) + (i % 4) * (i < 16 ? 1 : 3)) % 4
    const start = (i >= 16 ? 6 : 0) + band * 1.5 + random() * 1.5
    const theta = angle + 0.65 * (random() - 0.5)
    const stretch = 0.32 + 0.16 * random(),
      width = 0.17 + 0.12 * random()
    const duration = 0.62 + 0.72 * random()
    const speed = 1.6 + random() * 1.8
    const power = 0.53 + 0.4 * random()
    const age = time - start - 12 * Math.round((time - start) / 12)
    if (Math.abs(age) < stretch * speed + duration * 2 + 1.6)
      patches.push({
        x,
        y,
        age,
        stretch,
        width,
        duration,
        speed,
        power,
        c: Math.cos(theta),
        s: Math.sin(theta),
      })
  }
  return (x, y, lag = 0) => {
    let push = 0
    for (const p of patches) {
      const dx = x - p.x,
        dy = y - p.y
      const u = dx * p.c + dy * p.s,
        v = dy * p.c - dx * p.s
      const r = 1 - (u / p.stretch) ** 2 - (v / p.width) ** 2
      if (r <= 0) continue
      const dt = p.age - lag - u * p.speed
      const t = (dt - 12 * Math.round(dt / 12)) / p.duration
      push += p.power * r * r * (lobe(t) - 0.23 * lobe((t - 1.09) * 1.24))
    }
    const clock = (tau * (time - lag)) / 12
    const flutter =
      0.035 * Math.sin(5 * clock + phase + 17 * x - 21 * y) +
      0.024 * Math.sin(9 * clock - 27 * x - 9 * y)
    return 0.93 * Math.tanh(1.38 * push) + flutter
  }
}
