import * as tf from '@tensorflow/tfjs-core'
import { loadGraphModel } from '@tensorflow/tfjs-converter'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import { classMap } from './regions'

type Bundle = {
  graph: { modelTopology: object; weightsManifest: { weights: tf.io.WeightsManifestEntry[] }[] }
  weights: string
}
declare const assets: Bundle & { wasm: Record<string, string>; body: Bundle; pascal: Bundle }

function openGraph({ graph, weights }: Bundle) {
  const weightData = Uint8Array.from(atob(weights), (c) => c.charCodeAt(0)).buffer
  return loadGraphModel(
    tf.io.fromMemory({
      modelTopology: graph.modelTopology,
      weightSpecs: graph.weightsManifest[0].weights,
      weightData,
    }),
  )
}
async function load() {
  setWasmPaths(assets.wasm, true)
  if (!(await tf.setBackend('wasm'))) throw Error('WASM unavailable')
  return Promise.all([openGraph(assets), openGraph(assets.body), openGraph(assets.pascal)])
}
let model: ReturnType<typeof load> | undefined
const strideSize = (n: number) => Math.max(33, Math.round((n - 1) / 16) * 16 + 1)

// A near-binary drawing or a flat palette provides little evidence for natural
// scene categories. Keep its contours, but don't label the paper as sky.
function flatGraphic(rgb: Uint8Array) {
  let binary = 0
  const bins = new Uint32Array(4096)
  for (let i = 0; i < rgb.length; i += 3) {
    const r = rgb[i],
      g = rgb[i + 1],
      b = rgb[i + 2]
    if (Math.min(r, g, b) > 245 || Math.max(r, g, b) < 10) {
      binary++
      continue
    }
    bins[(r >> 4) * 256 + (g >> 4) * 16 + (b >> 4)]++
  }
  const count = rgb.length / 3
  const common =
    bins
      .sort()
      .slice(-8)
      .reduce((a, b) => a + b, 0) / Math.max(1, count - binary)
  return binary > 0.76 * count || common > 0.84
}

function animalScores(
  net: Awaited<ReturnType<typeof openGraph>>,
  input: tf.Tensor4D,
  height: number,
  width: number,
) {
  const scores = net.execute(input, 'logits/semantic/BiasAdd') as tf.Tensor4D
  const [, rows, cols] = scores.shape
  const crop = tf.slice(
    scores,
    [0, 0, 0, 0],
    [1, Math.ceil((input.shape[1] * rows) / 513), Math.ceil((input.shape[2] * cols) / 513), 21],
  )
  const classes = tf.softmax(tf.image.resizeBilinear(crop, [height, width], true))
  // PASCAL VOC bird, cat, cow, dog, horse and sheep.
  return tf.sum(tf.gather(classes, [3, 8, 10, 12, 13, 17], 3), 3).dataSync()
}

// Compression collapses neighbouring shadow tones. Lift only the scene
// classifier's input, keeping the display, tracking and reference colours intact.
function sceneInput(video: boolean, rgb: Uint8Array, input: tf.Tensor4D) {
  if (!video) return input
  let sum = 0
  for (let i = 0; i < rgb.length; i += 3)
    sum += rgb[i] * 0.2126 + rgb[i + 1] * 0.7152 + rgb[i + 2] * 0.0722
  const mean = (sum * 3) / rgb.length
  const boost = Math.min(1, Math.max(0, (75 - mean) / 40))
  if (!boost) return input
  const table = Uint8Array.from({ length: 256 }, (_, i) =>
    Math.round(255 * (i / 255) ** (1 / (1 + 0.65 * boost))),
  )
  return tf.tensor4d(
    rgb.map((v) => table[v]),
    input.shape,
    'int32',
  )
}

self.onmessage = async ({ data: { pixels, width, height, video } }) => {
  try {
    if (flatGraphic(pixels)) {
      const w = Math.ceil(width / 4),
        h = Math.ceil(height / 4)
      self.postMessage({
        width: w,
        height: h,
        labels: new Uint8Array(w * h),
        confidence: new Uint8Array(w * h),
      })
      return
    }
    const [scene, person, animals] = await (model ??= load())
    const map = tf.tidy(() => {
      const input = tf.tensor4d(pixels, [1, height, width, 3], 'int32')
      // Use scores before the final resize and argmax to retain confidence.
      const scores = scene.execute(
        sceneInput(video, pixels, input),
        'logits/semantic/BiasAdd',
      ) as tf.Tensor4D
      const [, rows, cols] = scores.shape
      const result = classMap(
        scores.dataSync() as Float32Array,
        Math.ceil((width * cols) / 513),
        Math.ceil((height * rows) / 513),
        cols,
      )
      const scaled = tf.image.resizeBilinear(input, [strideSize(height), strideSize(width)], true)
      const people = person.execute(
        tf.sub(tf.div(scaled, 127.5), 1),
        'float_segments',
      ) as tf.Tensor4D
      const probability = tf
        .sigmoid(tf.image.resizeBilinear(people, [result.height, result.width], true))
        .dataSync()
      const animal = animalScores(animals, input, result.height, result.width)
      // Suppress guesses on near-black negative space, including isolated illustrations.
      for (let i = 0; i < result.labels.length; i++) {
        const x = Math.floor((((i % result.width) + 0.5) * width) / result.width)
        const y = Math.floor(((Math.floor(i / result.width) + 0.5) * height) / result.height)
        const k = (y * width + x) * 3
        if (animal[i] > 0.57) {
          result.labels[i] = 7
          result.confidence[i] = Math.round(255 * animal[i])
        } else if (probability[i] > 0.75) {
          result.labels[i] = 1
          result.confidence[i] = Math.round(255 * probability[i])
        } else if (
          Math.max(pixels[k], pixels[k + 1], pixels[k + 2]) < 10 ||
          (result.labels[i] === 1 && probability[i] < 0.08)
        ) {
          result.labels[i] = result.confidence[i] = 0
        }
      }
      return result
    })
    self.postMessage(map)
  } catch (e) {
    self.postMessage({ error: String(e).slice(0, 200) })
  }
}
