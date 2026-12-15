import type { Medium } from './media'
import type { Air } from './breeze'

type Head = {
  left: number
  right: number
  top: number
  bottom: number
  pixels: number[]
  weight: number
}
const limit = 16

// Only the built-in pond has this red-on-green artwork. Identify separate
// silhouettes at source resolution and discard seeds, glints and small buds.
function outlines(data: Uint8ClampedArray, w: number, h: number) {
  const seen = new Uint8Array(w * h),
    mask = new Uint8Array(w * h)
  const heads: Head[] = []
  for (let i = 0; i < seen.length; i++) {
    const k = i * 4
    if (data[k] > 15 && data[k] > 1.35 * Math.max(data[k + 1], data[k + 2])) seen[i] = 1
  }
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue
    const queue = [i]
    seen[i] = 0
    let left = w,
      right = 0,
      top = h,
      bottom = 0
    for (let j = 0; j < queue.length; j++) {
      const p = queue[j],
        x = p % w,
        y = Math.floor(p / w)
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
      for (const n of [p - w, p + w, x ? p - 1 : -1, x < w - 1 ? p + 1 : -1]) {
        if (seen[n]) {
          seen[n] = 0
          queue.push(n)
        }
      }
    }
    if (queue.length < w * h * 0.0005 || heads.length >= limit) continue
    heads.push({ left, right, top, bottom, pixels: queue, weight: 1 })
    for (const p of queue) mask[p] = heads.length
  }
  return { mask, heads }
}

// Approximate only what was hidden. Reflect the adjacent background across
// the nearer horizontal edge. Never borrow colour from a neighbouring bloom.
function underlay(data: Uint8ClampedArray, mask: Uint8Array, w: number) {
  const layer = new Uint8Array(data.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const first = i
    while ((i + 1) % w && mask[i + 1]) i++
    const last = i
    for (let p = first; p <= last; p++) {
      const side = p - first <= last - p ? -1 : 1
      const edge = side < 0 ? first : last
      let sample = edge + side * (Math.abs(edge - p) + 2)
      const outside = (q: number) => Math.floor(q / w) !== Math.floor(p / w) || !!mask[q]
      if (outside(sample)) sample = edge + side
      if (outside(sample)) sample = side < 0 ? last + 1 : first - 1
      if (outside(sample)) sample = p
      for (let k = 0; k < 3; k++) layer[4 * p + k] = data[4 * sample + k]
      layer[4 * p + 3] = mask[p]
    }
  }
  return layer
}

export function pondFlowers(gl: WebGL2RenderingContext, source: Medium, program: WebGLProgram) {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = source.width),
    h = (canvas.height = source.height)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, 0, 0)
  const data = ctx.getImageData(0, 0, w, h).data
  const { mask, heads } = outlines(data, w, h)
  const layer = underlay(data, mask, w)
  for (let i = 0; i < mask.length; i++) if (mask[i]) mask[i] = 255
  const tex = gl.createTexture()
  gl.activeTexture(gl.TEXTURE15)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, layer)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.activeTexture(gl.TEXTURE0)
  gl.useProgram(program)
  gl.uniform1i(gl.getUniformLocation(program, 'underlay'), 15)
  const boxes = new Float32Array(limit * 4)
  const shifts = new Float32Array(limit * 2)
  const count = gl.getUniformLocation(program, 'flowerCount')
  const bounds = gl.getUniformLocation(program, 'bounds[0]')
  const offsets = gl.getUniformLocation(program, 'shifts[0]')
  let revision = -1
  function update(
    air: Air | undefined,
    direction: number,
    strength: number,
    area?: { revision: number; brush: Uint8Array },
  ) {
    gl.uniform1i(count, air && area ? heads.length : 0)
    if (!air || !area) return
    // Pressure controls the travel of the connected head. Blending a partially
    // transparent copy over its old location would leave a double image.
    if (revision !== area.revision) {
      for (const head of heads) {
        let sum = 0
        for (const i of head.pixels) sum += area.brush[i]
        head.weight = sum / (255 * head.pixels.length)
      }
      revision = area.revision
    }
    const angle = (direction * Math.PI) / 180
    heads.forEach(({ left, right, top, bottom, weight }, i) => {
      const x = (left + right + 1) / (2 * w),
        y = (top + bottom + 1) / (2 * h)
      const push = air(x, y, 0.215),
        late = air(x, y, 0.335)
      const lean = strength * weight * 0.029 * (1.12 * push - 0.12 * late)
      const lift = strength * weight * 0.008 * (late - push)
      const dx = ((Math.cos(angle) * lean - Math.sin(angle) * lift) * h) / w
      const dy = Math.sin(angle) * lean + Math.cos(angle) * lift
      shifts.set([dx, dy], 2 * i)
      boxes.set(
        [
          left / w + Math.min(0, dx),
          top / h + Math.min(0, dy),
          (right + 1) / w + Math.max(0, dx),
          (bottom + 1) / h + Math.max(0, dy),
        ],
        4 * i,
      )
    })
    gl.uniform4fv(bounds, boxes)
    gl.uniform2fv(offsets, shifts)
  }
  return { mask, update, dispose: () => gl.deleteTexture(tex) }
}
