# ASCII Motion Core

**English** · [Русский](README.ru.md)

Turn images and videos into animated ASCII art in the browser. ASCII Motion Core is a WebGL 2 engine you can use with your own UI. Choose a character set, keep the original colors, and paint masks to control where effects appear.

## Build

Run these commands from the project root with Node.js 24+ and npm.

```sh
npm ci
npm run build
```

Copy `dist/ascii-motion.js` next to your app’s JavaScript module.

## Animate an image

The example converts a photo into a grid 100 characters wide and adds a wave. Call `animateImage(canvas, file)` with an unused `canvas` element and an image `File`.

<details>
<summary>Show the JavaScript example</summary>

```js
import { prepare, timeline } from './ascii-motion.js'

export async function animateImage(canvas, file) {
  const image = await createImageBitmap(file)
  const columns = 100
  const rows = Math.max(1, Math.round(columns * 6 * image.height / (10 * image.width)))
  let scene
  try {
    scene = prepare(canvas, image, {
      columns, rows, cellWidth: 6, cellHeight: 10,
      adaptive: true,
      effects: ['wave'],
      strength: 0.6,
    })
    scene.draw(0)
    const clock = timeline(seconds => scene.draw(seconds))
    clock.play()
    return () => {
      clock.dispose()
      scene.dispose()
      image.close()
    }
  } catch (error) {
    scene?.dispose()
    image.close()
    throw error
  }
}
```

</details>

Use `const stop = await animateImage(canvas, file)` to start. Call `stop()` to release resources.

## Controls

| Task | API |
| --- | --- |
| Render a frame at 2 seconds | `scene.draw(2)` |
| Switch to monochrome | `scene.configure({ palette: 'mono' })` |
| Paint an effect mask | `scene.brush(stroke)` |
| Control playback | `clock.pause()`, `clock.seek(2)`, `clock.play()` |
| Load and release media | `decode(file, signal)`, `release(source)` |

For video, call `source.play()` after decoding. See [scene settings](src/engine.ts) and [brush parameters](src/mask.ts).

**Optional image analysis.** Run [buildVision()](build-vision.mjs) in Node.js to download and verify the models using `curl`. Pass the returned worker code to `analyzer(code)` in the browser. Only use trusted worker code. Basic rendering needs no models.
