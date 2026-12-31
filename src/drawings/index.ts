import { input, inputNumber, readLine as readWholeLine, readNumber, readText, scan, scanner } from './ask'
import { call, giveBack, kindOfThing, makeCommand, makeOne, shortNames, start, toolkit, wrapProgram } from './build'
import { elseIf, lastCase, onlyIf, oneCase, otherwise, switchOn } from './decide'
import { aLine, askAgain, breakOut, catchIt, doFirst, lastly, leaveSwitch, nextRound, noted, openThen, several, stopWith, takeAway, tryIt } from './flow'
import type { Line } from './line'
import { counting, during, each, range } from './repeat'
import type { Scene, Sketch } from './scene'
import { blank, show, showValue } from './show'
import { sqlSketch } from './sql'
import { append, change, empty, growing, increment, item, list, lookup, object, pointer, put, set, space, store, text } from './store'

/** One drawing for each syntax. The same idea gets the same drawing in every language. */
const sketches: Record<string, Sketch> = {
  store, constant: store, text, empty, set, change, increment,
  list, growing, space, append, push: append, item, lookup, put, object, pointer,
  print: show, show, 'show-value': showValue,
  input, scanner, 'ask-text': readText, 'ask-line': readWholeLine,
  if: onlyIf, elif: elseIf, 'else-if': elseIf, else: otherwise, switch: switchOn, case: oneCase,
  'for-range': range, each, while: during,
  def: makeCommand, function: makeCommand, return: giveBack, main: start, import: toolkit, using: shortNames, class: kindOfThing, wrap: wrapProgram, new: makeOne,
  // The guide doesn’t teach these, but programs have them.
  call, blank, several, delete: takeAway, 'each-name': each, do: doFirst, 'do-while': askAgain, break: breakOut, continue: nextRound,
  default: lastCase, 'leave-switch': leaveSwitch, try: tryIt, catch: catchIt, finally: lastly, throw: stopWith, with: openThen,
  note: noted, line: aLine, pass: aLine, 'else-loop': aLine, global: aLine, assert: aLine, yield: aLine, await: aLine, decorator: aLine, override: aLine, define: aLine, export: aLine,
  super: aLine, reference: aLine, enum: aLine, promise: aLine, plan: aLine, 'plan-name': aLine, goto: aLine, group: aLine,
}

/** These words mean something else in another language. */
function sketchFor({ language, kind }: Line): Sketch | undefined {
  if (language === 'sql') return sqlSketch
  if (kind === 'for') return language === 'python' ? each : counting
  if (kind === 'ask') return language === 'javascript' ? input : scan
  if (kind === 'ask-number') return language === 'javascript' || language === 'python' ? inputNumber : readNumber
  return sketches[kind]
}

export const sceneFor = (line: Line): Scene | null => sketchFor(line)?.(line) ?? null
