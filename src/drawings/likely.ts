import type { Input } from './blocks'
import type { Line } from './line'
import { onScreen } from './sums'
import { isNumber, split, unquoted } from './words'

/* What someone might type, or put into a command, so there’s something to draw. */

/** The first one gets drawn. The others are for a line that asks again, so a guessing game gets somewhere. */
const numbers = ['12', '5', '8', '7', '3', '10', '1', '2', '4', '6', '9']
const decimals = ['2.5', '4.5', '1.5']
const people = ['Ana', 'Ben', 'Cy']

const isPerson = (about: string) => /name|who|person|player|user|friend/i.test(about)

/** Answers to a question, going by the words in it. */
function answersAbout(about: string): string[] {
  if (/\b(age|old|year|how many|how much|number|num|guess|score|count)\b/i.test(about)) return numbers
  if (isPerson(about)) return people
  if (/colou?r/i.test(about)) return ['blue', 'red', 'green']
  if (/\b(pet|animal)/i.test(about)) return ['cat', 'dog', 'fish']
  if (/\by\s*\/\s*n\b/i.test(about)) return ['y', 'n']
  if (/\b(yes|again)\b/i.test(about)) return ['yes', 'no']
  return /food|fruit|eat/i.test(about) ? ['mango', 'apple', 'plum'] : ['hello']
}

/** Answers that fit in a box of some type, as in `int age`. */
function answersFor(type: string, about: string): string[] {
  if (/double|float|decimal/.test(type)) return decimals
  if (/int|long|short/.test(type)) return numbers
  if (/char/.test(type)) return ['y', 'n']
  return /bool/.test(type) ? ['1', '0'] : answersAbout(about)
}

/** One answer for each of several questions. Two numbers are two different ones. */
function oneOfEach(questions: string[][]): string[] {
  const used = new Map<string, number>()
  return questions.map((answers) => {
    const turn = used.get(answers[0]!) ?? 0
    used.set(answers[0]!, turn + 1)
    return answers[turn % answers.length]!
  })
}

/** `scanf("%s %d", name, &age)` reads something for each `%`. */
const kindsIn = (format: string) => [...format.matchAll(/%\d*l*([a-zA-Z])/g)].map(([, kind]) => ({ c: 'char', f: 'float', g: 'float', s: '' })[kind!] ?? 'int')

/**
 * What someone types at a line that asks something. The rest of the program goes on with the same answer.
 * `hopesFor` knows what the program would like a name to hold. Those answers come first.
 */
