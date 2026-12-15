import { smooth } from './mask'

// Small islands share a pivot and move as units. Large brush strokes admit
// several wind patches. The lower edge of each island acts as its own anchor.
export function islands(
  mask: Uint8Array,
  width: number,
  height: number,
  cols: number,
  rows: number,
) {
  const stride = cols + 1,
    n = stride * (rows + 1)
  const group = new Uint8Array(n)
  const sites = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    const x = i % stride,
      y = Math.floor(i / stride)
    const weight =
      mask[Math.round((y * (height - 1)) / rows) * width + Math.round((x * (width - 1)) / cols)]
    group[i] = weight
    sites[i * 3] = x / cols
    sites[i * 3 + 1] = y / rows
    sites[i * 3 + 2] = 1
  }
  for (let i = 0; i < n; i++) {
    if (!group[i]) continue
    const queue = [i]
    group[i] = 0
    let left = cols,
      right = 0,
      top = rows,
      bottom = 0
    for (let j = 0; j < queue.length; j++) {
      const k = queue[j],
        x = k % stride,
        y = Math.floor(k / stride)
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      for (const next of [k - stride, k + stride, x ? k - 1 : -1, x < cols ? k + 1 : -1]) {
        if (group[next]) {
          group[next] = 0
          queue.push(next)
        }
      }
    }
    const span = Math.max((right - left) / cols, (bottom - top) / rows)
    const joined = 1 - smooth((span - 0.09) / 0.18)
    for (const k of queue) {
      const x = k % stride,
        y = Math.floor(k / stride)
      sites[k * 3] = (x + joined * ((left + right) * 0.5 - x)) / cols
      sites[k * 3 + 1] = (y + joined * ((top + bottom) * 0.5 - y)) / rows
      if (bottom > top) {
        const edge = bottom - top > 6 ? 1 : 0
        sites[k * 3 + 2] = smooth((bottom - y - edge) / Math.max(1, (bottom - top) * 0.34))
      }
    }
  }
  return sites
}
