import { type Limits, Recorder, Stop } from '../../runner/recorder'
import type { ProgramError, RunResult } from '../../runner/types'
import { checkWith } from './checks'
import type { Dialect } from './dialects'
import { Exit, Fault, Machine } from './machine'
import { parse } from './parse'

/** Runs a program and writes down every step. */
export function runProgram(source: string, dialect: Dialect, answers: string[], seed: number, limits?: Limits): RunResult {
  const recorder = new Recorder(answers, limits)
  const { program } = parse(source, dialect)
  // These languages read the whole program before they start, so one mistake stops everything.
  const blocking = checkWith(dialect)(source).find((problem) => problem.severity === 'error')
  if (blocking) return recorder.finish({ type: 'CompileError', message: blocking.title, line: blocking.line, friendly: { title: blocking.title, detail: blocking.detail } })

  const machine = new Machine(source, program, dialect, recorder, seed)
  try {
    machine.run()
    return recorder.finish(null)
  } catch (error) {
    if (error instanceof Exit) return recorder.finish(null)
    if (error instanceof Stop) return recorder.finish(null, error.reason)
    if (error instanceof Fault) return recorder.finish(problemOf(error, dialect, recorder.line))
    if (error instanceof RangeError) {
      return recorder.finish({ type: 'StackOverflow', message: '', line: recorder.line, friendly: { title: 'This command keeps calling itself', detail: 'It needs an if that returns without calling itself again.' } })
    }
    return recorder.finish({ type: 'Internal', message: String(error), line: recorder.line, friendly: { title: 'PrograCode got stuck on this line', detail: 'That’s a gap in PrograCode, not a mistake in your code. Try writing the line another way.' } })
  }
}

function problemOf({ trouble, friendly }: Fault, dialect: Dialect, line: number): ProgramError {
  const { name, message } = trouble
  return {
    type: name,
    message,
    line,
    friendly: friendly ?? {
      title: trouble.value === undefined ? `The program stopped with ${name}` : 'The program threw something and nothing caught it',
      detail: message ? `It says: ${message}${/[.!?]$/.test(message) ? '' : '.'} A try and catch around this line would let the program carry on.` : `Nothing caught it. ${dialect.name} ends the program when that happens.`,
    },
  }
}

