import type { FromWorker, ToWorker } from '../../runner/messages'
import { runProgram } from './run'

const send = (message: FromWorker) => self.postMessage(message)

// Programs are also tried out while they're being typed, so they can't reach anything outside.
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'indexedDB', 'caches']) Reflect.deleteProperty(globalThis, name)

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  send({ type: 'result', json: JSON.stringify(await runProgram(data.source, data.inputs, data.seed, data.limits)) })
})

send({ type: 'ready' })
