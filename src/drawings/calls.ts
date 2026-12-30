import type { LanguageId } from '../languages/types'
import { around, type Input, inputsIn, inputsOf } from './blocks'
import { classAround } from './facts'
import { likelyInput } from './likely'
import { split } from './words'

/* Lines that run the commands nothing runs yet, so there’s something in the boxes there too. Lines are counted from 0. */

export interface Extra {
  /** Which line they go in front of. It’s after the last one if they go at the end. */
  at: number
  /** One line for each command. */
  calls: string[]
  /** What goes before and after them, when there’s no `main` yet for them to be in. */
  main: [string, string]
}

const NAME = [/\bdef\s+(\w+)/, /\bfunction\b\s*\*?\s*([\w$]+)/, /^(?:export\s+)?(?:const|let|var)\s+([\w$]+)\s*=/, /([\w$]+)\s*\(/]
const nameIn = (line: string) => NAME.map((name) => name.exec(line.trim())?.[1]).find(Boolean) ?? ''

/** What can be left out when a command is called: `greeting="Hi"` and `*rest`. */
const isSpare = (input: string) => /^(?:\*|\.{3}|params\b)|\.\.\.|=/.test(input)

const isWords = ({ name, type }: Input) => /str/i.test(type) || (!type && /name|word|text|fruit|food|colou?r|pet|animal|people|person|player|friend|letter/i.test(name))

/** Some things for a command that takes a list. In C it needs a box of its own first, which is what `before` is for. */
function likelyList(input: Input, language: LanguageId, place: number): { before?: string; value: string } {
  const type = input.type.replace(/\bconst\b|&/g, '').trim()
  const inside = /<\s*(\w+)\s*>/.exec(type)?.[1]
  const items = (isWords(input) ? ['"Ana"', '"Ben"', '"Cy"'] : ['4', '7', '1']).join(', ')
  if (language === 'python') return { value: /dict/i.test(type) ? '{"Ana": 12, "Ben": 9}' : `[${items}]` }
  if (language === 'javascript') return { value: `[${items}]` }
  if (language === 'java') return { value: /\[\]$/.test(type) ? `new ${type}{${items}}` : inside && /^(?:Array)?List</.test(type) ? `new ArrayList<>(List.of(${items}))` : '' }
  if (language === 'csharp') return { value: /\[\]$/.test(type) ? `new ${type} { ${items} }` : inside && /^(?:List|IEnumerable)</.test(type) ? `new List<${inside}> { ${items} }` : '' }
  if (language === 'cpp' && /^(?:std::)?vector</.test(type)) return { value: `${type}{${items}}` }
  return /^int\s*(?:\*|\[\w*\])$/.test(type) ? { before: `int some_${place}[] = {4, 7, 1}; `, value: `some_${place}` } : { value: '' }
}

/** What to put in the brackets. `null` if nobody can tell. */
function likelyInputs(line: string, language: LanguageId, code: string, count: number): { before: string; inside: string } | null {
  const needed = split(inputsIn(line) ?? '').filter((input) => !isSpare(input)).join(', ')
  const given = inputsOf(needed).map((input, place) => {
    const plain = likelyInput(input, place, code)
    return plain ? { value: language === 'python' && plain === 'true' ? 'True' : plain } : likelyList(input, language, count * 10 + place)
  })
  return given.every(({ value }) => value) ? { before: given.map(({ before = '' }) => before).join(''), inside: given.map(({ value }) => value).join(', ') } : null
}

const TYPE = /^(?:(?:public|internal|private|static|abstract|sealed|partial|readonly)\s+)*(?:class|struct|record|enum|interface|namespace)\b/

const NO_MAIN: Extra['main'] = ['', '']

/** Where the calls can go, which is as late as possible. `null` if there’s no such place. */
function placeFor(lines: string[], language: LanguageId): Omit<Extra, 'calls'> | null {
  if (language === 'python' || language === 'javascript') return { at: lines.length, main: NO_MAIN }
  const main = lines.findIndex((line) => /\bmain\s*\(/i.test(line) && inputsIn(line) !== null)
  if (main < 0) {
    // C# runs whatever is outside of any class, and that comes first.
    const type = language === 'csharp' ? lines.findIndex((line) => TYPE.test(line)) : -1
    const main: Extra['main'] = language === 'csharp' ? NO_MAIN : language === 'java' ? ['class TriedOut { public static void main(String[] args) {', '} }'] : ['int main() {', '}']
    return { at: type < 0 ? lines.length : type, main }
  }
  const indent = /^\s*/.exec(lines[main]!)![0]
  const end = lines.findIndex((line, index) => index > main && line.startsWith(`${indent}}`))
  if (end < 0) return null
  const last = lines.slice(main + 1, end).findLastIndex((line) => line.trim())
  return { at: /^\s*return\b/.test(lines[main + 1 + last] ?? '') ? main + 1 + last : end, main: NO_MAIN }
}

/** `hasRun` tells whether the program itself runs the command that a line makes. */
export function callsFor(lines: string[], language: LanguageId, hasRun: (line: number) => boolean): Extra | null {
  const place = placeFor(lines, language)
  if (!place) return null
  const code = lines.join('\n')
  const end = language === 'python' ? '' : ';'
  const calls: string[] = []
  /** The line that sets up a new thing, for each class that has one. */
  const makers = new Map<string, string>()
  lines.forEach((line, index) => {
    const owner = classAround(lines, index)
    if (inputsIn(line) !== null && owner && [owner, '__init__', 'constructor'].includes(nameIn(line))) makers.set(owner, line)
  })
  lines.forEach((line, index) => {
    if (inputsIn(line) === null || hasRun(index)) return
    const name = nameIn(line)
    const owner = classAround(lines, index)
    const isInside = [...around(lines, index)].some((outer) => inputsIn(lines[outer]!) !== null)
    if (!name || isInside || /^(?:__\w+__|constructor|main)$/i.test(name) || name === owner || /^\s*(?:get|set|abstract)\s|\babstract\b|~|\boperator\b/.test(line)) return
    const given = likelyInputs(line, language, code, calls.length)
    // A command that belongs to a thing needs one of those first.
    const isAlone = !owner || /\bstatic\b/.test(line)
    const made = isAlone ? { before: '', inside: '' } : makers.has(owner) ? likelyInputs(makers.get(owner)!, language, code, calls.length + 50) : { before: '', inside: '' }
    if (!given || !made) return
    const thing = !owner ? '' : isAlone ? `${owner}${language === 'cpp' ? '::' : '.'}` : `${/^(?:python|cpp)$/.test(language) ? '' : 'new '}${owner}(${made.inside}).`
    calls.push(`${made.before}${given.before}${thing}${name}(${given.inside})${end}`)
  })
  return calls.length ? { ...place, calls } : null
}
