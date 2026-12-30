import type { Limits } from './recorder'

/** What the page and the background workers say to each other. */
export interface ToWorker {
  /** Which language, for a worker that runs more than one. */
  language: string
  source: string
  inputs: string[]
  seed: number
  limits?: Limits
}

export type FromWorker = { type: 'ready' } | { type: 'failed'; message: string } | { type: 'result'; json: string }
