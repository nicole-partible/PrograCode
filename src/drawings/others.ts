import { afterBrackets } from '../languages/clike/shapes'
import type { Language, LanguageId } from '../languages/types'
import type { Concept } from '../lib/concepts'
import type { Meaning } from '../lib/meaning'
import { fixed, matchShape, optional, type Part, type Shape, slot as hole, withoutNote } from '../lib/shapes'
import { classAround, isInSwitch } from './facts'
import { plainName } from './line'
import { split } from './words'

/*
 * Lines that the guide doesn’t teach, but that programs have. Many of them borrow the drawing of a
 * line that works the same way.
 */

const slot = (name: string) => hole(name, '')
const end = optional(';')
const brace = fixed(' {')
/** `} catch (e) {` carries on from the block above. */
const carried = (closing: string | undefined) => (closing ? [fixed('} ')] : [])

const other = (kind: string, concept: Concept, title: string, parts: Part[], example: string): Shape => ({ id: `other:${kind}`, concept, title, parts, example })

/** One line of a program, without the spaces in front of it. */
export interface Place {
  language: Language
  lines: string[]
  index: number
  text: string
  /** Whether the learner is busy with this line right now. */
  isTyped: boolean
}

type Found = [whole: string, ...groups: (string | undefined)[]]
/** `null` leaves the line to its meaning in words. `undefined` goes on looking. */
type Known = [pattern: RegExp, shape: (found: Found, place: Place) => Shape | null | undefined]

const loopEnd: Known = [/^break\b/, (_, { language, lines, index }) => (language.id !== 'python' && isInSwitch(lines, index) ? other('leave-switch', 'decide', 'Leave the switch', [fixed('break'), end], 'break;') : other('break', 'repeat', 'Jump out of the loop', [fixed('break'), end], 'break'))]
const loopNext: Known = [/^continue\b/, () => other('continue', 'repeat', 'Skip to the next round', [fixed('continue'), end], 'continue')]

const toolkit = (parts: Part[], example: string) => other('import', 'function', 'Bring in a toolkit', parts, example)
const newThing = (parts: Part[], example: string) => other('new', 'function', 'Make one of your own things', parts, example)
const command = (parts: Part[], example: string) => other('function', 'function', 'Make your own command', parts, example)
const blankLine = (text: string) => other('blank', 'show', 'Show an empty line', [fixed(text)], text)

/** Lines that work the same way in every language with braces. */
const withBraces: Known[] = [
  loopEnd,
  loopNext,
  [/^do\b/, () => other('do', 'repeat', 'Do it, then ask', [fixed('do'), brace], 'do {')],
  [
    /^(?:(\})\s*while\b|while\s*\(.*\)\s*;$)/,
    ([, closing], { lines, index }) =>
      closing || lines.slice(0, index).findLast((line) => line.trim())?.trim() === '}' ? other('do-while', 'repeat', 'Go round again', [...carried(closing), fixed('while ('), slot('condition'), fixed(')'), end], 'while (lives > 0);') : undefined,
  ],
  [/^(\}\s*)?try\b/, ([, closing]) => other('try', 'decide', 'Try something', [...carried(closing), fixed('try'), brace], 'try {')],
  [/^(\}\s*)?catch\s*(\()?/, ([, closing, bracket]) => other('catch', 'decide', 'If it goes wrong', [...carried(closing), fixed('catch'), ...(bracket ? [fixed(' ('), slot('problem'), fixed(')')] : []), brace], bracket ? 'catch (error) {' : 'catch {')],
  [/^(\}\s*)?finally\b/, ([, closing]) => other('finally', 'decide', 'Always do this last', [...carried(closing), fixed('finally'), brace], 'finally {')],
  [/^throw\b/, () => other('throw', 'decide', 'Stop with a problem', [fixed('throw '), slot('problem'), end], 'throw "too high";')],
  [/^default\s*:/, ([text], { text: line }) => other('default', 'decide', 'When nothing matches', [fixed('default'), fixed(':'), ...(line.length > text.length ? [slot('then')] : [])], line.length > text.length ? 'default: score = 0;' : 'default:')],
  [/^(\}\s*)?else\s+(?!if\b|\{)\S/, ([, closing]) => other('else', 'decide', 'Otherwise', [...carried(closing), fixed('else '), slot('then')], 'else score = 0;')],
  // `a = b = 0;`
  [/^[\w$.]+\s*=\s*[\w$.]+\s*=(?!=)/, () => other('several', 'store', 'Fill several boxes at once', [slot('names'), fixed(' = '), slot('values'), end], 'a = b = 0;')],
  // The counter was made earlier.
  [/^for\s*\(\s*\w+\s*=(?!=)/, () => other('for', 'repeat', 'Repeat a number of times', [fixed('for '), fixed('('), slot('i'), fixed(' = '), slot('0'), fixed('; '), slot('i < times'), fixed('; '), slot('i++'), fixed(')'), brace], 'for (i = 0; i < 3; i++) {')],
  [/^(\+\+|--)\s*[\w.]+\s*;?$/, ([, sign = '++']) => other('increment', 'store', sign === '++' ? 'Add 1' : 'Take 1 away', [fixed(sign), slot('name'), end], `${sign}score;`)],
]

