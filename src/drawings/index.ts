import { input, inputNumber, readLine as readWholeLine, readNumber, readText, scan, scanner } from './ask'
import { giveBack, kindOfThing, makeCommand, makeOne, shortNames, start, toolkit } from './build'
import { elseIf, onlyIf, oneCase, otherwise, switchOn } from './decide'
import type { Line } from './line'
import { counting, during, each, range } from './repeat'
import type { Scene, Sketch } from './scene'
import { show, showValue } from './show'
import { append, change, empty, growing, increment, item, list, lookup, object, pointer, put, set, space, store, text } from './store'

/** One drawing for each syntax. The same idea gets the same drawing in every language. */
const sketches: Record<string, Sketch> = {
  store, constant: store, text, empty, set, change, increment,
  list, growing, space, append, push: append, item, lookup, put, object, pointer,
  print: show, show, 'show-value': showValue,
  input, scanner, 'ask-text': readText, 'ask-line': readWholeLine,
  if: onlyIf, elif: elseIf, 'else-if': elseIf, else: otherwise, switch: switchOn, case: oneCase,
  'for-range': range, each, while: during,
  def: makeCommand, function: makeCommand, return: giveBack, main: start, import: toolkit, using: shortNames, class: kindOfThing, new: makeOne,
}

/** These words mean something else in another language. */
function sketchFor({ language, kind }: Line): Sketch | undefined {
  if (kind === 'for') return language === 'python' ? each : counting
  if (kind === 'ask') return language === 'javascript' ? input : scan
  if (kind === 'ask-number') return language === 'javascript' ? inputNumber : readNumber
  return sketches[kind]
}

export const sceneFor = (line: Line): Scene | null => sketchFor(line)?.(line) ?? null
