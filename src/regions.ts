// ADE20K labels (background is zero). Only group classes with a defined policy.
export const regionNames = [
  'Не определено',
  'Человек',
  'Растительность',
  'Вода',
  'Небо',
  'Камень и постройки',
  'Ткань',
  'Животные',
]
const groups = [
  [13],
  [5, 10, 18, 30, 67, 73],
  [22, 27, 61, 110, 114, 129],
  [3],
  [1, 2, 26, 35, 43, 49, 62, 85],
  [19, 82, 93, 132, 150],
  [127],
]
const codes = new Uint8Array(151)
groups.forEach((list, index) => list.forEach((id) => (codes[id] = index + 1)))
export type Regions = {
  width: number
  height: number
  labels: Uint8Array
  confidence: Uint8Array
  reference?: Uint8Array
}

export function classMap(
  logits: Float32Array,
  width: number,
  height: number,
  stride = width,
): Regions {
  const labels = new Uint8Array(width * height),
    confidence = new Uint8Array(labels.length)
  for (let i = 0; i < labels.length; i++) {
    const k = ((i % width) + Math.floor(i / width) * stride) * codes.length
    let top = 0
    for (let j = 1; j < codes.length; j++) if (logits[k + j] > logits[k + top]) top = j
    if (!codes[top]) continue
    let sum = 0
    for (let j = 0; j < codes.length; j++) sum += Math.exp(logits[k + j] - logits[k + top])
    if (1 / sum >= 0.42) {
      confidence[i] = Math.round(255 / sum)
      labels[i] = codes[top]
    }
  }
  return { width, height, labels, confidence }
}

export function regionTexture(gl: WebGL2RenderingContext, sampling: WebGLProgram) {
  let regions: WebGLTexture | null = null
  function setRegions(map: Regions | null) {
    gl.useProgram(sampling)
    gl.uniform1i(gl.getUniformLocation(sampling, 'hasRegions'), Number(!!map))
    gl.uniform1i(gl.getUniformLocation(sampling, 'regions'), map ? 14 : 0)
    if (!map) return
    gl.uniform1i(gl.getUniformLocation(sampling, 'checkReference'), Number(!!map.reference))
    regions ??= gl.createTexture()
    gl.activeTexture(gl.TEXTURE14)
    gl.bindTexture(gl.TEXTURE_2D, regions)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    // RGB holds the reference frame. Alpha packs a 3-bit group and 5-bit confidence.
    const data = map.reference?.slice() ?? new Uint8Array(map.width * map.height * 4)
    for (let i = 0; i < map.labels.length; i++) {
      data[4 * i + 3] = map.labels[i] * 32 + Math.round((map.confidence[i] * 31) / 255)
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      map.width,
      map.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    )
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.activeTexture(gl.TEXTURE0)
  }
  return { setRegions, dispose: () => gl.deleteTexture(regions) }
}
