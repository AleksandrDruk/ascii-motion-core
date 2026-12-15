import type { Medium } from './media'
import type { Regions } from './regions'

export function analyzer(code: string) {
  let worker: Worker | undefined
  let pending: ((e: Error) => void) | undefined
  function dispose() {
    worker?.terminate()
    worker = undefined
    pending?.(Error('Analysis stopped'))
  }
  function run(source: Medium): Promise<Regions> {
    if (pending) return Promise.reject(Error('Analysis busy'))
    const scale = 513 / Math.max(source.width, source.height)
    const canvas = document.createElement('canvas')
    const width = (canvas.width = Math.max(1, Math.round(source.width * scale)))
    const height = (canvas.height = Math.max(1, Math.round(source.height * scale)))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(source, 0, 0, width, height)
    const rgba = ctx.getImageData(0, 0, width, height).data
    const pixels = new Uint8Array(width * height * 3)
    for (let i = 0; i < width * height; i++)
      for (let c = 0; c < 3; c++) pixels[i * 3 + c] = rgba[i * 4 + c]
    return new Promise((resolve, reject) => {
      if (!worker) {
        const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
        try {
          worker = new Worker(url)
        } finally {
          URL.revokeObjectURL(url)
        }
      }
      const timer = setTimeout(() => fail(Error('Analysis timeout')), 30000)
      function finish() {
        clearTimeout(timer)
        pending = undefined
      }
      function fail(e: Error) {
        finish()
        worker?.terminate()
        worker = undefined
        reject(e)
      }
      pending = fail
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(Error(data.error))
        finish()
        if (source instanceof HTMLVideoElement) {
          const { width: w, height: h } = data
          const thumb = document.createElement('canvas')
          thumb.width = w
          thumb.height = h
          const snapshot = thumb.getContext('2d')!
          snapshot.drawImage(canvas, 0, 0, w, h)
          data.reference = new Uint8Array(snapshot.getImageData(0, 0, w, h).data.buffer)
        }
        resolve(data)
      }
      worker.onerror = (e) => {
        e.preventDefault()
        fail(Error(e.message || 'Analysis unavailable'))
      }
      worker.postMessage({ pixels, width, height, video: source instanceof HTMLVideoElement }, [
        pixels.buffer,
      ])
    })
  }
  return { run, dispose }
}
