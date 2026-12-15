export type Medium = ImageBitmap | HTMLVideoElement
export function isMovie(file: File) {
  return file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(file.name)
}
export function release(source?: Medium) {
  if (source instanceof HTMLVideoElement) {
    const url = source.src
    source.pause()
    source.remove()
    source.removeAttribute('src')
    source.load()
    URL.revokeObjectURL(url)
  } else source?.close()
}
export async function decode(file: File, signal: AbortSignal): Promise<Medium> {
  if (!isMovie(file))
    return createImageBitmap(file, { imageOrientation: 'from-image', premultiplyAlpha: 'none' })
  const video = document.createElement('video')
  video.loop = true
  video.muted = true
  video.playsInline = true
  video.hidden = true
  video.preload = 'auto'
  video.src = URL.createObjectURL(file)
  const events = new AbortController()
  let timeout: number | undefined
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(Error('Video could not be decoded'))
      if (signal.aborted) return fail()
      signal.addEventListener('abort', fail, { signal: events.signal })
      video.addEventListener('error', fail, { signal: events.signal })
      video.addEventListener('loadeddata', () => resolve(), { signal: events.signal })
      timeout = window.setTimeout(fail, 20000)
      video.load()
    })
    if (
      !video.videoWidth ||
      !video.videoHeight ||
      !Number.isFinite(video.duration) ||
      video.duration <= 0
    )
      throw Error('Invalid video')
    video.width = video.videoWidth
    video.height = video.videoHeight
    return video
  } catch (error) {
    release(video)
    throw error
  } finally {
    events.abort()
    clearTimeout(timeout)
  }
}
