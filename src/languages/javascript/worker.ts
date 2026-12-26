import type { FromWorker, ToWorker } from '../../runner/messages'
import { runProgram } from './run'

const send = (message: FromWorker) => self.postMessage(message)

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  send({ type: 'result', json: JSON.stringify(await runProgram(data.source, data.inputs, data.seed)) })
})

send({ type: 'ready' })
