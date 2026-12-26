import type { RunResult } from './types'
import type { FromWorker, ToWorker } from './worker'

export type RunnerStatus = 'loading' | 'ready' | 'failed'

/** The tracer stops slow programs after 5 seconds. This catches the few things it can't interrupt. */
const GIVE_UP_AFTER = 12_000

/** Runs Python in a background worker, so a stuck program can never freeze the page. */
export class Runner {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private onStatus: (status: RunnerStatus) => void

  constructor(onStatus: (status: RunnerStatus) => void) {
    this.onStatus = onStatus
  }

  start(): Promise<void> {
    this.ready ??= new Promise((resolve, reject) => {
      this.onStatus('loading')
      const worker = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
        // The worker reads this to find the Python files, wherever the app is hosted.
        name: new URL('pyodide/', document.baseURI).href,
      })
      this.worker = worker
      const fail = (message: string) => {
        if (this.worker !== worker) return
        this.onStatus('failed')
        this.stop()
        reject(new Error(message))
      }
      worker.addEventListener('error', (event) => fail(event.message || 'The Python worker could not start.'))
      worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'ready') {
          this.onStatus('ready')
          resolve()
        } else if (data.type === 'failed') fail(data.message)
      })
    })
    return this.ready
  }

  async run(job: ToWorker): Promise<RunResult> {
    await this.start()
    const worker = this.worker!
    return new Promise((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer)
        worker.removeEventListener('message', onMessage)
        worker.removeEventListener('error', onError)
      }
      const restart = () => {
        finish()
        this.stop()
        // Get the next Python ready in the background.
        this.start().catch(() => {})
      }
      const onMessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type !== 'result') return
        finish()
        resolve(JSON.parse(data.json) as RunResult)
      }
      const onError = (event: ErrorEvent) => {
        restart()
        reject(new Error(event.message))
      }
      const timer = setTimeout(() => {
        restart()
        resolve({ status: 'stopped', reason: 'time', steps: [], output: '', typed: [], question: '', truncated: false, error: null })
      }, GIVE_UP_AFTER)
      worker.addEventListener('message', onMessage)
      worker.addEventListener('error', onError)
      worker.postMessage(job)
    })
  }

  stop() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
  }
}
