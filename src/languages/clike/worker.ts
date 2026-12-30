import type { FromWorker, ToWorker } from '../../runner/messages'
import { type Dialect, dialects } from './dialects'
import { runProgram } from './run'

const send = (message: FromWorker) => self.postMessage(message)

self.addEventListener('message', ({ data }: MessageEvent<ToWorker>) => {
  send({ type: 'result', json: JSON.stringify(runProgram(data.source, dialects[data.language as Dialect['id']], data.inputs, data.seed, data.limits)) })
})

send({ type: 'ready' })