export function likelyAnswers(line: Line, question = '', hopesFor: (name: string) => string[] = () => []): string[] {
  const { code } = line
  const about = `${line.hole('name')} ${onScreen(line, line.hole('question'))} ${question}`
  const hoping = (name: string, answers: string[]) => [...hopesFor(name).filter((each) => isNumber(each) || !isNumber(answers[0]!)), ...answers]

  const [, format, places = ''] = /\bscanf\(\s*"([^"]*)"\s*,(.*)\)/.exec(code) ?? []
  const boxes = split(format === undefined ? (/\bcin\s*>>([^;)]*)/.exec(code)?.[1] ?? '') : places, format === undefined ? '>>' : ',').map((box) => box.replace(/^&/, ''))
  if (boxes.length) {
    const kinds = format === undefined ? boxes.map((box) => line.typeOf(box)) : kindsIn(format)
    const answers = boxes.map((box, index) => hoping(box, answersFor(kinds[index] ?? '', boxes.length > 1 ? box : `${box} ${question}`)))
    return answers.length > 1 ? oneOfEach(answers) : answers[0]!
  }

  if (/\b(fgets|getline)\(/.test(code)) return hoping(line.hole('name'), isPerson(about) ? ['Ana Cruz', 'Ben Lee'] : ['hi there'])
  if (/\bconfirm\(/.test(code)) return ['yes', 'no']

  const isDecimal = /\b(float|parseFloat)\(|\bnext(Double|Float|BigDecimal)\b|\b(double|float|decimal)\.(Try)?Parse\b|\bTo(Double|Single|Decimal)\b/.test(code)
  const isWhole = /\b(int|Number|parseInt)\(|=\s*\+\s*prompt\(|\bnext(Int|Long|Short|Byte)\b|\b(int|long|short|byte)\.(Try)?Parse\b|\bToInt\d+\b|\(int,/.test(code)
  const likely = isDecimal ? decimals : isWhole ? numbers : answersAbout(about)
  // `first, last = input().split()` takes one answer apart.
  const apart = /\.split\(\s*("[^"]+"|'[^']+')?/i.exec(code)
  if (!apart) return hoping(line.hole('name'), likely)
  const names = split(/^(?:(?:let|const|var)\s+)?\[?([^=\]]*)/.exec(code)![1]!)
  const ownAnswers = (name: string) => hoping(name, isWhole || isDecimal ? likely : ([answersAbout(name)].find(([first]) => first !== 'hello') ?? likely))
  const parts = names.length < 2 ? likely.slice(0, 3) : oneOfEach(names.map(ownAnswers))
  return [parts.join(apart[1] ? unquoted(apart[1]) : ' ')]
}

/** What the names in the guide’s own examples hold. */
export const usual: Record<string, string> = { score: '12', age: '12', lives: '3', day: '2', number: '4', width: '4', height: '3', name: '"Ana"' }

const texts: [RegExp, string][] = [
  [/name|who|person|player|user|friend/i, '"Ana"'],
  [/colou?r/i, '"blue"'],
  [/pet|animal/i, '"cat"'],
  [/fruit|food|snack|meal/i, '"mango"'],
  [/word|text|message|greeting|title|line|sentence/i, '"hello"'],
]
/** Most names that end in an s hold several things. These hold a number. */
const AMOUNTS = /(points|lives|times|hours|minutes|seconds|days|weeks|months|years|steps|tries|turns|rounds|rows|cols|columns|coins|cents|dollars)$/i
/** Names that sound like a number, and names as short as `n`. */
const COUNTS = /^\w$|num|count|size|age|score|total|sum|price|cost|width|height|length|weight|year|month|day|hour|minute|second|times|amount|level|points|lives|guess|speed|temp|percent|radius|side|start|stop|step|limit|index|money|rate/i

/** What someone might put into a command, for one that nothing runs yet. Empty if it takes more than a plain value. */
export function likelyInput({ name, type }: Input, place: number, code: string): string {
  const known = usual[name]
  const number = known && isNumber(known) ? known : (['4', '3', '2'][place] ?? '5')
  const text = texts.find(([sound]) => sound.test(name))
  if (type) {
    if (/\bchar\b/.test(type)) return /[*[]/.test(type) ? (text?.[1] ?? '"hello"') : "'y'"
    if (/[<[*]/.test(type)) return ''
    if (/bool/i.test(type)) return 'true'
    if (/double|float|decimal/.test(type)) return '2.5'
    if (/\b(int|long|short|byte)\b/.test(type)) return number
    return /str/i.test(type) ? (text?.[1] ?? '"hello"') : ''
  }
  if (known) return known
  // Several things go in a list, and that takes more than a plain value.
  const word = `(?<![\\w$.])${name.replace(/\$/g, '\\$&')}(?![\\w$])`
  const isList = new RegExp(`${word}(?:\\[|\\.(?:length|append|push|forEach|map|filter)\\b)|\\b(?:in|of|len\\()\\s*${word}`).test(code)
  if (isList && !text) return ''
  if (AMOUNTS.test(name)) return number
  if (/[^s]s$/.test(name)) return ''
  if (text) return text[1]
  const isWorkedWith = new RegExp(`${word}\\s*(?:\\*|/|%|<|>|-|\\+\\s*\\d|[=!]=+\\s*\\d)|(?:\\*|/|%|<|>|-|\\d\\s*\\+)=?\\s*${word}`)
  return isWorkedWith.test(code) || COUNTS.test(name) ? number : '"hello"'
}
