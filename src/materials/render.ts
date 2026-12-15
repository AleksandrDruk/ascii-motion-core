import type { Air } from '../breeze'
import type { Motion } from '../surface'
import type { createMask } from '../mask'
import { blade, drop, spray, distribution, tuftSize, type Materials } from './model'
import { attachGlyphs, glyphShader } from './glyphs'
import vertex from './stroke.vert?raw'
import fragment from './stroke.frag?raw'

type Mask = ReturnType<typeof createMask>
type GL = WebGL2RenderingContext
type Compile = (gl: GL, frag: string, vert: string) => WebGLProgram
const CAPACITY = 30000
const stride = 8

export function materialPass(
  gl: GL,
  compile: Compile,
  width: number,
  height: number,
  layer: (id: string) => Mask,
) {
  const program = compile(gl, glyphShader(fragment), vertex)
  const vao = gl.createVertexArray()
  const buffer = gl.createBuffer()
  const vertices = gl.createBuffer()
  const strokes = new Float32Array(CAPACITY * stride * 4)
  const elements = new Uint32Array(CAPACITY * 6)
  for (let i = 0; i < CAPACITY; i++) {
    const k = i * 4
    elements.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], 6 * i)
  }
  const textures = new Map<string, { tex: WebGLTexture; revision: number }>()
  let used = 0,
    seed = NaN,
    samples = distribution(0)
  const scale = Math.max(0.6, Math.min(gl.drawingBufferHeight, gl.drawingBufferWidth) / 900)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, strokes.byteLength, gl.DYNAMIC_DRAW)
  for (const index of [0, 1]) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, 4, gl.FLOAT, false, stride * 4, index * 16)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vertices)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, elements, gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  gl.useProgram(program)
  gl.uniform2f(
    gl.getUniformLocation(program, 'size'),
    gl.drawingBufferWidth,
    gl.drawingBufferHeight,
  )
  attachGlyphs(gl, program)
  gl.uniform1i(gl.getUniformLocation(program, 'source'), 0)
  gl.uniform1i(gl.getUniformLocation(program, 'substrate'), 3)
  gl.uniform1i(gl.getUniformLocation(program, 'region'), 5)
  const wetUniform = gl.getUniformLocation(program, 'wetRegion')

  function mask(name: string, unit: number) {
    const data = layer(name)
    gl.activeTexture(gl.TEXTURE0 + unit)
    let handle = textures.get(name)
    if (!handle) {
      handle = { tex: gl.createTexture()!, revision: -1 }
      textures.set(name, handle)
      gl.bindTexture(gl.TEXTURE_2D, handle.tex)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, width, height)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    }
    gl.bindTexture(gl.TEXTURE_2D, handle.tex)
    if (data.revision !== handle.revision) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, data.brush)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
      handle.revision = data.revision
    }
    return data.brush
  }
  function line(
    x: number,
    y: number,
    u: number,
    v: number,
    radius: number,
    alpha: number,
    tint: number,
    kind: number,
  ) {
    if (used === strokes.length) flush()
    strokes[used++] = x
    strokes[used++] = y
    strokes[used++] = u
    strokes[used++] = v
    strokes[used++] = radius * scale
    strokes[used++] = alpha
    strokes[used++] = tint
    strokes[used++] = kind
    strokes.copyWithin(used, used - stride, used)
    strokes.copyWithin(used + stride, used - stride, used + stride)
    used += 3 * stride
  }
  function flush() {
    if (!used) return
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, strokes, 0, used)
    gl.drawElements(gl.TRIANGLES, (6 * used) / (4 * stride), gl.UNSIGNED_INT, 0)
    used = 0
  }
  function grass(phase: number, motion: Motion, density: number, air?: Air) {
    const region = mask('grass', 5)
    const count = Math.round((samples.grass.length / (4 * tuftSize)) * density) * tuftSize
    for (let i = 0; i < count * 4; i += 4) {
      const x = samples.grass[i],
        y = samples.grass[i + 1],
        variation = samples.grass[i + 2]
      if (!region[Math.floor(y * height) * width + Math.floor(x * width)]) continue
      const b = blade(
        x,
        y,
        phase,
        motion.direction,
        motion.strength,
        variation,
        samples.grass[i + 3],
        air,
      )
      line(
        x,
        y,
        x + ((b.tipX - x) * 1.5 * height) / width,
        b.tipY,
        0.63 + 0.6 * y,
        0.66 + 0.31 * samples.grass[i + 3],
        b.bend,
        0,
      )
    }
    flush()
  }
  function ripple(
    x: number,
    y: number,
    radius: number,
    alpha: number,
    depth: number,
    aspect: number,
  ) {
    const count = 16
    for (let j = 0; j < count; j++) {
      const a = ((j + 0.22 * depth) * 2 * Math.PI) / count
      const b = a + ((0.68 + 0.19 * depth) * 2 * Math.PI) / count
      line(
        x + radius * aspect * Math.cos(a),
        y + radius * 0.42 * Math.sin(a),
        x + radius * aspect * Math.cos(b),
        y + radius * 0.42 * Math.sin(b),
        0.8,
        alpha,
        depth,
        3,
      )
    }
  }
  function rain(phase: number, motion: Motion, settings: Materials, air?: Air) {
    const region = mask('rain', 5)
    const wet = settings.wet > 0 ? mask('wet', 6) : null
    gl.uniform1i(wetUniform, wet ? 6 : 5)
    const aspect = height / width
    const horizontal = Math.cos((motion.direction * Math.PI) / 180)
    const drift = Math.abs(horizontal) < 1e-6 ? 0 : motion.strength * horizontal * 0.19 * aspect
    const count = Math.floor(1420 * settings.rain)
    for (let id = 0; id < count; id++) {
      const i = 4 * id
      const x = samples.rain[i],
        y = samples.rain[i + 1],
        depth = samples.rain[i + 2]
      const index =
        Math.min(height - 1, Math.floor(y * height)) * width +
        Math.min(width - 1, Math.floor(x * width))
      if (!region[index]) continue
      const impact = samples.rain[i + 3]
      const d = drop(x, y, (phase - impact) * 4, depth, drift, impact, air)
      if (d.fall > 0 && d.y > 0) {
        // Constant projected length per drop avoids switching glyph count mid-flight.
        const length = (0.021 + depth * 0.038) / Math.hypot(1, d.slope / aspect)
        line(
          d.x - d.slope * length,
          d.y - length,
          d.x,
          d.y,
          0.5 + 0.48 * depth,
          d.fall * (0.2 + 0.65 * depth),
          depth,
          1,
        )
      }
      if (d.ring > 0 && wet?.[index]) {
        ripple(x, y, d.radius, d.ring * settings.wet * 0.9 * (wet[index] / 255), depth, aspect)
      }
      if (d.splash > 0) line(x - 0.004 * aspect, y, x + 0.004 * aspect, y, 1.6, d.splash, depth, 2)
      if (d.age > 0 && d.age < 0.24) {
        for (const side of [-1, 1]) {
          const bead = spray(d.age, depth, side, d.slope / aspect)
          if (!bead.alpha) continue
          const u = x + bead.offset * aspect,
            v = y - bead.height
          const dx = side * 0.001 * aspect
          line(u - dx, v + 0.001, u + dx, v - 0.001, 0.94, bead.alpha, depth, 2)
        }
      }
    }
    flush()
  }
  function draw(phase: number, motion: Motion, settings: Materials, air?: Air) {
    if (motion.seed !== seed) {
      seed = motion.seed
      samples = distribution(seed)
    }
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.enable(gl.BLEND)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform1i(wetUniform, 5)
    if (settings.grass) grass(phase, motion, settings.grass, air)
    if (settings.rain) rain(phase, motion, settings, air)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(null)
    gl.activeTexture(gl.TEXTURE0)
  }
  function dispose() {
    for (const { tex } of textures.values()) gl.deleteTexture(tex)
    gl.deleteBuffer(vertices)
    gl.deleteBuffer(buffer)
    gl.deleteVertexArray(vao)
    gl.deleteProgram(program)
  }
  return { draw, dispose }
}
