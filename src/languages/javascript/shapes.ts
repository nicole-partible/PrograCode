import type { Concept } from '../../lib/concepts'
import { fixed, optional, type Part, type Shape, slot } from '../../lib/shapes'
import { afterBrackets } from '../clike/shapes'

const end = optional(';')
const brace = fixed(' {')
const name = slot('name', 'a name you choose')

const shape = (key: string, concept: Concept, title: string, parts: Part[], example: string): Shape => ({
  id: `javascript:${key}`,
  concept,
  title,
  parts,
  example,
  ...(example.endsWith('{') || example.endsWith(':') ? { opensBlock: true } : {}),
})

// Each of these can be built around what the learner has typed, such as `const` in place of `let`.
const make = {
  store: (word = 'let') => shape('store', 'store', 'Make a box for a value', [fixed(`${word} `), name, fixed(' = '), slot('value', 'what goes in the box'), end], 'let score = 10;'),
  constant: () => shape('constant', 'store', 'Make a box that never changes', [fixed('const '), name, fixed(' = '), slot('value', 'what it always holds'), end], 'const name = "Ana";'),
  set: () => shape('set', 'store', 'Put a new value in', [slot('name', 'a box you already made'), fixed(' = '), slot('value', 'what goes in it now'), end], 'score = 20;'),
  change: (sign = '+') => shape('change', 'store', sign === '+' ? 'Add to a value' : 'Change a value', [slot('name', 'a box you already made'), fixed(` ${sign}= `), slot('amount', 'how much'), end], 'score += 5;'),
  increment: (sign = '++') => shape('increment', 'store', sign === '++' ? 'Add 1' : 'Take 1 away', [slot('name', 'a number box you already made'), fixed(sign), end], 'score++;'),
  list: (word = 'let') => shape('list', 'store', 'Make a list', [fixed(`${word} `), name, fixed(' = '), fixed('['), slot('items', 'things, with commas between'), fixed(']'), end], 'let fruits = ["apple", "mango"];'),
  item: () => shape('item', 'store', 'Change one thing in a list', [slot('list', 'a list you already made'), fixed('['), slot('position', 'which one, counting from 0'), fixed(']'), fixed(' = '), slot('value', 'what goes there'), end], 'fruits[0] = "kiwi";'),
  object: (word = 'let') => shape('object', 'store', 'Keep related values together', [fixed(`${word} `), name, fixed(' = '), fixed('{'), slot('items', 'name: value, with commas between'), fixed('}'), end], 'let cat = { name: "Tom", age: 3 };'),
  push: () => shape('push', 'store', 'Add to a list', [slot('list', 'a list you already made'), fixed('.push('), slot('item', 'the thing to add'), fixed(')'), end], 'fruits.push("kiwi");'),
  show: () => shape('show', 'show', 'Show something', [fixed('console.log('), slot('value', 'what to show'), fixed(')'), end], 'console.log("Hello");'),
  ask: (word = 'let') => shape('ask', 'ask', 'Ask a question', [fixed(`${word} `), slot('name', 'where the answer goes'), fixed(' = '), fixed('prompt('), slot('question', 'what to ask, in quotes'), fixed(')'), end], 'let name = prompt("Your name?");'),
  askNumber: (word = 'let') => shape('ask-number', 'ask', 'Ask for a number', [fixed(`${word} `), slot('name', 'where the answer goes'), fixed(' = '), fixed('Number('), fixed('prompt('), slot('question', 'what to ask, in quotes'), fixed(')'), fixed(')'), end], 'let age = Number(prompt("Your age?"));'),
  if: () => shape('if', 'decide', 'Do it only if', [fixed('if ('), slot('condition', 'something true or false'), fixed(')'), brace], 'if (score > 5) {'),
  elseIf: (lead = '} ') => shape('else-if', 'decide', 'Otherwise, if', [...(lead ? [fixed(lead)] : []), fixed('else if ('), slot('condition', 'another thing to test'), fixed(')'), brace], '} else if (score > 2) {'),
  else: (lead = '} ') => shape('else', 'decide', 'Otherwise', [...(lead ? [fixed(lead)] : []), fixed('else'), brace], '} else {'),
  switch: () => shape('switch', 'decide', 'Pick by value', [fixed('switch ('), slot('value', 'what to look at'), fixed(')'), brace], 'switch (day) {'),
  case: () => shape('case', 'decide', 'One of the choices', [fixed('case '), slot('value', 'do this when it matches'), fixed(':')], 'case 1:'),
  for: (counter = 'i') =>
    shape('for', 'repeat', 'Repeat a number of times', [fixed('for ('), fixed('let '), slot(counter, 'a name for the counter'), fixed(' = '), slot('0', 'where to start'), fixed('; '), slot(`${counter} < times`, 'keep going while this is true'), fixed('; '), slot(`${counter}++`, 'what changes after each round'), fixed(')'), brace], 'for (let i = 0; i < 3; i++) {'),
  each: (word = 'const') => shape('each', 'repeat', 'Repeat for each thing', [fixed('for ('), fixed(`${word} `), slot('item', 'a name for the current one'), fixed(' of '), slot('list', 'what to go through'), fixed(')'), brace], 'for (const fruit of fruits) {'),
  while: () => shape('while', 'repeat', 'Repeat while true', [fixed('while ('), slot('condition', 'keep going while this is true'), fixed(')'), brace], 'while (lives > 0) {'),
  function: () => shape('function', 'function', 'Make your own command', [fixed('function '), slot('name', 'what to call it'), fixed('('), slot('inputs', 'what it’s given, or nothing'), fixed(')'), brace], 'function area(width, height) {'),
  return: () => shape('return', 'function', 'Hand back an answer', [fixed('return '), slot('value', 'the answer'), end], 'return width * height;'),
  leave: () => shape('return', 'function', 'Leave the function', [fixed('return'), end], 'return;'),
  class: () => shape('class', 'function', 'Make your own kind of thing', [fixed('class '), slot('Name', 'starts with a capital letter'), brace], 'class Dog {'),
}