/** `int a = 1, b = 2;` */
const severalBoxes = (lead: string, rest: string, example: string) => {
  const boxes = split(rest.replace(/;\s*$/, ''))
  if (boxes.length < 2 || boxes.some((box) => !/^[*&]?[\w$]+\s*(=(?!=)|\[|$)/.test(box))) return undefined
  return other('several', 'store', 'Make several boxes at once', [fixed(`${lead} `), slot('boxes'), end], example)
}

const TYPE = String.raw`(?:(?:static|final|const|public|private|protected|unsigned|signed|long|short|struct)\s+)*(?!(?:return|else|throw|case|delete|new|goto|package|import|namespace|using|typedef|class|struct|enum|interface)\b)[A-Za-z_]\w*(?:<[^=]*>)?(?:\[\])*`

const group: Known = [/^(?:inline\s+)?namespace\b/, () => other('group', 'function', 'Keep a group of code together', [slot('line')], 'namespace Shop {')]
const jumps: Known = [/^goto\s+\w+/, () => other('goto', 'repeat', 'Jump somewhere else', [fixed('goto '), slot('place'), end], 'goto end;')]
/** `typedef struct {` … `} Dog;` */
const typedefPlan: Known = [/^typedef\s+struct\b.*\{$/, () => other('plan', 'function', 'Make your own kind of thing', [slot('line')], 'typedef struct {')]
const typedefName: Known = [/^\}\s*\w+\s*;$/, () => other('plan-name', 'function', 'Name your kind of thing', [fixed('} '), slot('name'), end], '} Dog;')]

/** Lines that work the same way in Java, C, C++ and C#. */
const withTypes: Known[] = [
  ...withBraces,
  [new RegExp(`^(${TYPE})\\s+(.+)$`), ([, type = 'int', rest = '']) => severalBoxes(type, rest, `${type} a, b;`)],
  // A row of rows.
  [new RegExp(`^(${TYPE})\\[\\]\\s`), ([, type = '']) => (type.includes('[]') ? null : undefined)],
  [
    /^((?:public\s+)?enum\s+(?:class\s+)?)(\w+)\s*\{(.*)\}\s*;?$/,
    ([, lead = 'enum ']) => other('enum', 'store', 'Make a short list of choices', [fixed(lead), slot('Name'), fixed(' {'), slot('items'), fixed('}'), end], `${lead}Color { RED, GREEN }`),
  ],
]

/** `interface Animal {`, and `void eat();` inside it. */
const promises: Known = [/^(?:public\s+)?interface\s+\w|^(?!return\b|new\b|throw\b)(?:[\w<>[\]]+\s+)+\w+\s*\([^()]*\)\s*;$/, ([text], { lines, index }) => (text.includes('interface ') || lines.slice(0, index).some((line) => /\binterface\s/.test(line)) ? other('promise', 'function', 'Promise a command', [slot('line')], 'interface Animal {') : undefined)]

/** The class that the whole program is in. */
const wraps = (start: string): Known => [
  /^((?:(?:public|internal|static|final|abstract|sealed)\s+)*class\s+)(\w+)/,
  ([, lead = 'class ', name = ''], { language, lines, index }) => {
    const hasMain = lines.some((line, at) => at > index && line.includes(`${start}(`) && classAround(lines, at) === name)
    // The guide’s own words are about the class that a Java program is in.
    if (hasMain) return other('wrap', 'function', 'Wrap your program', [fixed(lead), slot('Name'), brace], `${lead}Main {`)
    return language.id === 'java' && !lead.includes('public') ? other('class', 'function', 'Make your own kind of thing', [fixed(lead), slot('Name'), brace], `${lead}Dog {`) : undefined
  },
]

/** `Dog(String name) {` in the class `Dog`. */
const setsUp: Known = [
  /^((?:public|private|protected|internal)\s+)?([A-Z]\w*)\s*\([^)]*\)\s*(\{|:|$)/,
  ([, lead = '', name = '', after = ''], { lines, index }) =>
    classAround(lines, index) === name ? command([...(lead ? [fixed(lead)] : []), slot('name'), fixed('('), slot('inputs'), fixed(')'), ...(after === ':' ? [fixed(' : '), slot('first')] : []), brace], `${lead}Dog(name)${after === ':' ? ' : name(name)' : ''} {`) : undefined,
]
/** `int Double(int n) => n * 2;` */
const answersAtOnce: Known = [
  /^((?:[\w<>[\]?]+\s+)+)\w+\s*\([^()]*\)\s*=>\s*\S/,
  ([, lead = 'int ']) => command([fixed(lead), slot('name'), fixed('('), slot('inputs'), fixed(')'), fixed(' => '), slot('answer'), end], `${lead}Double(int n) => n * 2;`),
]

/** `names.forEach((name) => {`, which is a loop too. */
const eachOf = (arrow: string): Known => [
  new RegExp(`^[\\w$.]+\\.forEach\\s*\\(\\s*(\\()?\\s*[\\w$]+\\s*(\\))?\\s*${arrow}\\s*(\\{$)?`),
  ([, open, , block]) =>
    other('each', 'repeat', 'Repeat for each thing', [slot('list'), fixed('.forEach('), ...(open ? [fixed('(')] : []), slot('item'), ...(open ? [fixed(')')] : []), fixed(` ${arrow}`), ...(block ? [brace] : [slot('then'), fixed(')'), end])], `fruits.forEach(${open ? '(fruit)' : 'fruit'} ${arrow} ${block ? '{' : 'show(fruit));'}`),
]

const isPlan = ({ lines }: Place, name: string) => lines.some((line) => new RegExp(`\\b(class|struct)\\s+${name}\\b`).test(line))

/** `Dog rex = new Dog("Rex");`, which reads better all in one piece. */
const madeFromPlan: Known = [
  /^(var|auto|const|let|[A-Z]\w*)\s*(\*?)\s*[\w$]+\s*=\s*new\s+([A-Z]\w*)\s*\(/,
  ([, lead = 'Dog', star = '', type = 'Dog'], place) => (isPlan(place, type) ? newThing([fixed(`${lead}${star} `), slot('name'), fixed(' = '), fixed(`new ${type}(`), slot('inputs'), fixed(')'), end], `${lead}${star} rex = new ${type}("Rex");`) : undefined),
]
const showNothing: Known = [/^(?:std::)?(?:cout\s*<<\s*(?:std::)?endl|(?:cout\s*<<|printf\s*\()\s*"\\n"\s*\)?)\s*;?$/, ([text]) => blankLine(text)]
const ownToolkit: Known = [/^#\s*include\s*"/, () => toolkit([fixed('#include '), slot('toolkit')], '#include "tools.h"')]
const listOf: Known = [/^(\w+)\[\]\s+\w+\s*=\s*new\s+\1\s*\[\s*\]\s*\{/, ([, type = 'int']) => other('list', 'store', 'Make a list', [fixed(`${type}[] `), slot('name'), fixed(' = '), fixed(`new ${type}[]`), fixed(' {'), slot('items'), fixed('}'), end], `${type}[] nums = new ${type}[] {4, 7, 1};`)]

/** `var nums = new List<int>();`, where only the right side says what’s in it. */
const growsFrom = (list: string): Known => [
  new RegExp(`^var\\s+\\w+\\s*=\\s*new\\s+${list}<[^<>=]+>\\s*(\\(\\s*\\))?\\s*(\\{)?`),
  ([, brackets, block]) =>
    other('growing', 'store', 'Make a list that can grow', [fixed('var '), slot('name'), fixed(' = '), fixed(`new ${list}<`), slot('Type'), fixed('>'), ...(brackets ? [fixed('()')] : []), ...(block ? [fixed(' {'), slot('items'), fixed('}')] : []), end], `var nums = new ${list}<int>${brackets ? '()' : ''}${block ? ' {4, 7}' : ''};`),
]
const looksUpIn = (table: string): Known => [
  new RegExp(`^var\\s+\\w+\\s*=\\s*new\\s+${table}<[^<>=]+,[^<>=]+>\\s*\\(\\s*\\)\\s*;?$`),
  () => other('lookup', 'store', 'Make a lookup table', [fixed('var '), slot('name'), fixed(' = '), fixed(`new ${table}<`), slot('Key'), fixed(', '), slot('Value'), fixed('>'), fixed('()'), end], `var ages = new ${table}<Name, Age>();`),
]

/** These are looked for first, because the guide would take some of them for something else. */
const known: Record<LanguageId, Known[]> = {
  python: [
    loopEnd,
    loopNext,
    [/^pass\b/, () => other('pass', 'other', 'Do nothing', [fixed('pass')], 'pass')],
    [/^super\(\)\./, () => other('super', 'function', 'Set up the class above', [slot('line')], 'super().__init__(name)')],
    [/^[\w.]+\s*=\s*([A-Z]\w*)\s*\(/, ([, type = 'Dog'], place) => (isPlan(place, type) ? newThing([slot('name'), fixed(' = '), fixed(`${type}(`), slot('inputs'), fixed(')')], `rex = ${type}("Rex")`) : undefined)],
    [/^class\s/, () => other('class', 'function', 'Make your own kind of thing', [fixed('class '), slot('Name'), fixed(':')], 'class Dog:')],
    [/^async\s+def\s/, () => other('def', 'function', 'Make your own command', [fixed('async '), fixed('def '), slot('name'), fixed('('), slot('inputs'), fixed(')'), fixed(':')], 'async def greet(name):')],
    [/^from\s/, () => toolkit([fixed('from '), slot('toolkit'), fixed(' import '), slot('tools')], 'from math import sqrt')],
    [/^import\s+[\w.]+\s+as\b/, () => toolkit([fixed('import '), slot('toolkit'), fixed(' as '), slot('short')], 'import random as r')],
    [/^try\s*:/, () => other('try', 'decide', 'Try something', [fixed('try'), fixed(':')], 'try:')],
    [
      /^except\b/,
      (_, { text }) => {
        const [, problem, name] = /^except\b\s*(.*?)(\s+as\b.*?)?\s*(?::|$)/.exec(text) ?? []
        return other('catch', 'decide', 'If it goes wrong', [fixed('except '), ...(problem ? [slot('problem')] : []), ...(name ? [fixed(' as '), slot('name')] : []), fixed(':')], problem ? (name ? 'except ValueError as error:' : 'except ValueError:') : 'except:')
      },
    ],
    [/^finally\s*:/, () => other('finally', 'decide', 'Always do this last', [fixed('finally'), fixed(':')], 'finally:')],
    // The `else` of a loop, or of a `try`.
    [/^else\s*:/, (_, { lines, index }) => {
      const above = lines.slice(0, index).findLast((line) => line.trim() && line.search(/\S/) <= lines[index]!.search(/\S/)) ?? ''
      return /^\s*(for|while)\b/.test(above) ? other('else-loop', 'repeat', 'After the loop', [fixed('else'), fixed(':')], 'else:') : /^\s*except\b/.test(above) ? null : undefined
    }],
    [/^with\s/, (_, { text }) => other('with', 'function', 'Open it, then close it', [fixed('with '), slot('thing'), ...(/\sas\s/.test(text) ? [fixed(' as '), slot('name')] : []), fixed(':')], 'with open("notes.txt") as file:')],
    [/^raise\b/, (_, { text }) => other('throw', 'decide', 'Stop with a problem', [fixed('raise '), ...(text === 'raise' ? [] : [slot('problem')])], 'raise ValueError("too high")')],
    [/^match\s+[^\s=(.].*:$/, () => other('switch', 'decide', 'Pick by value', [fixed('match '), slot('value'), fixed(':')], 'match day:')],
    [/^case\s+_\s*:/, () => other('default', 'decide', 'When nothing matches', [fixed('case '), fixed('_'), fixed(':')], 'case _:')],
    [/^case\s+[^\s=(.].*:/, () => other('case', 'decide', 'One of the choices', [fixed('case '), slot('value'), fixed(':')], 'case 1:')],
    [/^del\s+[^,]+$/, () => other('delete', 'store', 'Take something away', [fixed('del '), slot('thing')], 'del fruits[0]')],
    [/^(global|nonlocal)\s/, ([, word = 'global']) => other('global', 'store', 'Use the box outside', [fixed(`${word} `), slot('name')], `${word} score`)],
    [/^assert\s/, () => other('assert', 'decide', 'Make sure of something', [fixed('assert '), slot('check')], 'assert score > 0')],
    [/^yield\b\s*\S/, () => other('yield', 'function', 'Hand out one at a time', [fixed('yield '), slot('value')], 'yield score')],
    [/^await\s/, () => other('await', 'function', 'Wait for something', [fixed('await '), slot('thing')], 'await load()')],
    [/^@/, () => other('decorator', 'function', 'Add to the command below', [slot('line')], '@app')],
    [/^[\w.]+\s*(\*\*|\/\/|[-*/%])=/, ([, sign = '-']) => (sign.length > 1 ? null : other('change', 'store', 'Change a value', [slot('name'), fixed(` ${sign}= `), slot('amount')], `score ${sign}= 5`))],
    [/^[\w.]+\s*=\s*(int|float)\s*\(\s*input\s*\(\s*[^\s)]/, ([, turn = 'int']) => other('ask-number', 'ask', 'Ask for a number', [slot('name'), fixed(' = '), fixed(`${turn}(`), fixed('input('), slot('question'), fixed(')'), fixed(')')], `age = ${turn}(input("Your age? "))`)],
    [/^[\w.]+(?:\[[^[\]]*\])?(?:\s*,\s*[\w.]+(?:\[[^[\]]*\])?)+\s*=(?!=)|^[\w.]+\s*=\s*[\w.]+\s*=(?!=)/, () => other('several', 'store', 'Fill several boxes at once', [slot('names'), fixed(' = '), slot('values')], 'a, b = 1, 2')],
    [/^[\w.]+\[[^[\]]*\]\s*=(?!=)/, () => other('item', 'store', 'Change one thing in a list', [slot('list'), fixed('['), slot('position'), fixed(']'), fixed(' = '), slot('value')], 'fruits[0] = "kiwi"')],
    // A place inside a place.
    [/^[\w.]+\[.*\]\s*\[.*=(?!=)/, () => null],
  ],
  javascript: [
    ...withBraces,
    madeFromPlan,
    [/^class\s/, () => other('class', 'function', 'Make your own kind of thing', [fixed('class '), slot('Name'), brace], 'class Dog {')],
    [/^\[.*\]\s*=(?!=)/, () => other('several', 'store', 'Fill several boxes at once', [slot('names'), fixed(' = '), slot('values'), end], '[a, b] = [b, a];')],
    [/^import\s+["']/, () => toolkit([fixed('import '), slot('toolkit'), end], 'import "./start.js";')],
    [/^import\s/, () => toolkit([fixed('import '), slot('name'), fixed(' from '), slot('toolkit'), end], 'import fs from "fs";')],
    [
      /^export\s+(default\s+)?(?=(?:async|function|class|const|let|var)\b)/,
      ([lead, isDefault], place) => {
        const inside = shapeToDraw({ ...place, text: place.text.slice(lead.length), lines: place.lines.map((line, index) => (index === place.index ? place.text.slice(lead.length) : line)) })
        return inside && { ...inside, id: `other:${kindOf(inside)}`, parts: [fixed(isDefault ? 'export default ' : 'export '), ...inside.parts], example: `export ${isDefault ? 'default ' : ''}${inside.example}` }
      },
    ],
    [/^export\b/, () => other('export', 'function', 'Share with other files', [slot('line')], 'export default greet;')],
    [/^(const|let|var)\s+[\w$]+\s*=\s*(async\s+)?function\b/, ([, word = 'const', wait]) => makes(word, [...(wait ? [fixed('async ')] : []), fixed('function '), fixed('('), slot('inputs'), fixed(')'), brace], `${wait ? 'async ' : ''}function (a) {`)],
    [/^(const|let|var)\s+[\w$]+\s*=\s*(async\s*)?\([^()]*\)\s*=>\s*(\{$)?/, ([, word = 'const', wait, block]) => makes(word, [...(wait ? [fixed('async ')] : []), fixed('('), slot('inputs'), fixed(')'), fixed(' =>'), block ? brace : slot('answer'), ...(block ? [] : [end])], `${wait ? 'async ' : ''}(a) => ${block ? '{' : 'a * 2;'}`)],
    [/^(const|let|var)\s+[\w$]+\s*=\s*[\w$]+\s*=>\s*(\{$)?/, ([, word = 'const', block]) => makes(word, [slot('inputs'), fixed(' =>'), block ? brace : slot('answer'), ...(block ? [] : [end])], `a => ${block ? '{' : 'a * 2;'}`)],
    [/^async\s+function\b/, () => command([fixed('async '), fixed('function '), slot('name'), fixed('('), slot('inputs'), fixed(')'), brace], 'async function greet(name) {')],
    [
      /^((?:static|async|get|set)\s+)?([\w$#]+)\s*\([^()]*\)\s*\{/,
      ([, lead, name = ''], { language, lines, index }) => (classAround(lines, index) && !language.keywords.has(name) ? command([...(lead ? [fixed(lead)] : []), slot('name'), fixed('('), slot('inputs'), fixed(')'), brace], `${lead ?? ''}bark(times) {`) : undefined),
    ],
    eachOf('=>'),
    [/^for\s*\(\s*(const|let|var)\s+[\w$]+\s+in\s/, ([, word = 'const']) => other('each-name', 'repeat', 'Repeat for each name', [fixed('for ('), fixed(`${word} `), slot('item'), fixed(' in '), slot('list'), fixed(')'), brace], `for (${word} name in ages) {`)],
    [/^(let|var)\s+[\w$]+\s*;$/, ([, word = 'let']) => other('empty', 'store', 'Make an empty box', [fixed(`${word} `), slot('name'), end], `${word} score;`)],
    [/^(const|let|var)\s+[[{].*[\]}]\s*=/, ([, word = 'let']) => other('several', 'store', 'Make several boxes at once', [fixed(`${word} `), slot('names'), fixed(' = '), slot('values'), end], `${word} [a, b] = [1, 2];`)],
    [/^(const|let|var)\s+(.+)$/, ([, word = 'let', rest = '']) => severalBoxes(word, rest, `${word} a = 1, b = 2;`)],
    [/^delete\s/, () => other('delete', 'store', 'Take something away', [fixed('delete '), slot('thing'), end], 'delete ages.Ana;')],
    [/^await\s/, () => other('await', 'function', 'Wait for something', [fixed('await '), slot('thing'), end], 'await load();')],
  ],
  java: [
    wraps('main'),
    setsUp,
    promises,
    eachOf('->'),
    madeFromPlan,
    growsFrom('ArrayList'),
    looksUpIn('HashMap'),
    listOf,
    [/^@/, () => other('override', 'function', 'Replace a command', [slot('line')], '@Override')],
    ...withTypes,
  ],
  c: [
    showNothing,
    ownToolkit,
    [/^int\s+main\s*\(\s*void\s*\)/, () => start('int ', 'main', 'void')],
    [/^#\s*define\s/, () => other('define', 'store', 'Give a value a name', [fixed('#define '), slot('name')], '#define MOST 10')],
    [/^\*\s*\w+\s*([-+*/%])=/, ([, sign = '+']) => other('change', 'store', sign === '+' ? 'Add to a value' : 'Change a value', [slot('name'), fixed(` ${sign}= `), slot('amount'), end], `*score ${sign}= 5;`)],
    jumps,
    typedefPlan,
    typedefName,
    [/^free\s*\(/, () => other('delete', 'store', 'Give the room back', [fixed('free('), slot('thing'), fixed(')'), end], 'free(numbers);')],
    [/^struct\s+(\w+)\s+\w+\s*;/, ([, type = 'Dog']) => other('empty', 'store', 'Make an empty box', [fixed(`struct ${type} `), slot('name'), end], `struct ${type} rex;`)],
    ...withTypes,
  ],
  cpp: [
    setsUp,
    madeFromPlan,
    showNothing,
    ownToolkit,
    [/^([A-Z]\w*)\s+\w+\s*\([^)]*\)\s*;/, ([, type = 'Dog']) => newThing([fixed(`${type} `), slot('name'), fixed('('), slot('inputs'), fixed(')'), end], `${type} rex("Rex");`)],
    [/^delete\s*(\[\s*\])?\s*\w/, ([, brackets]) => other('delete', 'store', 'Give the room back', [fixed(brackets ? 'delete[] ' : 'delete '), slot('thing'), end], `${brackets ? 'delete[]' : 'delete'} rex;`)],
    [/^cin\s*>>.*>>/, () => null],
    [new RegExp(`^(${TYPE})\\s*&\\s*\\w+\\s*=`), ([, type = 'int']) => other('reference', 'store', 'Give a box another name', [fixed(`${type}& `), slot('name'), fixed(' = '), slot('box'), end], `${type}& other = score;`)],
    [new RegExp(`^(${TYPE})\\s+\\w+\\s*\\{[^{}]+\\}\\s*;`), ([, type = 'int']) => (/^(class|struct|enum|namespace)\b/.test(type) ? undefined : other('store', 'store', 'Make a box for a value', [fixed(`${type} `), slot('name'), fixed('{'), slot('value'), fixed('}'), end], `${type} score{10};`))],
    jumps,
    group,
    typedefPlan,
    typedefName,
    [/^for\s*\(\s*((?:const\s+)?[\w:<>]+)\s*&\s*\w+\s*:/, ([, type = 'auto']) => other('each', 'repeat', 'Repeat for each thing', [fixed('for ('), fixed(`${type}& `), slot('item'), fixed(' : '), slot('list'), fixed(')'), brace], `for (${type}& num : nums) {`)],
    ...withTypes,
  ],
  csharp: [
    group,
    wraps('Main'),
    setsUp,
    promises,
    answersAtOnce,
    madeFromPlan,
    growsFrom('List'),
    looksUpIn('Dictionary'),
    [/^(\w+)\.Add\s*\(([^()]*)\)/, ([, , inputs = '']) => (split(inputs).length === 2 ? other('put', 'store', 'Add to a lookup table', [slot('table'), fixed('.Add('), slot('key'), fixed(', '), slot('value'), fixed(')'), end], 'ages.Add("Ana", 9);') : undefined)],
    [/^(\w+\?)\s+\w+\s*=(?!=)/, ([, type = 'int?']) => other('store', 'store', 'Make a box for a value', [fixed(`${type} `), slot('name'), fixed(' = '), slot('value'), end], `${type} score = 10;`)],
    listOf,
    [/^using\s+[\w.]+\s*;?$/, () => toolkit([fixed('using '), slot('toolkit'), end], 'using System;')],
    [/^((?:public\s+|private\s+)?static\s+(?:async\s+)?\w+\s+)Main\s*\(\s*([^)]*?)\s*\)/, ([, before = 'static void ', inside = '']) => start(before, 'Main', inside)],
    [/^((?:(?:public|private|protected|internal|static)\s+)*[\w<>?[\]]+)\s+\w+\s*(\{\s*get\b.*)$/, ([, type = 'public int', rest = '{ get; set; }']) => other('empty', 'store', 'Make an empty box', [fixed(`${type} `), slot('name'), fixed(` ${rest}`)], `${type} Age ${rest}`)],
    [/^(\w+)\s+\w+\s*=\s*(Convert\.To\w+)\s*\(\s*Console\.ReadLine/, ([, type = 'int', turn = 'Convert.ToInt32']) => other('ask-number', 'ask', 'Read a number', [fixed(`${type} `), slot('name'), fixed(' = '), fixed(`${turn}(`), fixed('Console.ReadLine()'), fixed(')'), end], `${type} age = ${turn}(Console.ReadLine());`)],
    ...withTypes,
  ],
  // SQL has its own way to read a program, in the sql folder.
  sql: [],
}

function makes(word: string, rest: Part[], example: string) {
  return command([fixed(`${word} `), slot('name'), fixed(' = '), ...rest], `${word} double = ${example}`)
}

function start(before: string, name: string, inside: string) {
  return other('main', 'function', 'Where the program starts', [fixed(before), fixed(`${name}(`), ...(inside ? [fixed(inside)] : []), fixed(')'), brace], `${before}${name}(${inside}) {`)
}

/** Left empty on purpose. Someone who’s still typing is probably about to fill them in. */
const leftEmpty: Known[] = [
  [/^(let|var)\s+[\w$]+$/, ([, word = 'let']) => other('empty', 'store', 'Make an empty box', [fixed(`${word} `), slot('name')], `${word} score`)],
  [/^return\s*;?$/, () => other('return', 'function', 'Leave the function', [fixed('return'), end], 'return')],
  [/^(?:print|console\.log|System\.out\.println|Console\.WriteLine)\s*\(\s*\)\s*;?$/, ([text]) => blankLine(text)],
  [/^((?:let|const|var)\s)?\s*[\w$.]+\s*=\s*(input|prompt)\s*\(\s*\)\s*;?$/, ([, word, ask = 'input']) => other('input', 'ask', 'Read an answer', [...(word ? [fixed(word)] : []), slot('name'), fixed(' = '), fixed(`${ask}()`), end], `${word ?? ''}name = ${ask}()`)],
]

/** The syntax without the language in front: `store` or `else-if`. */
export const kindOf = ({ id }: Shape) => id.replace(/^\w+:/, '')

/** `if x: return` or `case 1: return 5;`, with what’s inside on the same line. */
function withInside({ language, text }: Place, shape: Shape): Shape {
  const last = shape.parts.at(-1)
  if (!last || !('fixed' in last) || !/[{:]$/.test(last.fixed)) return shape
  const isClosed = last.fixed.endsWith('{') && withoutNote(text, language.comment).endsWith('}')
  const longer = { ...shape, id: `other:${kindOf(shape)}`, parts: [...shape.parts, slot('then'), ...(isClosed ? [fixed(' }')] : [])], example: `${shape.example} …${isClosed ? ' }' : ''}` }
  const { typed } = matchShape(longer, text, language.comment).parts[shape.parts.length]!
  return /[^\s})]/.test(typed) ? longer : shape
}

/** `if (x) return;`, with neither a brace nor a colon. */
function withoutBrace(place: Place): Shape | null {
  const { lines, index, text } = place
  const after = afterBrackets(text)
  if (!after || after.startsWith('{') || !/^(\}\s*)?(if|else\s+if|for|foreach|while)\b/.test(text)) return null
  const head = text.slice(0, text.length - after.length).trimEnd()
  const shape = shapeToDraw({ ...place, text: head, lines: lines.map((line, at) => (at === index ? head : line)) })
  return shape && { ...shape, id: `other:${kindOf(shape)}`, parts: [...shape.parts.slice(0, -1), slot('then')], example: shape.example.replace(/\s*\{$/, ' score = 0;') }
}

/** `greet("Ana")`, `fruits.sort()`, and anything else that runs a command and leaves it at that. */
function call({ language, text }: Place): Shape | null {
  const name = /^(?:std::)?([A-Za-z_$][\w$]*)(?:(?:\.|->|::)[\w$]+)*\s*\(/.exec(text)?.[1]
  if (!name || (language.keywords.has(name) && !/^(this|super|base|self)$/.test(name))) return null
  const after = afterBrackets(text)
  return after && after !== ';' ? null : other('call', 'function', 'Run a command', [slot('name'), fixed('('), slot('inputs'), fixed(')'), end], 'greet("Ana")')
}

/** `std::cout` is the same as `cout`, so it gets the same shape with its first name put back. */
function withFirstNames(place: Place): Shape | null | undefined {
  const { language, lines, index, text } = place
  if (language.id !== 'cpp' || plainName(text) === text) return undefined
  const shape = shapeToDraw({ ...place, text: plainName(text), lines: lines.map((line, at) => (at === index ? plainName(line) : line)) })
  if (!shape) return null
  const put = (code: string) => code.replace(/(?<![\w:"])(cout|cin|endl|string|vector|map|getline)\b/g, 'std::$1')
  return { ...shape, id: `other:${kindOf(shape)}`, parts: shape.parts.map((part) => ('fixed' in part ? { ...part, fixed: put(part.fixed) } : part)), example: put(shape.example) }
}

/** What a line of a program is, for its drawing. `null` when there’s nothing better than its meaning in words. */
export function shapeToDraw(place: Place): Shape | null {
  const { language, lines, index, text, isTyped } = place
  for (const [pattern, shape] of [...known[language.id], ...(isTyped ? [] : leftEmpty)]) {
    const found = pattern.exec(text)
    const made = found ? shape(found as unknown as Found, place) : undefined
    if (made !== undefined) return made && withInside(place, made)
  }
  const named = withFirstNames(place)
  if (named !== undefined) return named
  const taught = language.detectShape(lines, index)
  return taught ? withInside(place, taught) : (withoutBrace(place) ?? call(place))
}

/** A line that makes or fills a box, whatever goes in it. */
export function anyBox({ language, text }: Place): Shape | null {
  const isPython = language.id === 'python'
  const [, lead] = isPython ? [] : ((language.id === 'javascript' ? /^((?:const|let|var)\s+)[\w$]+\s*=(?!=)/ : new RegExp(`^(${TYPE}\\s+)\\w+\\s*=(?!=)`)).exec(text) ?? [])
  const [, plan] = isPython || language.id === 'javascript' ? [] : (new RegExp(`^(${TYPE}\\s+)\\w+\\s*;$`).exec(text) ?? [])
  if (plan) return other('empty', 'store', 'Make an empty box', [fixed(plan), slot('name'), end], `${plan}rex;`)
  // A row of rows isn’t one box.
  if (lead?.includes('[')) return null
  if (!lead && !/^[\w$.]+\s*=(?!=)/.test(text)) return null
  const parts = [slot('name'), fixed(' = '), slot('value'), ...(isPython ? [] : [end])]
  if (lead) return other('store', 'store', 'Make a box for a value', [fixed(lead), ...parts], `${lead}score = 10;`)
  return other(isPython ? 'store' : 'set', 'store', isPython ? 'Store a value' : 'Put a new value in', parts, 'score = 10')
}

const titles: Record<Concept, string> = {
  store: 'Store something',
  show: 'Show something',
  ask: 'Ask for something',
  decide: 'Choose what happens',
  repeat: 'Go round again',
  function: 'Work with commands',
  other: 'One more line',
}

/** `# Remember this`, for people and not for the computer. */
export const aNote = other('note', 'other', 'Leave a note', [slot('line')], '# Remember this')

/** A line that’s only told in words. */
export function wordsOnly(meaning: Meaning | undefined, text: string, isUnfinished: boolean): Shape {
  const concept = meaning?.concept ?? 'other'
  return other('line', concept, isUnfinished ? 'Not finished yet' : titles[concept], [slot('line')], text)
}
