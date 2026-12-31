import initSqlJs from 'sql.js'
import address from 'sql.js/dist/sql-wasm-browser.wasm?url'
import type { FromWorker, ToWorker } from '../../runner/messages'
import { runProgram } from './run'

const send = (message: FromWorker) => self.postMessage(message)

const loading = initSqlJs({ locateFile: () => address })

loading.then(
  () => send({ type: 'ready' }),
  (error: unknown) => send({ type: 'failed', message: String(error) }),
)

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  send({ type: 'result', json: JSON.stringify(runProgram(await loading, data.source, data.limits)) })
})
