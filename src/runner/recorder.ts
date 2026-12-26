import type { Frame, ProgramError, RunResult, Step, Value } from './types'

export const MAX_ITEMS = 24
export const MAX_DEPTH = 3
const MAX_TEXT = 80
const MAX_FRAMES = 8
const MAX_OUTPUT = 20_000

export interface Limits {
  steps?: number
  seconds?: number
}

/** Ends the program early: it's taking too long, showing too much, or waiting for an answer. */
export class Stop extends Error {
  readonly reason: 'time' | 'output' | 'input'

  constructor(reason: 'time' | 'output' | 'input') {
    super(reason)
    this.reason = reason
  }
}

export interface Moment {
  event: Step['event'] | 'end'
  line: number
  frame: number
  func: string | null
  frames: Frame[]
  hidden: number
  out: number
  expr: string | null
  filled: string | null
  value: string | null
  /** The variable this line fills. Its value is looked up once the line has finished. */
  stores?: string
  name?: string
  outcome?: boolean | null
  round?: number
  at?: number
}

/** Writes down what a program does, one step at a time, whatever language it's in. */
export class Recorder {
  output = ''
  /** The line running now, for error messages. */
  line = 0
  /** Set by whatever runs the program: every variable it can see right now, outermost first. */
  frames: () => Frame[] = () => []
  private answers: string[]
  private used = 0
  private typed: [number, number][] = []
  private events: Moment[] = []
  private maxSteps: number
  private deadline: number
  private question = ''
  private truncated = false
  private ticks = 0

  constructor(answers: string[], { steps = 1000, seconds = 5 }: Limits = {}) {
    this.answers = answers
    this.maxSteps = steps
    this.deadline = performance.now() + seconds * 1000
  }

  /** Called all the time, so endless loops can be stopped. */
  tick() {
    if (++this.ticks % 512 === 0 && performance.now() > this.deadline) throw new Stop('time')
  }

  write(text: string) {
    this.output += text
    if (this.output.length > MAX_OUTPUT) {
      this.output = this.output.slice(0, MAX_OUTPUT)
      throw new Stop('output')
    }
  }

  /** What the person types next. The program stops here if they haven't typed it yet. */
  answer(): string {
    if (this.used >= this.answers.length) {
      this.question = this.output.slice(this.output.lastIndexOf('\n') + 1)
      throw new Stop('input')
    }
    const answer = this.answers[this.used++]!
    const start = this.output.length
    this.write(`${answer}\n`)
    this.typed.push([start, start + answer.length])
    return answer
  }

  get isFull() {
    return this.events.length > this.maxSteps
  }

  record(event: Moment['event'], line: number, frame: number, func: string | null, extra?: () => Partial<Moment>): Moment | null {
    this.line = line
    this.tick()
    // One extra is kept, because it holds the result of the last step.
    if (this.isFull) {
      this.truncated = true
      return null
    }
    const all = this.frames()
    const hidden = Math.max(0, all.length - MAX_FRAMES)
    const frames = hidden ? [all[0]!, ...all.slice(1 - MAX_FRAMES)] : all
    const moment: Moment = { event, line, frame, func, frames, hidden, out: this.output.length, expr: null, filled: null, value: null, ...extra?.() }
    this.events.push(moment)
    return moment
  }

  finish(error: ProgramError | null, stopped: Stop['reason'] | null = null): RunResult {
    if (!this.isFull) {
      this.deadline = Infinity
      this.record('end', this.line, -1, null)
    }
    return {
      status: stopped === 'input' ? 'input' : stopped ? 'stopped' : error ? 'error' : 'done',
      reason: stopped && stopped !== 'input' ? stopped : null,
      steps: this.steps(),
      output: this.output,
      typed: this.typed,
      question: this.question,
      truncated: this.truncated,
      error,
    }
  }

  /** What happened during each step, seen from the moment after it. */
  private steps(): Step[] {
    const steps: Step[] = []
    this.events.forEach((moment, index) => {
      if (moment.event === 'end' || steps.length === this.maxSteps) return
      const after = this.events[index + 1] ?? moment
      const { event, line, func, expr, filled, stores, name, outcome, round, at } = moment
      let { value } = moment
      if (stores && value === null && after !== moment && (after.frame === moment.frame || after.event === 'end')) {
        const stored = after.frames.at(-1)?.vars.find(([key]) => key === stores)
        if (stored) value = valueText(stored[1])
      }
      const out = after === moment ? this.output.length : after.out
      steps.push({ event, line, func, frames: after.frames, hidden: after.hidden, out, expr, filled, value, name, outcome, round, at })
    })
    return steps
  }
}

export const cut = (text: string) => (text.length <= MAX_TEXT ? text : `${text.slice(0, MAX_TEXT - 1)}…`)

/** An encoded value as one short piece of text. */
export function valueText(value: Value): string {
  if (value.kind === 'atom') return value.text
  if (value.kind === 'list') return cut(`[${value.items.map(valueText).join(', ')}${value.more ? ', …' : ''}]`)
  if (value.kind === 'dict') return cut(`{${value.entries.map(([key, item]) => `${key}: ${valueText(item)}`).join(', ')}}`)
  return value.type
}
