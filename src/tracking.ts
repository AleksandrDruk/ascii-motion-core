type Frame = Pick<ImageData, 'data' | 'width' | 'height'>
type Point = { x: number; y: number; k: number; weight: number }
export type Shift = [number, number] | null | undefined

function difference(a: Uint8ClampedArray, i: number, b: Uint8ClampedArray, j: number) {
  return Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2])
}

// Use the original reference even after seeking or losing the subject. Compare
// colours inside the selection and edge strength (not background colour) around it.
export function template(frame: Frame, mask: Uint8Array) {
  const { width: w, height: h, data } = frame
  const ids = []
  let left = w,
    right = 0,
    top = h,
    bottom = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 64) continue
    const x = i % w,
      y = Math.floor(i / w)
    left = Math.min(x, left)
    right = Math.max(x, right)
    top = Math.min(y, top)
    bottom = Math.max(y, bottom)
    ids.push(i)
  }
  if (ids.length < 6) throw Error('Выдели участок покрупнее.')
  const points: Point[] = []
  const step = Math.max(1, Math.ceil(ids.length / 80))
  for (let i = 0; i < ids.length; i += step) {
    const k = ids[i]
    points.push({ x: k % w, y: Math.floor(k / w), k: k * 4, weight: mask[k] / 255 })
  }
  const edges = []
  for (const p of points) {
    for (const [dx, dy] of [
      [-4, 0],
      [4, 0],
      [0, -4],
      [0, 4],
    ]) {
      const x = p.x + dx,
        y = p.y + dy
      if (x < 0 || x >= w || y < 0 || y >= h || mask[y * w + x] > 64) continue
      const k = 4 * (y * w + x)
      const strength = Math.min(180, difference(data, p.k, data, k))
      if (strength > 60) edges.push({ from: p.k, k, strength })
    }
  }
  return { data, w, h, points, edges, left, right, top, bottom }
}

export function match(ref: ReturnType<typeof template>, frame: Frame): Shift {
  const { w, h, points, data, edges, left, right, top, bottom } = ref
  if (frame.width !== w || frame.height !== h) return null
  const pixels = frame.data
  const score = (dx: number, dy: number) => {
    const d = (dy * w + dx) * 4
    let error = 0,
      weight = 0
    for (const p of points) {
      error += p.weight * Math.min(300, difference(pixels, p.k + d, data, p.k))
      weight += p.weight
    }
    let boundary = 0
    for (const e of edges) {
      const index = e.k / 4
      const x = (index % w) + dx,
        y = Math.floor(index / w) + dy
      const edge =
        x < 0 || x >= w || y < 0 || y >= h ? 0 : difference(pixels, e.from + d, pixels, e.k + d)
      boundary += Math.abs(Math.min(180, edge) - e.strength)
    }
    return error / weight + (0.6 * boundary) / Math.max(1, edges.length)
  }
  let best = Infinity,
    bx = 0,
    by = 0
  const costs = new Float32Array(w * h)
  for (let y = -top; y < h - bottom; y++)
    for (let x = -left; x < w - right; x++) {
      const cost = score(x, y)
      costs[(top + y) * w + left + x] = cost
      if (cost < best) {
        best = cost
        bx = x
        by = y
      }
    }
  if (best > 65) return null
  const radius = Math.max(3, Math.min(right - left, bottom - top) * 0.48)
  for (let y = -top; y < h - bottom; y++)
    for (let x = -left; x < w - right; x++) {
      if ((x - bx) ** 2 + (y - by) ** 2 > radius ** 2 && costs[(top + y) * w + left + x] < best + 9)
        return null
    }
  return [bx / w, by / h]
}

export function selectionTracker(video: HTMLVideoElement, mask: Uint8Array) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 160 / Math.max(video.width, video.height))
  const w = (canvas.width = Math.max(1, Math.round(video.width * scale)))
  const h = (canvas.height = Math.max(1, Math.round(video.height * scale)))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const read = () => {
    ctx.drawImage(video, 0, 0, w, h)
    return ctx.getImageData(0, 0, w, h)
  }
  const sample = Uint8Array.from({ length: w * h }, (_, i) => {
    const x = Math.floor((((i % w) + 0.5) * video.width) / w)
    const y = Math.floor(((Math.floor(i / w) + 0.5) * video.height) / h)
    return mask[y * video.width + x]
  })
  const ref = template(read(), sample)
  return () => match(ref, read())
}