export const shapes: Shape[] = [
  make.store, make.constant, make.set, make.change, make.increment, make.list, make.item, make.object, make.push,
  make.show, make.ask, make.askNumber,
  make.if, make.elseIf, make.else, make.switch, make.case,
  make.each, make.for, make.while,
  make.function, make.return, make.class,
].map((build) => build())

/** Words that begin a line, in the order they’re guessed while still being typed. */
const starts: [string, () => Shape][] = [
  ['if', make.if],
  ['for', make.for],
  ['while', make.while],
  ['switch', make.switch],
  ['return', make.return],
  ['let', make.store],
  ['const', make.constant],
  ['console', make.show],
  ['function', make.function],
  ['class', make.class],
  ['case', make.case],
]

const QUIET = new Set(['do', 'try', 'throw', 'break', 'continue', 'default', 'new', 'await', 'async', 'import', 'export', 'delete', 'typeof'])
const isStartOf = (typed: string, whole: string, least = 1) => typed.length >= least && (whole.startsWith(typed) || typed.startsWith(whole))

/** Works out which shape a line is heading towards. `null` means there is nothing useful to say. */
export function detectShape(lines: string[], index: number): Shape | null {
  const line = (lines[index] ?? '').trimStart()
  if (!line || /^[/*]/.test(line)) return null

  // `} else {` carries on from the block above.
  const closed = /^\}\s*(?=[a-z])/.exec(line)
  const rest = closed ? line.slice(closed[0].length) : line
  if (/^(el|els|else)$/.test(rest) || /^else\b/.test(rest)) {
    const lead = closed ? '} ' : ''
    const after = rest.slice(4).trim()
    if (after === 'i' || /^if\b/.test(after)) return blockOnly(rest, make.elseIf(lead))
    return after === '' || after.startsWith('{') ? make.else(lead) : null
  }
  if (line.startsWith('}')) return null

  const word = /^[A-Za-z_$][\w$]*/.exec(line)?.[0]
  if (!word || QUIET.has(word)) return null
  const tail = line.slice(word.length)
  const isMine = lines.some((other, position) => position !== index && new RegExp(`(^|[^\\w$])${word.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(other)) && !starts.some(([start]) => start === word)
  if (tail === '' && !isMine) {
    if (word.length < 2) return null
    // `con` could be const or console, and most lines that far along are boxes.
    return starts.find(([start]) => start.startsWith(word))?.[1]() ?? null
  }

  switch (word) {
    case 'if':
      return blockOnly(line, make.if())
    case 'while':
      return blockOnly(line, make.while())
    case 'switch':
      return blockOnly(line, make.switch())
    case 'for':
      return blockOnly(line, loop(line))
    case 'case':
      return make.case()
    case 'return':
      return /^\s*;/.test(tail) ? make.leave() : make.return()
    case 'function':
      return blockOnly(line, make.function())
    case 'class':
      return /\bextends\b/.test(tail) ? null : make.class()
    case 'console':
      return isStartOf(line.replace(/\s*\(.*$/, ''), 'console.log') ? make.show() : null
    case 'let':
    case 'const':
    case 'var':
      return box(word, tail)
  }
  return changes(line, word, tail, isMine)
}

/** A one-line `if (x) return;` is fine, but isn’t the shape the guide teaches. */
function blockOnly(line: string, found: Shape | null): Shape | null {
  const after = afterBrackets(line)
  return after && !after.startsWith('{') ? null : found
}

function loop(line: string): Shape | null {
  const inside = /^for\s*\(\s*(let|const|var)\s+([\w$]*)\s*(.*)$/.exec(line)
  // `for (con` is on its way to a list, and `for (l` to a counter.
  if (!inside) return /^for\s*\(\s*(c\w*)$/.test(line) ? make.each() : /^for\s*(\(\s*(l|le|let)?)?$/.test(line) ? make.for() : null
  const [, word, counter, after] = inside as unknown as [string, string, string, string]
  if (/^o(f(\s|$)|$)/.test(after) || (word === 'const' && !after)) return make.each(word)
  return word === 'let' && !/^[^=]/.test(after) ? make.for(counter || 'i') : null
}

function box(word: string, tail: string): Shape | null {
  const plain = () => (word === 'const' ? make.constant() : make.store(word))
  if (/^\s*$/.test(tail) || /^\s+[\w$]+\s*$/.test(tail)) return plain()
  const value = /^\s+[\w$]+\s*=(?!=)\s*(.*)$/.exec(tail)?.[1]
  if (value === undefined) return null
  if (isStartOf(value, 'prompt(', 3)) return make.ask(word)
  if (isStartOf(value.replace(/\s/g, ''), 'Number(prompt(', 3)) return make.askNumber(word)
  if (value.startsWith('[')) return make.list(word)
  if (value.startsWith('{')) return make.object(word)
  return /=>|^(async\s+)?function\b/.test(value) ? null : plain()
}

function changes(line: string, word: string, tail: string, isMine: boolean): Shape | null {
  if (/^\.(p|pu|pus)?$/.test(tail) || /^\.push\s*(\(|$)/.test(tail)) return make.push()
  const target = /^[\w$][\w.$]*(\[[^\]]*\](?=\s*[-+*/%]))?/.exec(line)![0]
  const rest = line.slice(target.length)
  if (/^\s*\[/.test(rest)) return /^\s*\[[^\]]*\]\s*(\[|\.|=[^\s]*=)/.test(rest) ? null : make.item()
  const sign = /^\s*(\+\+|--)/.exec(rest)?.[1]
  if (sign) return make.increment(sign)
  const change = /^\s*([-+*/%])(=|\s*$)/.exec(rest)?.[1]
  if (change) return make.change(change)
  if (/^\s*=(?!=)/.test(rest)) return make.set()
  return isMine && target === word && /^\s*$/.test(rest) ? make.set() : null
}
