export { selectionTracker } from './tracking'
import type { Shift } from './tracking'
export { analyzer } from './vision'
export { classMap, regionNames } from './regions'
export { presetFor } from './mask'
export { decode, release } from './media'
import { pondFlowers } from './flowers'
import { breeze } from './breeze'
import { regionTexture } from './regions'
import type { Medium } from './media'
export { timeline } from './timeline'
import { updateMaterials, type Materials } from './materials/model'
import { materialPass } from './materials/render'
import { makeAtlas } from './atlas'
import { attachGlyphs, glyphShader, uploadGlyphs } from './materials/glyphs'
import { surface, type Motion } from './surface'
import surfaceVertex from './surface.vert?raw'
import { coveragePass, localMask } from './coverage'
import coverageShader from './coverage.frag?raw'
import vertex from './fullscreen.vert?raw'
import sample from './grid.frag?raw'
import structure from './structure.glsl?raw'
import motesVert from './motes.vert?raw'
import motesFrag from './motes.frag?raw'
import display from './display.frag?raw'

export type Appearance = {
  adaptive: boolean
  edge: number
  brightness: number
  gamma: number
  contrast: number
  palette: 'mono' | 'original'
  background: string
}
export type Layout = Partial<Appearance & Motion> & {
  columns: number
  rows: number
  cellWidth: number
  cellHeight: number
  scope?: 'full' | 'selection'
  materials?: Partial<Materials>
  charset?: string
  font?: string
}
type GL = WebGL2RenderingContext

function compile(gl: GL, fragment: string, vs = vertex) {
  const program = gl.createProgram()!
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader)!)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!)
  return program
}

