export type Stroke = {
  effect: string
  x: number
  y: number
  radius: number
  softness?: number
  strength: number
  mode?: string
  space?: string
}
function clip(v: number) {
  return Math.max(0, Math.min(v, 1))
}
export function smooth(x: number) {
  const u = clip(x)
  return u * u * (3 - 2 * u)
}
export function presetFor(source: string, layer: string) {
  if (layer === 'wind' && source === 'pond') return 'petals'
  if (layer === 'water' && source === 'pond') return 'current'
  if (layer === 'wind' && source === 'media') return 'empty'
  if (layer === 'water' && source === 'media') return 'empty'
  if (layer === 'selection') return 'empty'
  if (layer === 'full' || source === 'media') return 'full'
  if (source === 'empty' || source === 'full' || source === 'right-half') return source
  if (layer === 'rain') return 'full'
  if (layer === 'grass') return source === 'pond' ? 'meadow' : 'ground'
  if (layer === 'wet') return source === 'pond' ? 'pool' : 'lower'
  return source === 'pond' ? 'breeze' : source
}
function preset(name: string, x: number, y: number) {
  switch (name) {
    case 'current':
    case 'meadow':
    case 'pool': {
      const d =
        Math.hypot((x - 0.48) / 0.358, (y - 0.467) / 0.267) +
        0.029 * Math.sin(29 * x - 7 * y) +
        0.034 * Math.cos(21 * y + 5 * x)
      if (name === 'pool') return smooth((0.99 - d) / 0.14)
      // Exclude the pool and solid shoreline features. No exclusion for flowers.
      const ax = x * 1536,
        ay = y * 1024
      const stone = Math.min(
        ((ax - 364) / 107) ** 2 + ((ay - 230) / 80) ** 2,
        ((ax - 259) / 68) ** 2 + ((ay - 311) / 51) ** 2,
        ((ax - 1230) / 70) ** 2 + ((ay - 400) / 50) ** 2,
        ((ax - 1027) / 121) ** 2 + ((ay - 733) / 69) ** 2,
      )
      const shore = name === 'current' ? 0.99 - d : d - 0.96
      return smooth(shore / 0.14) * smooth((stone - 1) / 0.75)
    }
    case 'ground':
      return smooth((y - 0.55) * 5)
    case 'lower':
      return smooth((y - 0.35) * 4)
    case 'linear-x':
      return x
    case 'right-half':
      return smooth((x - 0.5) * 6)
    case 'empty':
      return 0
    case 'silk':
      return smooth((x - 0.175) / 0.74)
    case 'hair':
      return smooth((x - 0.46) / 0.4) * smooth((y - 0.13) * 5) * smooth((0.97 - y) * 10)
    case 'breeze':
      return smooth(Math.min(x, 1 - x, y, 1 - y) * 7) * (0.3 + 0.7 * x)
    default:
      return 1
  }
}

export function createMask(
  width: number,
  height: number,
  cols: number,
  rows: number,
  name: string,
  prepared?: Uint8Array,
) {
  const brush = new Uint8Array(width * height)
  const vertices = new Float32Array((cols + 1) * (rows + 1))
  let revision = 0
  let dirty = true
  function reset(kind: string) {
    if (kind === 'petals' && prepared) brush.set(prepared)
    else
      for (let j = 0; j < height; j++)
        for (let i = 0; i < width; i++)
          brush[j * width + i] = Math.round(
            255 * preset(kind, i / Math.max(1, width - 1), j / Math.max(1, height - 1)),
          )
    revision++
    dirty = true
  }
  reset(name)
  function paint({ x, y, radius, softness = 0.5, strength, mode }: Stroke) {
    if (![x, y, radius, softness, strength].every(Number.isFinite) || radius <= 0)
      throw RangeError('Bad stroke')
    const feather = clip(softness) * radius
    for (let j = Math.max(0, Math.ceil(y - radius)); j <= Math.min(height - 1, y + radius); j++)
      for (let i = Math.max(0, Math.ceil(x - radius)); i <= Math.min(width - 1, x + radius); i++) {
        const d = Math.hypot(i - x, j - y)
        if (d > radius) continue
        const amount = clip(strength) * (feather ? smooth((radius - d) / feather) : 1)
        const k = j * width + i
        brush[k] =
          mode === 'erase'
            ? Math.min(brush[k], Math.round(255 * (1 - amount)))
            : Math.max(brush[k], Math.round(255 * amount))
      }
    revision++
    dirty = true
  }
  function sample() {
    if (!dirty) return vertices
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        vertices[j * (cols + 1) + i] =
          brush[
            Math.round((j * (height - 1)) / rows) * width + Math.round((i * (width - 1)) / cols)
          ] / 255
      }
    // Limit strain on the free side of a sharp mask, never move a pinned vertex.
    for (const step of [1, -1]) {
      for (let k = step > 0 ? 0 : vertices.length - 1; k >= 0 && k < vertices.length; k += step) {
        const left = k - step,
          up = k - step * (cols + 1)
        if (k % (cols + 1) !== (step > 0 ? 0 : cols))
          vertices[k] = Math.min(vertices[k], vertices[left] + 0.08)
        if (up >= 0 && up < vertices.length)
          vertices[k] = Math.min(vertices[k], vertices[up] + 0.095)
      }
    }
    dirty = false
    return vertices
  }
  return {
    get revision() {
      return revision
    },
    paint,
    sample,
    reset,
    brush,
    restore(value: Uint8Array) {
      if (value.length !== brush.length) throw Error('Mask dimensions differ')
      brush.set(value)
      revision++
      dirty = true
    },
  }
}
