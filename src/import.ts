import { prepare } from './engine'

import { decode, release, type Medium } from './media'
export function importer() {
  let request: AbortController | undefined
  let source: Medium | undefined
  let version = 0
  let active: ReturnType<typeof prepare> | undefined
  return async function load(file: File) {
    const ticket = ++version
    request?.abort()
    request = new AbortController()
    let bitmap: Medium | undefined
    try {
      bitmap = await decode(file, request.signal)
      if (ticket !== version) return
      const canvas = document.createElement('canvas')
      const scale = Math.min(1080 / bitmap.width, 720 / bitmap.height)
      const cols = Math.max(1, Math.round((bitmap.width * scale) / 5))
      const rows = Math.max(1, Math.round((bitmap.height * scale) / 8))
      const next = prepare(canvas, bitmap, {
        columns: cols,
        rows,
        cellWidth: 5,
        cellHeight: 8,
        mask: 'media',
      })
      next.draw()
      if (next.gl.getError() !== next.gl.NO_ERROR) {
        next.dispose()
        throw Error('Unable to paint image')
      }
      active?.dispose()
      active = next
      release(source)
      source = bitmap
      bitmap = undefined
      return { canvas, scene: next, source }
    } catch (error) {
      if (ticket === version) throw error
    } finally {
      release(bitmap)
    }
  }
}
