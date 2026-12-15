import { makeAtlas } from '../atlas'
import inkShader from './ink.glsl?raw'

// This bank is independent from user-defined luminance ramps, even for "01".
const marks = {
  BAR: '|',
  SLASH: '/',
  BACK: '\\',
  BANG: '!',
  ELL: 'l',
  LEFT: '(',
  RIGHT: ')',
  OPEN: '{',
  CLOSE: '}',
  TICK: '`',
  QUOTE: "'",
  COMMA: ',',
  DOT: '.',
  SMALL_V: 'v',
  SMALL_W: 'w',
  FORK: 'Y',
  VEE: 'V',
  DASH: '-',
  WAVE: '~',
  STAR: '*',
  PLUS: '+',
  COLON: ':',
}
const GLYPH_UNIT = 11
const declarations = Object.keys(marks)
  .map((name, i) => 'const float CH_' + name + '=' + i + '.0;')
  .join('\n')

export function makeEffectAtlas(font?: string) {
  const { canvas, glyphs } = makeAtlas(Object.values(marks).join(''), font)
  const tile = canvas.height
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, tile).data
  // Each texture-array slice contains just the ink of one character.
  // Its mipmaps cannot sample a neighbouring character.
  const alpha = new Uint8Array(tile * tile * glyphs.length)
  for (let i = 0; i < glyphs.length; i++)
    for (let y = 0; y < tile; y++)
      for (let x = 0; x < tile; x++) {
        alpha[(i * tile + y) * tile + x] = pixels[4 * (y * canvas.width + i * tile + x) + 3]
      }
  return { alpha, tile, glyphs }
}

export function glyphShader(fragment: string) {
  return fragment.replace('// @glyphs', declarations + '\n' + inkShader)
}
export function attachGlyphs(gl: WebGL2RenderingContext, program: WebGLProgram) {
  gl.uniform1i(gl.getUniformLocation(program, 'glyphBank'), GLYPH_UNIT)
}
export function uploadGlyphs(gl: WebGL2RenderingContext, font?: string) {
  const { alpha, tile, glyphs } = makeEffectAtlas(font)
  const texture = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0 + GLYPH_UNIT)
  const target = gl.TEXTURE_2D_ARRAY
  gl.bindTexture(target, texture)
  gl.texImage3D(target, 0, gl.R8, tile, tile, glyphs.length, 0, gl.RED, gl.UNSIGNED_BYTE, alpha)
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.generateMipmap(target)
  gl.activeTexture(gl.TEXTURE0)
  return texture
}
