export function timeline(render: (t: number) => void | boolean) {
  let elapsed = 0,
    displayed = 0,
    rate = 1,
    previous: number | undefined,
    id = 0,
    running = false
  function tick(now: number) {
    if (!running || document.hidden) return
    if (previous !== undefined) elapsed += (Math.max(0, now - previous) * rate) / 1000
    previous = now
    if (render(elapsed) !== false) displayed = elapsed
    id = requestAnimationFrame(tick)
  }
  function schedule() {
    previous = undefined
    cancelAnimationFrame(id)
    if (running && !document.hidden) id = requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', schedule)
  return {
    get playing() {
      return running
    },
    get time() {
      return displayed
    },
    setRate(value: number) {
      if (!Number.isFinite(value) || value <= 0) throw RangeError('Invalid playback rate')
      rate = value
    },
    play() {
      running = true
      schedule()
    },
    pause() {
      elapsed = displayed
      running = false
      schedule()
    },
    seek(time: number) {
      elapsed = time
      schedule()
      if (render(time) !== false) displayed = time
    },
    dispose() {
      running = false
      schedule()
      document.removeEventListener('visibilitychange', schedule)
    },
  }
}
