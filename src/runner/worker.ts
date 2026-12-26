import { loadPyodide } from 'pyodide'
import tracerSource from './tracer.py?raw'

export type ToWorker = { source: string; inputs: string[]; seed: number }
export type FromWorker = { type: 'ready' } | { type: 'failed'; message: string } | { type: 'result'; json: string }

type Run = (source: string, inputs: string, seed: number) => string

const send = (message: FromWorker) => self.postMessage(message)

const loading = loadPyodide({ indexURL: new URL(/* @vite-ignore */ self.name).href }).then((python) => {
  // Kept in its own namespace, so a learner's names can't collide with the tracer's.
  const space = python.globals.get('dict')()
  python.runPython(tracerSource, { globals: space })
  return space.get('run') as Run
})

loading.then(
  () => send({ type: 'ready' }),
  (error: unknown) => send({ type: 'failed', message: String(error) }),
)

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  const run = await loading
  send({ type: 'result', json: run(data.source, JSON.stringify(data.inputs), data.seed) })
})