export function prepare(canvas: HTMLCanvasElement, bitmap: Medium, layout: Layout) {
  let tracking: Shift
  let scope = layout.scope ?? 'full'
  let coverage: ReturnType<typeof coveragePass> | undefined
  let precise: ReturnType<typeof localMask> | undefined
  let waterMask: ReturnType<typeof localMask> | undefined
  const materials = updateMaterials(undefined, layout.materials)
  const { columns, rows, cellWidth, cellHeight } = layout
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
  })
  if (!gl) throw Error('WebGL 2 unavailable')
  const width = Math.round(columns * cellWidth),
    height = Math.round(rows * cellHeight)
  const sourceSize = [bitmap.width, bitmap.height]
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (
    ![columns, rows, width, height, ...sourceSize].every(
      (n) => Number.isInteger(n) && n > 0 && n <= max,
    )
  )
    throw RangeError('Image or output exceeds texture size')
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  canvas.width = Math.round(width * devicePixelRatio)
  canvas.height = Math.round(height * devicePixelRatio)
  const font = layout.font === 'monospace-alt' ? 'Courier, monospace' : layout.font
  const { glyphs, lookup, canvas: sheet } = makeAtlas(layout.charset, font)
  let glyphBank: WebGLTexture | null = null
  const motion: Motion = {
    zoom: layout.zoom ?? 1,
    direction: layout.direction ?? 0,
    speed: layout.speed ?? 1,
    seed: layout.seed ?? 41,
    effects: layout.effects ?? [],
    period: layout.period ?? 4,
    windPeriod: layout.windPeriod ?? layout.period ?? 12,
    selectionWind: layout.selectionWind ?? false,
    strength: layout.strength ?? 1,
    mask: layout.mask ?? 'full',
  }
  const sampling = compile(gl, sample.replace('// @structure', structure), surfaceVertex),
    drawing = compile(gl, display)
  const flowers = motion.mask === 'pond' ? pondFlowers(gl, bitmap, sampling) : undefined
  const sheetMesh = surface(gl, bitmap.width, bitmap.height, motion, flowers?.mask)
  const motes = compile(gl, glyphShader(motesFrag), motesVert)
  gl.useProgram(motes)
  attachGlyphs(gl, motes)
  gl.uniform1i(gl.getUniformLocation(motes, 'colors'), 3)
  gl.uniform1i(gl.getUniformLocation(motes, 'symbols'), 4)
  gl.uniform2f(gl.getUniformLocation(motes, 'size'), canvas.width, canvas.height)
  const fbo = gl.createFramebuffer()
  const textures: WebGLTexture[] = []
  const texture = (data: TexImageSource | Uint8Array | null, w: number, h: number, mip = false) => {
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + textures.length)
    textures.push(tex)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mip ? gl.LINEAR : gl.NEAREST)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mip ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST,
    )
    if (!data || data instanceof Uint8Array)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data)
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data)
    if (mip) gl.generateMipmap(gl.TEXTURE_2D)
    return tex
  }
  const sourceTexture = texture(bitmap, bitmap.width, bitmap.height, true)
  texture(lookup, 256, 1)
  texture(sheet, sheet.width, sheet.height, true)
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  const attachments = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]
  for (const slot of attachments.slice(0, 2)) {
    const tex = texture(null, columns, rows)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, slot, gl.TEXTURE_2D, tex, 0)
  }
  // Four unfiltered RGBA samples per cell. Units 5–12 are reserved by the overlays.
  const detail = gl.createTexture()!
  textures.push(detail)
  gl.activeTexture(gl.TEXTURE13)
  gl.bindTexture(gl.TEXTURE_2D, detail)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, columns, rows)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, detail, 0)
  const zero = new Float32Array(4),
    blank = new Uint32Array(4)
  gl.drawBuffers(attachments)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error('Incomplete grid')
  gl.disable(gl.DITHER)
  gl.useProgram(sampling)
  gl.uniform1i(gl.getUniformLocation(sampling, 'source'), 0)
  gl.uniform1i(gl.getUniformLocation(sampling, 'ramp'), 1)
  gl.uniform2f(gl.getUniformLocation(sampling, 'grid'), columns, rows)
  gl.uniform1f(
    gl.getUniformLocation(sampling, 'roundStroke'),
    glyphs.findIndex((g) => g === 'o' || g === 'O' || g === '0'),
  )
  gl.uniform4fv(
    gl.getUniformLocation(sampling, 'strokes'),
    ['/', '\\', '|', '-'].map((g) => glyphs.indexOf(g)),
  )
  const settings: Appearance = {
    adaptive: layout.adaptive ?? false,
    edge: layout.edge ?? 0.75,
    brightness: layout.brightness ?? 0,
    gamma: layout.gamma ?? 1,
    contrast: layout.contrast ?? 1,
    palette: layout.palette ?? 'original',
    background: layout.background ?? 'transparent',
  }
  gl.useProgram(drawing)
  gl.uniform1i(gl.getUniformLocation(drawing, 'detailMap'), 13)
  gl.uniform1i(gl.getUniformLocation(drawing, 'density'), 1)
  gl.uniform1i(gl.getUniformLocation(drawing, 'atlas'), 2)
  gl.uniform1i(gl.getUniformLocation(drawing, 'colors'), 3)
  gl.uniform1i(gl.getUniformLocation(drawing, 'symbols'), 4)
  gl.uniform1f(gl.getUniformLocation(drawing, 'count'), glyphs.length)
  gl.uniform2f(gl.getUniformLocation(drawing, 'size'), canvas.width, canvas.height)
  const configure = (
    patch: Partial<Appearance & Motion> & {
      scope?: 'full' | 'selection'
      materials?: Partial<Materials>
    },
  ) => {
    const updated = updateMaterials(materials, patch.materials)
    const next = { ...settings, ...patch }
    const bg = next.background
    if (bg !== 'transparent' && !/^#[a-f0-9]{6}$/i.test(bg)) throw Error('Invalid background color')
    if (
      ![next.edge, next.gamma, next.brightness, next.contrast].every(Number.isFinite) ||
      next.gamma <= 0
    )
      throw Error('Invalid tone parameters')
    const windPeriod = 'windPeriod' in patch ? patch.windPeriod : motion.windPeriod
    if (typeof windPeriod !== 'number' || !Number.isFinite(windPeriod) || windPeriod <= 0)
      throw Error('Invalid wind period')
    if (patch.period !== undefined && !(patch.period > 0)) throw Error('Invalid period')
    for (const key of Object.keys(motion))
      if (key in patch) Object.assign(motion, { [key]: patch[key as keyof Motion] })
    if (patch.scope) scope = patch.scope
    Object.assign(materials, updated)
    Object.assign(settings, next)
    gl.useProgram(sampling)
    gl.uniform1i(gl.getUniformLocation(sampling, 'adaptive'), Number(settings.adaptive))
    gl.uniform1f(gl.getUniformLocation(sampling, 'edge'), settings.edge)
    gl.uniform3f(
      gl.getUniformLocation(sampling, 'tone'),
      settings.gamma,
      settings.contrast,
      settings.brightness,
    )
    gl.uniform1i(gl.getUniformLocation(sampling, 'grayscale'), Number(settings.palette === 'mono'))
    gl.useProgram(drawing)
    const rgb =
      bg === 'transparent'
        ? [0, 0, 0, 0]
        : [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16) / 255).concat(1)
    gl.uniform4fv(gl.getUniformLocation(drawing, 'background'), rgb)
  }
  const regionMap = regionTexture(gl, sampling)
  let overlays: ReturnType<typeof materialPass> | undefined
  configure({})
  const render = (seconds: number, still: boolean, target: WebGLFramebuffer | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.useProgram(sampling)
    gl.viewport(0, 0, columns, rows)
    gl.clearBufferfv(gl.COLOR, 0, zero)
    gl.clearBufferfv(gl.COLOR, 1, zero)
    gl.clearBufferuiv(gl.COLOR, 2, blank)
    const turns = (seconds * motion.speed) / motion.period
    const phase = turns - Math.floor(turns)
    gl.uniform3f(
      gl.getUniformLocation(sampling, 'flicker'),
      phase * 2 * Math.PI,
      motion.seed,
      !still && motion.effects.includes('flicker') ? 1 : 0,
    )
    gl.uniform1i(
      gl.getUniformLocation(sampling, 'fixedFrame'),
      Number(
        motion.mask === 'media' ||
          (motion.windPeriod !== 4 && motion.effects.includes('wind')) ||
          (materials.grass > 0 &&
            !motion.effects.includes('wind') &&
            !motion.effects.includes('wave')),
      ),
    )
    const wind = motion.effects.includes('wind'),
      wave = motion.effects.includes('wave')
    const selectedWind =
      motion.selectionWind && scope === 'selection' && wind && motion.mask === 'media'
    const local =
      !selectedWind &&
      !still &&
      wind !== wave &&
      (motion.mask === 'media' || (motion.mask === 'pond' && wind))
        ? sheetMesh.layer(wind ? 'wind' : 'wave')
        : undefined
    const direct = !!local
    if (direct) {
      precise ??= localMask(gl, sourceSize[0], sourceSize[1])
      precise.upload(local)
    }
    gl.uniform1i(gl.getUniformLocation(sampling, 'directMask'), direct ? 1 : 0)
    gl.uniform1i(gl.getUniformLocation(sampling, 'windMask'), Number(direct && wind))
    gl.uniform1i(gl.getUniformLocation(sampling, 'localArea'), direct ? 10 : 0)
    const water = still ? 0 : (materials.water ?? 0)
    if (water) {
      waterMask ??= localMask(gl, sourceSize[0], sourceSize[1], 12)
      waterMask.upload(sheetMesh.layer('water'))
    }
    gl.uniform1i(gl.getUniformLocation(sampling, 'waterArea'), water ? 12 : 0)
    gl.uniform2f(gl.getUniformLocation(sampling, 'flow'), water, (motion.direction * Math.PI) / 180)
    gl.uniform1i(
      gl.getUniformLocation(sampling, 'glints'),
      Number(motion.effects.includes('glints')),
    )
    // An explicitly authored short loop retains the previous four-second response.
    const air =
      !still && motion.windPeriod !== 4
        ? breeze(motion.seed, motion.direction, (seconds * motion.speed) / motion.windPeriod)
        : undefined
    flowers?.update(air, motion.direction, motion.strength, wind ? local : undefined)
    sheetMesh.update(seconds, still, direct, air, selectedWind)
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.useProgram(drawing)
    gl.uniform1i(
      gl.getUniformLocation(drawing, 'bloom'),
      Number(water > 0 && motion.effects.includes('bloom')),
    )
    gl.uniform1f(gl.getUniformLocation(drawing, 'glow'), motion.effects.includes('glow') ? 1 : 0)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (still) return
    if (materials.grass || materials.rain || motion.effects.includes('particles')) {
      glyphBank ??= uploadGlyphs(gl, font)
    }
    if (materials.grass || materials.rain) {
      overlays ??= materialPass(gl, compile, sourceSize[0], sourceSize[1], sheetMesh.layer)
      overlays.draw(phase, motion, materials, air)
    }
    if (motion.effects.includes('particles')) {
      gl.useProgram(motes)
      gl.uniform2f(gl.getUniformLocation(motes, 'clockSeed'), phase, motion.seed)
      gl.uniform1f(gl.getUniformLocation(motes, 'angle'), (motion.direction * Math.PI) / 180)
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.drawArrays(gl.POINTS, 0, 180)
      gl.disable(gl.BLEND)
    }
  }
  const draw = (seconds = 0) => {
    // Upload once per draw so both passes see exactly the same video frame.
    if (bitmap instanceof HTMLVideoElement && bitmap.readyState >= 2) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, sourceTexture)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
      gl.generateMipmap(gl.TEXTURE_2D)
    }
    if (scope === 'full' && !sheetMesh.maps.has('full')) return render(seconds, false, null)
    coverage ??= coveragePass(gl, compile(gl, coverageShader), sourceSize[0], sourceSize[1])
    coverage.draw(
      sheetMesh.layer(scope),
      (still, target) => render(seconds, still, target),
      scope === 'selection' ? tracking : undefined,
    )
  }
  const dispose = () => {
    flowers?.dispose()
    regionMap.dispose()
    waterMask?.dispose()
    precise?.dispose()
    coverage?.dispose()
    overlays?.dispose()
    sheetMesh.dispose()
    gl.deleteFramebuffer(fbo)
    for (const tex of textures) gl.deleteTexture(tex)
    gl.deleteProgram(sampling)
    gl.deleteTexture(glyphBank)
    gl.deleteProgram(motes)
    gl.deleteProgram(drawing)
  }
  return {
    materials,
    setRegions: regionMap.setRegions,
    setTracking: (value: Shift) => {
      tracking = value
    },
    masks: sheetMesh.maps,
    brush: sheetMesh.brush,
    layer: sheetMesh.layer,
    sourceTexture,
    draw,
    offset: sheetMesh.offset,
    dispose,
    gl,
    fbo,
    glyphs,
    sourceSize,
    get layout() {
      return { ...layout, materials, scope }
    },
    configure,
    settings,
  }
}

export function resize(
  current: ReturnType<typeof prepare>,
  canvas: HTMLCanvasElement,
  image: Medium,
  next: Layout,
) {
  const scene = prepare(canvas, image, {
    scope: current.layout.scope,
    adaptive: current.settings.adaptive,
    ...next,
    materials: { ...current.materials, ...next.materials },
  })
  for (const [id, layer] of current.masks) scene.layer(id).restore(layer.brush)
  current.dispose()
  return scene
}
