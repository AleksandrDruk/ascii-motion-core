const TILE = 64
export const alphabet = ' .:,-~+!i;=/|\\l1tfrxnucozYXJUCLQ0OZmwqpdbkhao*#%&8B@$'

export function makeAtlas(chars = alphabet, font = 'Menlo, monospace') {
  const canvas = document.createElement('canvas')
  const glyphs = Array.from(new Set(Array.from(chars)))
  if (!glyphs.some((c) => c.trim()) || glyphs.length > 128) throw Error('Invalid character set')
  canvas.width = TILE * glyphs.length
  canvas.height = TILE
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 54px ' + font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // Unpack a narrow monospace cell into a square tile. The display pass restores its aspect.
  ctx.scale(1.62, 1)
  const entries = glyphs
    .map((glyph, i) => {
      const x = (i + 0.5) * TILE
      ctx.fillText(glyph, x / 1.62, TILE * 0.5)
      const data = ctx.getImageData(i * TILE, 0, TILE, TILE).data
      let ink = 0
      for (let n = 3; n < data.length; n += 4) ink += data[n] / 255
      return { i, ink: ink / (TILE * TILE) }
    })
    .filter((c) => c.ink > 0)
    .sort((a, b) => a.ink - b.ink)
  if (!entries.length) throw Error('Empty glyph atlas')
  const lookup = new Uint8Array(256 * 4)
  const max = entries.at(-1)!.ink
  let j = 0
  for (let n = 0; n < 256; n++) {
    const density = Math.sqrt(n / 255) * max
    while (j + 1 < entries.length && (entries[j + 1].ink + entries[j].ink) / 2 <= density) j++
    lookup.set([entries[j].i, Math.round((255 * entries[j].ink) / max), 0, 255], n * 4)
  }
  return { canvas, glyphs, lookup }
}
