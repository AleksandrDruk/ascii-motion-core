import { islands } from './patches'
import type { Air } from './breeze'
import { pressure, windPhase } from './materials/model'
import { createMask, presetFor, type Stroke } from './mask'
export type Motion = {
  effects: string[]
  seed: number
  zoom: number
  speed: number
  direction: number
  period: number
  windPeriod: number
  selectionWind: boolean
  strength: number
  mask: string
}

const X = 96,
  Y = 64,
  stride = 6,
  tau = Math.PI * 2
const saturate = (x: number) => Math.max(0, Math.min(x, 1))
export function surface(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  options: Motion,
  prepared?: Uint8Array,
) {
  const vao = gl.createVertexArray()
  const buffer = gl.createBuffer()
  const elements = gl.createBuffer()
  const data = new Float32Array((X + 1) * (Y + 1) * stride)
  const indices = new Uint16Array(X * Y * 6)
  let n = 0
  for (let j = 0; j <= Y; j++)
    for (let i = 0; i <= X; i++) {
      const a = j * (X + 1) + i
      data[a * stride] = i / X
      data[a * stride + 1] = j / Y
      if (i === X || j === Y) continue
      const b = a + X + 1
      indices.set([a, a + 1, b, b, a + 1, b + 1], n)
      n += 6
    }
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride * 4, 0)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride * 4, 2 * 4)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride * 4, 5 * 4)
  gl.bindVertexArray(null)

  const maps = new Map<string, ReturnType<typeof createMask>>()
  function layer(key: string) {
    if (!maps.has(key))
      maps.set(
        key,
        createMask(
          width,
          height,
          X,
          Y,
          presetFor(options.mask, key),
          key === 'wind' ? prepared : undefined,
        ),
      )
    return maps.get(key)!
  }
  function brush(stroke: Stroke) {
    const scale = stroke.space === 'viewport' ? options.zoom : 1
    layer(stroke.effect).paint({
      ...stroke,
      x: stroke.x / scale,
      y: stroke.y / scale,
      radius: stroke.radius / scale,
    })
  }
  let sites: Float32Array | undefined,
    revision = -1
  function update(seconds: number, still = false, direct = false, air?: Air, selectedWind = false) {
    const turns = (seconds * options.speed) / options.period
    const t = (turns - Math.floor(turns)) * tau
    const phaseBias = ((Math.imul(options.seed, 0x9e3779b1) >>> 0) / 4294967296 - 0.5) * 1.8
    const wind = !still && options.effects.includes('wind')
    const wave = !still && options.effects.includes('wave')
    if (air && wind && direct) {
      const mask = layer('wind')
      if (revision !== mask.revision) {
        sites = islands(mask.brush, width, height, X, Y)
        revision = mask.revision
      }
    }
    const windMap = wind && !direct && !selectedWind ? layer('wind').sample() : null
    const waveMap = wave && !direct ? layer('wave').sample() : null
    const axis = (options.direction * tau) / 360
    const c = Math.cos(axis),
      s = Math.sin(axis)
    const length = Math.min(width, height)
    for (let i = 0; i < data.length; i += stride) {
      const x = data[i],
        y = data[i + 1]
      const w = windMap?.[i / stride] ?? Number(wind),
        r = waveMap?.[i / stride] ?? Number(wave)
      const amplitude = options.strength / Math.max(1, Number(wind) + Number(wave))
      const along = x * c + y * s,
        across = y * c - x * s
      const ripple = t - tau * (0.91 * along - 0.16 * across)
      let tangent = 0,
        normal = amplitude * r * 0.064 * Math.sin(ripple),
        heightOffset = amplitude * r * 0.025 * Math.cos(ripple)
      if (w && air) {
        const k = (i / stride) * 3
        const anchored = direct && sites
        const u = anchored ? anchored[k] : x,
          v = anchored ? anchored[k + 1] : y
        const flex = anchored ? anchored[k + 2] : 1
        const delay = 0.055 + 0.16 * w * flex
        const push = air(u, v, delay),
          late = air(u, v, delay + 0.12)
        const reach = options.mask === 'hair' ? 0.022 : options.mask === 'silk' ? 0.046 : 0.025
        tangent = amplitude * w * flex * reach * (1.12 * push - 0.12 * late)
        normal += amplitude * w * flex * (late - push) * 0.009
      } else if (w) {
        const phase = windPhase(along, across, t) - 0.22 * w
        const detail = 8 * across + 3 * along + phaseBias
        tangent =
          amplitude * w * (0.007 * Math.sin(2 * phase) + 0.0025 * Math.sin(3 * phase + detail))
        normal += amplitude * w * 0.086 * pressure(phase, detail)
        heightOffset +=
          amplitude *
          w *
          0.044 *
          (0.86 * Math.sin(phase - 0.22) + 0.24 * Math.sin(3 * phase - detail))
      }
      data[i + 2] = x + ((c * tangent - s * normal) * length) / width
      data[i + 3] = y + ((s * tangent + c * normal) * length) / height
      data[i + 4] = heightOffset
      data[i + 5] = wind || wave ? Math.max(w, r) : 1
    }
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    gl.bindVertexArray(null)
  }
  // Inspect the same projected mesh that the GPU draws.
  function offset([u, v]: number[]) {
    const i = (Math.round(saturate(v) * Y) * (X + 1) + Math.round(saturate(u) * X)) * stride
    const distance = 1 - 0.48 * data[i + 4]
    return [
      ((data[i + 2] - 0.5) / distance + 0.5 - data[i]) * width,
      ((data[i + 3] - 0.5) / distance + 0.5 - data[i + 1]) * height,
    ]
  }
  return {
    update,
    offset,
    brush,
    layer,
    maps,
    dispose() {
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(buffer)
      gl.deleteBuffer(elements)
    },
  }
}
