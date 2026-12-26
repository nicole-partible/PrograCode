import { fixed, type Shape, slot } from '../../lib/shapes'
import { contextAt } from './context'

// Fixed text carries its own spaces, so joining every part gives a well-spaced line.
export const shapes: Shape[] = [
  {
    id: 'store',
    concept: 'store',
    title: 'Store a value',
    parts: [slot('name', 'a name you choose'), fixed(' = '), slot('value', 'what goes in the box')],
    example: 'score = 10',
  },
  {
    id: 'change',
    concept: 'store',
    title: 'Add to a value',
    parts: [slot('name', 'a box you already made'), fixed(' += '), slot('amount', 'how much to add')],
    example: 'score += 1',
  },
  {
    id: 'list',
    concept: 'store',
    title: 'Make a list',
    parts: [slot('name', 'a name you choose'), fixed(' = '), fixed('['), slot('items', 'things, with commas between'), fixed(']')],
    example: 'fruits = ["apple", "mango"]',
  },
  {
    id: 'lookup',
    concept: 'store',
    title: 'Make a lookup table',
    parts: [
      slot('name', 'a name you choose'),
      fixed(' = '),
      fixed('{'),
      slot('key', 'what you look up'),
      fixed(': '),
      slot('value', 'what you find'),
      fixed('}'),
    ],
    example: 'ages = {"Ana": 9}',
  },
  {
    id: 'append',
    concept: 'store',
    title: 'Add to a list',
    parts: [slot('list', 'a list you already made'), fixed('.append('), slot('item', 'the thing to add'), fixed(')')],
    example: 'fruits.append("kiwi")',
  },
  {
    id: 'print',
    concept: 'show',
    title: 'Show something',
    parts: [fixed('print('), slot('value', 'what to show'), fixed(')')],
    example: 'print("Hello")',
  },
  {
    id: 'input',
    concept: 'ask',
    title: 'Ask a question',
    parts: [slot('name', 'where the answer goes'), fixed(' = '), fixed('input('), slot('question', 'what to ask, in quotes'), fixed(')')],
    example: 'name = input("Your name? ")',
  },
  {
    id: 'if',
    concept: 'decide',
    title: 'Do it only if',
    parts: [fixed('if '), slot('condition', 'something true or false'), fixed(':')],
    example: 'if score > 5:',
    opensBlock: true,
  },
  {
    id: 'elif',
    concept: 'decide',
    title: 'Otherwise, if',
    parts: [fixed('elif '), slot('condition', 'another thing to test'), fixed(':')],
    example: 'elif score > 2:',
    opensBlock: true,
  },
  {
    id: 'else',
    concept: 'decide',
    title: 'Otherwise',
    parts: [fixed('else'), fixed(':')],
    example: 'else:',
    opensBlock: true,
  },
  {
    id: 'for',
    concept: 'repeat',
    title: 'Repeat for each thing',
    parts: [fixed('for '), slot('item', 'a name for the current one'), fixed(' in '), slot('list', 'what to go through'), fixed(':')],
    example: 'for fruit in fruits:',
    opensBlock: true,
  },
  {
    id: 'for-range',
    concept: 'repeat',
    title: 'Repeat a number of times',
    parts: [
      fixed('for '),
      slot('i', 'a name for the counter'),
      fixed(' in '),
      fixed('range('),
      slot('times', 'how many rounds'),
      fixed(')'),
      fixed(':'),
    ],
    example: 'for i in range(3):',
    opensBlock: true,
  },
  {
    id: 'while',
    concept: 'repeat',
    title: 'Repeat while true',
    parts: [fixed('while '), slot('condition', 'keep going while this is true'), fixed(':')],
    example: 'while lives > 0:',
    opensBlock: true,
  },
  {
    id: 'def',
    concept: 'function',
    title: 'Teach a new command',
    parts: [fixed('def '), slot('name', 'what to call it'), fixed('('), slot('inputs', 'what it’s given, or nothing'), fixed(')'), fixed(':')],
    example: 'def double(number):',
    opensBlock: true,
  },
  {
    id: 'return',
    concept: 'function',
    title: 'Hand back an answer',
    parts: [fixed('return '), slot('value', 'the answer')],
    example: 'return number * 2',
  },
  {
    id: 'import',
    concept: 'function',
    title: 'Bring in a toolkit',
    parts: [fixed('import '), slot('toolkit', 'its name, like random')],
    example: 'import random',
  },
]

const byId = new Map(shapes.map((shape) => [shape.id, shape]))
export const shapeById = (id: string) => byId.get(id)!

export const detectAt = (lines: string[], index: number) => detectShape(lines[index] ?? '', contextAt(lines, index))

/** Works out which shape a line is heading towards. `null` means there is nothing useful to say. */
export function detectShape(line: string, context: { inFunction?: boolean; afterIf?: boolean } = {}): Shape | null {
  const text = line.trimStart()
  if (!text || text.startsWith('#')) return null
  const word = /^[A-Za-z_]\w*/.exec(text)?.[0]
  if (!word) return null
  const after = text.slice(word.length)

  if (after === '' || /^\s/.test(after) || '(:'.includes(after[0]!)) {
    const keyword = keywordShape(word, after === '', context)
    if (keyword === 'for') return shapeById(/^for\s+.+?\s+in\s+ra(n(g(e|$)|$)|$)/.test(text) ? 'for-range' : 'for')
    if (keyword) return shapeById(keyword)
  }

  if (/^\.\s*a(p(p(e(n(d\b.*)?)?)?)?)?$/.test(after) || /^\.append\(/.test(after)) return shapeById('append')

  const target = /^[A-Za-z_][\w.]*(\[[^\]]*\])?/.exec(text)![0]
  const rest = text.slice(target.length)
  if (/^\s*\+=?/.test(rest) && !/^\s*\+[^=]/.test(rest)) return shapeById('change')
  const assigned = /^\s*=(?!=)\s*(.*)$/.exec(rest)
  if (assigned) {
    const value = assigned[1]!
    if (/^inp(u(t(\s*\(|$)|$)|$)/.test(value)) return shapeById('input')
    if (value.startsWith('[') && !/\bfor\b/.test(value)) return shapeById('list')
    if (value.startsWith('{') && !/\bfor\b/.test(value)) return shapeById('lookup')
    return shapeById('store')
  }
  // Just a name so far, most likely about to be given a value.
  return /^\s*$/.test(rest) && target === word ? shapeById('store') : null
}

function keywordShape(word: string, stillTyping: boolean, context: { inFunction?: boolean; afterIf?: boolean }): string | null {
  const keywords = ['print', 'if', 'for', 'while', 'def', 'import', ...(context.afterIf ? ['elif', 'else'] : []), ...(context.inFunction ? ['return'] : [])]
  if (word === 'elif' || word === 'else' || word === 'return') return word
  if (!stillTyping) return keywords.includes(word) ? word : null
  // One letter could be the start of anything.
  if (word.length < 2) return null
  return keywords.find((keyword) => keyword.startsWith(word)) ?? null
}

