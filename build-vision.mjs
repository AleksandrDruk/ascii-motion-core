import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { build } from 'vite'

// The download belongs to the build. The viewer itself never fetches weights.
const base = 'https://tfhub.dev/tensorflow/tfjs-model/deeplab/ade20k/1/default/1/'
const hashes = [
  'f8f9925fef9b21f94b5ba8c6c07f01849a13a0fd1fe00467261f3b6605088662',
  '576a952af31a71ae8ca11978dc8b6f9ee1d148676485c43d20512ba89b30630a',
  'fa07a7d2441874eb4d9492ad4275020a5420051a223111ea201da83efec5f300',
  'f241db5fc1d70331c13b9162317f6e522e31e107db5d7452231a58c6d6ea43ab',
]
const bodyHashes = [
  '7c9b3bd68f86004b75e739255b9b823c4d8f409fabe6dd753b76c0fdd90a357e',
  'e215c9546b9db0e1e06c23c759ed48ccaf2aad68c656d0130b5757bc0479ac77',
]
const pascalHashes = [
  '66a2de3503ffd282e42ed21d034a09a94fae4953ac0314e5f99b514fff8f23f6',
  '8ca98457ecf6fbd685f514b1de414eff880aad53337a2acc3c021a6e235ab68c',
]
function asset(folder, name, hash) {
  const dest = '.artifacts/' + folder + '/' + name
  const url =
    folder === 'body'
      ? 'https://storage.googleapis.com/tfjs-models/savedmodel/bodypix/mobilenet/quant2/075/' + name
      : base.replace('ade20k', folder === 'ade' ? 'ade20k' : folder) + name + '?tfjs-format=file'
  const valid = (b) => createHash('sha256').update(b).digest('hex') === hash
  if (fs.existsSync(dest)) {
    const cached = fs.readFileSync(dest)
    if (valid(cached)) return cached
  }
  const bytes = execFileSync(
    'curl',
    [
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '-fsSL',
      '--max-time',
      '90',
      '--retry',
      '2',
      url,
    ],
    { maxBuffer: 6 * 1024 * 1024 },
  )
  if (!valid(bytes)) throw Error('Unexpected DeepLab asset ' + name)
  fs.writeFileSync(dest, bytes)
  return bytes
}

function bundle(folder, hashes, name = 'model.json') {
  fs.mkdirSync('.artifacts/' + folder, { recursive: true })
  const graph = JSON.parse(asset(folder, name, hashes[0]))
  const weights = Buffer.concat(
    graph.weightsManifest[0].paths.map((name, i) => asset(folder, name, hashes[i + 1])),
  ).toString('base64')
  return { graph, weights }
}

export async function buildVision() {
  const body = bundle('body', bodyHashes, 'model-stride16.json')
  const scene = bundle('ade', hashes)
  const pascal = bundle('pascal', pascalHashes)
  const names = [
    'tfjs-backend-wasm.wasm',
    'tfjs-backend-wasm-simd.wasm',
    'tfjs-backend-wasm-threaded-simd.wasm',
  ]
  const wasm = Object.fromEntries(
    names.map((name) => [
      name,
      'data:application/wasm;base64,' +
        fs
          .readFileSync('node_modules/@tensorflow/tfjs-backend-wasm/dist/' + name)
          .toString('base64'),
    ]),
  )
  const result = await build({
    configFile: false,
    build: {
      write: false,
      lib: { entry: 'src/vision-worker.ts', formats: ['iife'], name: 'Vision' },
    },
  })
  const code = result[0].output.find((c) => c.type === 'chunk').code
  return 'const assets=' + JSON.stringify({ ...scene, wasm, body, pascal }) + ';\n' + code
}
