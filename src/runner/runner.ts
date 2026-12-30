import type { RunResult } from './types'
import type { FromWorker, ToWorker } from './messages'

export type RunnerStatus = 'loading' | 'ready' | 'failed'

/** Programs are stopped after 5 seconds. This catches the few things that can't interrupt. */
const GIVE_UP_AFTER = 12_000
/** The same, for a run with less time than that. */
const giveUpAfter = ({ limits }: ToWorker) => (limits?.seconds ? limits.seconds * 1000 + 2000 : GIVE_UP_AFTER)

/** Runs programs in a background worker, so a stuck program can never freeze the page. */
export class Runner {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private last: Promise<unknown> = Promise.resolve()
  private onStatus: (status: RunnerStatus) => void
  private startWorker: () => Worker

  constructor(startWorker: () => Worker, onStatus: (status: RunnerStatus) => void) {
    this.startWorker = startWorker
    this.onStatus = onStatus
  }

  start(): Promise<void> {
    this.ready ??= new Promise((resolve, reject) => {
      this.onStatus('loading')
      const worker = this.startWorker()
      this.worker = worker
      const fail = (message: string) => {
        if (this.worker !== worker) return
        this.onStatus('failed')
        this.stop()
        reject(new Error(message))
      }
      worker.addEventListener('error', (event) => fail(event.message || 'The background worker could not start.'))
      worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'ready') {
          this.onStatus('ready')
          resolve()
        } else if (data.type === 'failed') fail(data.message)
      })
    })
    return this.ready
  }

  /** One program at a time, so each result goes to whoever asked for it. */
  run(job: ToWorker): Promise<RunResult> {
    const turn = this.last.then(() => this.runNow(job))
    this.last = turn.catch(() => {})
    return turn
  }

  private async runNow(job: ToWorker): Promise<RunResult> {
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
        // Get the next one ready in the background.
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
      }, giveUpAfter(job))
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
