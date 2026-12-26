import type { CallExpression } from './ast'
import type { Dialect } from './dialects'
import { formatWith, printf } from './format'
import { describeKind, ItemPlace, type Machine, typeRef } from './machine'
import {
  char,
  compare,
  convert,
  count,
  decimal,
  double,
  Entry,
  fixedPlaces,
  int,
  List,
  NOTHING,
  Num,
  type NumType,
  Pointer,
  Str,
  Table,
  toNumber,
  Tool,
  Trouble,
  type Val,
} from './values'

/** The parts of each language's own toolkit that work here. */
type Id = Dialect['id']
type Shared = (machine: Machine, args: Val[], node: CallExpression) => Val
type Raw = (machine: Machine, node: CallExpression) => Val
type Method = (machine: Machine, owner: Val, args: Val[], node: CallExpression) => Val
type Property = (machine: Machine, owner: Val) => Val
type ByKind<T> = Record<string, Record<string, T>>

// Exceptions

const PARENTS: Record<string, string> = {
  ArithmeticException: 'RuntimeException',
  IllegalArgumentException: 'RuntimeException',
  NumberFormatException: 'IllegalArgumentException',
  IndexOutOfBoundsException: 'RuntimeException',
  ArrayIndexOutOfBoundsException: 'IndexOutOfBoundsException',
  StringIndexOutOfBoundsException: 'IndexOutOfBoundsException',
  NullPointerException: 'RuntimeException',
  NegativeArraySizeException: 'RuntimeException',
  ConcurrentModificationException: 'RuntimeException',
  NoSuchElementException: 'RuntimeException',
  InputMismatchException: 'NoSuchElementException',
  IllegalStateException: 'RuntimeException',
  IllegalFormatConversionException: 'IllegalArgumentException',
  MissingFormatArgumentException: 'IllegalArgumentException',
  RuntimeException: 'Exception',
  FormatException: 'Exception',
  DivideByZeroException: 'ArithmeticException',
  IndexOutOfRangeException: 'Exception',
  ArgumentOutOfRangeException: 'ArgumentException',
  ArgumentException: 'Exception',
  InvalidOperationException: 'Exception',
  KeyNotFoundException: 'Exception',
  NullReferenceException: 'Exception',
  OverflowException: 'ArithmeticException',
  runtime_error: 'exception',
  logic_error: 'exception',
  invalid_argument: 'logic_error',
  out_of_range: 'logic_error',
}

export const isTroubleName = (name: string) => name === 'Exception' || name === 'exception' || name in PARENTS

/** Whether `catch (wanted e)` catches one called `name`. */
export function troubleMatches(name: string, wanted: string): boolean {
  for (let current: string | undefined = name; current; current = PARENTS[current]) if (current === wanted) return true
  return wanted === 'Exception' && name.endsWith('Exception')
}

// Small helpers

const text = (value: string) => new Str(value)
const list = (value: Val) => value as List
const table = (value: Val) => value as Table
const said = (value: Val) => (value as Str).text
const show = (machine: Machine, value: string): Val => {
  machine.recorder.write(value)
  return NOTHING
}

function number(machine: Machine, value: Val | undefined): number {
  if (value instanceof Num) return toNumber(value)
  return machine.stopWith('This needs a number', `It was given ${value === undefined ? 'nothing' : describeKind(value)}.`)
}

function parseWhole(machine: Machine, value: Val | undefined, type: NumType = 'int'): Val {
  const isJava = machine.dialect.id === 'java'
  const from = value instanceof Str ? value.text : machine.text(value ?? null)
  const cleaned = isJava ? from : from.trim()
  if (!/^[-+]?\d+$/.test(cleaned)) return notNumber(machine, from, 'a whole number')
  return convert(new Num('long', BigInt(cleaned)), type, machine.dialect)
}

function parseDecimal(machine: Machine, value: Val | undefined): Val {
  const from = value instanceof Str ? value.text : machine.text(value ?? null)
  if (!/^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(from)) return notNumber(machine, from, 'a number')
  return double(Number(from))
}

function notNumber(machine: Machine, from: string, needs: string): never {
  const isJava = machine.dialect.id === 'java'
  const message = isJava ? (from ? `For input string: "${from}"` : needs === 'a number' ? 'empty String' : 'For input string: ""') : `The input string '${from}' was not in a correct format.`
  return machine.fault(isJava ? 'NumberFormatException' : 'FormatException', message, `“${from}” can’t be turned into ${needs}`, 'Only digits work, like "42". Check what was typed or stored.')
}

/** Adds up digits from the start of the text, as C's atoi does. */
const leading = (from: string, pattern: RegExp) => Number(pattern.exec(from.trim())?.[0] ?? 0)

function cut(machine: Machine, from: string, start: number, end: number): Str {
  if (start < 0 || end > from.length || start > end) {
    const message = machine.dialect.id === 'java' ? `begin ${start}, end ${end}, length ${from.length}` : 'Index and length must refer to a location within the string. (Parameter \'length\')'
    machine.fault(machine.dialect.id === 'java' ? 'StringIndexOutOfBoundsException' : 'ArgumentOutOfRangeException', message, 'That part of the text doesn’t exist', `The text has ${from.length} letters, and this asks for ${start} to ${end}.`)
  }
  return text(from.slice(start, end))
}

const changed = (value: List) => {
  value.changes++
  return value
}

function removeAt(machine: Machine, owner: List, index: number): Val {
  if (index < 0 || index >= owner.items.length) return machine.badIndex(index, owner.items.length, 'list')
  return changed(owner).items.splice(index, 1)[0]!
}

function insertAt(machine: Machine, owner: List, index: number, value: Val): Val {
  if (index < 0 || index > owner.items.length) return machine.badIndex(index, owner.items.length, 'list')
  changed(owner).items.splice(index, 0, machine.store(value, owner.element))
  return NOTHING
}

function sortItems(items: Val[]) {
  return items.sort((a, b) => compare(a, b) || 0)
}

function indexOf(machine: Machine, owner: List, value: Val) {
  const wanted = value instanceof Num && owner.element && !owner.element.dims ? machine.store(value, owner.element) : value
  return owner.items.findIndex((item) => machine.equals(item, wanted))
}

/** Math functions that only take and give decimals. */
const decimals = (names: Record<string, (x: number, y: number) => number>, prefix = ''): Record<string, Shared> =>
  Object.fromEntries(Object.entries(names).map(([name, work]) => [`${prefix}${name}`, (machine, [x, y]) => double(work(number(machine, x), y === undefined ? 0 : number(machine, y)))]))

/** max, min and abs keep the type they're given. */
const picking = (prefix: string, max: string, min: string, abs: string): Record<string, Shared> => ({
  [`${prefix}${max}`]: (machine, [a, b]) => bigger(machine, a!, b!, 1),
  [`${prefix}${min}`]: (machine, [a, b]) => bigger(machine, a!, b!, -1),
  [`${prefix}${abs}`]: (machine, [a]) => (compare(a!, int(0)) < 0 ? machine.operate('*', a!, int(-1), noNode) : a!),
})
const noNode = { loc: { start: { line: 0 }, end: { line: 0 } } } as CallExpression

function bigger(machine: Machine, a: Val, b: Val, direction: number): Val {
  const winner = compare(a, b) * direction >= 0 ? a : b
  // max(1, 2.5) works in decimals.
  return a instanceof Num && b instanceof Num && a.type !== b.type ? machine.operate('+', winner, machine.operate('*', winner === a ? b : a, int(0), noNode), noNode) : winner
}

const pow = (x: number, y: number) => x ** y
const sharedMath = { sqrt: Math.sqrt, pow, floor: Math.floor, ceil: Math.ceil, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log, log10: Math.log10, exp: Math.exp, cbrt: Math.cbrt }
const awayFromZero = (x: number) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5)
const toEven = (x: number) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x))

const between = (machine: Machine, from: number, to: number) => int(from + Math.floor(machine.random() * (to - from)))

function bounds(machine: Machine, from: number, to: number) {
  if (from >= to) machine.fault(machine.dialect.id === 'java' ? 'IllegalArgumentException' : 'ArgumentOutOfRangeException', 'bound must be positive', 'There are no numbers to pick from', `This asks for a number from ${from} up to, but not including, ${to}.`)
  return between(machine, from, to)
}

// Letters

const letterTests = { digit: /\d/, letter: /\p{L}/u, upper: /\p{Lu}/u, lower: /\p{Ll}/u, space: /\s/ }
const letterOf = (value: Val | undefined) => String.fromCharCode(Number((value as Num).value))
const testLetter = (test: RegExp, asNumber = false): Shared => (_machine, [value]) => (asNumber ? int(Number(test.test(letterOf(value)))) : test.test(letterOf(value)))
const changeLetter = (how: 'toUpperCase' | 'toLowerCase', type: NumType): Shared => (_machine, [value]) => new Num(type, letterOf(value)[how]().charCodeAt(0))

const cLetters: Record<string, Shared> = {
  toupper: changeLetter('toUpperCase', 'int'),
  tolower: changeLetter('toLowerCase', 'int'),
  isdigit: testLetter(letterTests.digit, true),
  isalpha: testLetter(letterTests.letter, true),
  isupper: testLetter(letterTests.upper, true),
  islower: testLetter(letterTests.lower, true),
  isspace: testLetter(letterTests.space, true),
}

// C text, kept as letters in an array

function letters(machine: Machine, value: Val | undefined): string {
  if (value instanceof Str) return value.text
  const found = value === undefined ? null : machine.charsAt(value)
  return found ?? machine.stopWith('This needs text', `It was given ${value === undefined ? 'nothing' : describeKind(value)}.`)
}

function putLetters(machine: Machine, target: Val, from: string) {
  const start = target instanceof Pointer ? target.place : new ItemPlace(machine, target as List, 0)
  if (!(start instanceof ItemPlace)) return machine.stopWith('There’s no room for text here', 'Make the box with room for letters first, like char name[20];')
  const room = start.list.items.length - start.index
  if (from.length + 1 > room) return machine.stopWith('This text doesn’t fit', `There’s room for ${room - 1} letters and the zero that ends them, but the text has ${from.length}. C would write over whatever is next in memory.`)
  ;[...from, '\0'].forEach((letter, index) => start.moved(index).set(char(letter)))
  return target
}

function scanf(machine: Machine, args: Val[], node: CallExpression): Val {
  const [format, ...targets] = args
  let used = 0
  for (const [spec, skipped, letter] of letters(machine, format).matchAll(/%(\*?)\d*(?:l|h){0,2}([a-z])|\s+|[^%\s]/g)) {
    if (!letter) {
      if (/\s/.test(spec)) machine.skipSpaces()
      continue
    }
    const target = skipped ? null : targets[used++]
    if (target === undefined) machine.stopWith(`Nothing was given for ${spec}`, 'Each % in the text needs a box after the comma to put the answer in.')
    if (target && !(target instanceof Pointer) && !(target instanceof List)) {
      const written = node.arguments[used]!
      const name = written.type === 'Identifier' ? written.name : 'the box'
      machine.stopWith(`scanf needs to know where ${name} is`, `Put & in front, so it can fill the box: &${name}.`)
    }
    if (letter === 's') {
      const word = machine.readWord()
      if (target) putLetters(machine, target, word)
      continue
    }
    if (letter === 'c') {
      const read = machine.readLetter()
      if (target instanceof Pointer) target.place.set(char(read))
      continue
    }
    const value = machine.readNumber(letter === 'd' || letter === 'i' || letter === 'u')
    if (!(target instanceof Pointer)) continue
    const type = target.place.type?.name
    const isDecimalBox = type === 'double' || type === 'float'
    if (isDecimalBox !== (value.type === 'double')) machine.stopWith(`${spec} doesn’t match this box`, isDecimalBox ? 'Use %f for a float, or %lf for a double.' : 'Use %d for a whole number.')
    if (type === 'double' && !spec.includes('l')) machine.stopWith('A double needs %lf here', 'With scanf, %f is only for float. printf is happy with %f for both.')
    if (type === 'float' && spec.includes('l')) machine.stopWith('A float needs %f here', 'With scanf, %lf is only for double.')
    target.place.set(machine.store(value, target.place.type))
  }
  return int(used)
}

const cText: Record<string, Shared> = {
  strlen: (machine, [value]) => new Num('ulong', BigInt(letters(machine, value).length)),
  strcmp: (machine, [a, b]) => {
    const [left, right] = [letters(machine, a), letters(machine, b)]
    return int(left < right ? -1 : left > right ? 1 : 0)
  },
  strcpy: (machine, [to, from]) => putLetters(machine, to!, letters(machine, from)),
  strcat: (machine, [to, from]) => putLetters(machine, to!, letters(machine, to) + letters(machine, from)),
  atoi: (machine, [value]) => int(leading(letters(machine, value), /^[-+]?\d+/)),
}

const cShow: Record<string, Shared> = {
  printf: (machine, [format, ...args]) => {
    const shown = printf(machine, letters(machine, format), args.map((arg) => (arg instanceof Str && machine.dialect.id === 'cpp' && !arg.isLiteral ? noText(machine) : arg)))
    machine.recorder.write(shown)
    return int(shown.length)
  },
  puts: (machine, [value]) => show(machine, `${letters(machine, value)}\n`),
  putchar: (machine, [value]) => show(machine, letterOf(value)),
  scanf,
  getchar: (machine) => new Num('int', machine.readLetter().charCodeAt(0)),
}
const noText = (machine: Machine): never => machine.stopWith('printf can’t show a C++ string', 'Add .c_str() after its name, or use cout instead.')

const cRandom: Record<string, Shared> = {
  rand: (machine) => int(Math.floor(machine.random() * 2147483647)),
  srand: () => NOTHING,
  time: (machine) => new Num('long', BigInt(1_700_000_000 + (machine.seed % 100_000))),
  exit: (machine) => machine.exit(),
}

// Java and C# text

const inWords: Method = (machine, owner) => text(machine.text(owner))

const textMethods: Record<string, Method> = {
  equals: (machine, owner, [other]) => machine.equals(owner, other!),
  indexOf: (machine, owner, [part, from]) => int(said(owner).indexOf(machine.text(part!), from ? number(machine, from) : 0)),
  lastIndexOf: (machine, owner, [part]) => int(said(owner).lastIndexOf(machine.text(part!))),
  contains: (machine, owner, [part]) => said(owner).includes(machine.text(part!)),
  toUpperCase: (_machine, owner) => text(said(owner).toUpperCase()),
  toLowerCase: (_machine, owner) => text(said(owner).toLowerCase()),
  trim: (_machine, owner) => text(said(owner).trim()),
  replace: (machine, owner, [from, to]) => text(said(owner).split(machine.text(from!)).join(machine.text(to!))),
  startsWith: (machine, owner, [part]) => said(owner).startsWith(machine.text(part!)),
  endsWith: (machine, owner, [part]) => said(owner).endsWith(machine.text(part!)),
  toCharArray: (_machine, owner) => new List('array', [...said(owner)].map(char), typeRef('char')),
  toString: ((_machine, owner) => owner) as Method,
}

/** The same methods under C#'s capital-letter names. */
const capital = (names: string[]) => Object.fromEntries(names.map((name) => [name[0]!.toUpperCase() + name.slice(1), textMethods[name]!]))

const javaText: Record<string, Method> = {
  ...textMethods,
  length: (_machine, owner) => int(said(owner).length),
  charAt: (machine, owner, [at]) => {
    const [from, index] = [said(owner), number(machine, at)]
    return index >= 0 && index < from.length ? char(from[index]!) : machine.badIndex(index, from.length, 'text')
  },
  substring: (machine, owner, [start, end]) => cut(machine, said(owner), number(machine, start), end ? number(machine, end) : said(owner).length),
  equalsIgnoreCase: (machine, owner, [other]) => said(owner).toLowerCase() === machine.text(other!).toLowerCase(),
  isEmpty: (_machine, owner) => said(owner) === '',
  isBlank: (_machine, owner) => said(owner).trim() === '',
  strip: textMethods.trim!,
  split: (machine, owner, [by]) => {
    const separator = machine.text(by!)
    const parts = separator === '' ? [...said(owner)] : said(owner).split(/^\\s\+?$/.test(separator) ? /\s+/ : /[\\[\]().*+?|^$]/.test(separator) ? new RegExp(separator) : separator)
    while (parts.length > 1 && parts.at(-1) === '') parts.pop()
    return new List('array', parts.map(text), typeRef('String'))
  },
  compareTo: (machine, owner, [other]) => {
    const [a, b] = [said(owner), machine.text(other!)]
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return int(a.charCodeAt(i) - b.charCodeAt(i))
    return int(a.length - b.length)
  },
  repeat: (machine, owner, [times]) => text(said(owner).repeat(Math.max(0, number(machine, times)))),
  concat: (machine, owner, [other]) => text(said(owner) + machine.text(other!)),
  formatted: (machine, owner, args) => text(printf(machine, said(owner), args)),
}

const sharpText: Record<string, Method> = {
  ...capital(['indexOf', 'lastIndexOf', 'contains', 'trim', 'replace', 'startsWith', 'endsWith', 'toCharArray', 'toString', 'equals']),
  ToUpper: textMethods.toUpperCase!,
  ToLower: textMethods.toLowerCase!,
  Substring: (machine, owner, [start, length]) => {
    const from = number(machine, start)
    return cut(machine, said(owner), from, length ? from + number(machine, length) : said(owner).length)
  },
  Split: (machine, owner, [by]) => new List('array', said(owner).split(by ? machine.text(by) : /\s/).map(text), typeRef('string')),
  CompareTo: (machine, owner, [other]) => int(Math.sign(said(owner).localeCompare(machine.text(other!), 'en'))),
  PadLeft: (machine, owner, [width, letter]) => text(said(owner).padStart(number(machine, width), letter ? machine.text(letter) : ' ')),
  PadRight: (machine, owner, [width, letter]) => text(said(owner).padEnd(number(machine, width), letter ? machine.text(letter) : ' ')),
  Insert: (machine, owner, [at, part]) => text(said(owner).slice(0, number(machine, at)) + machine.text(part!) + said(owner).slice(number(machine, at))),
  Remove: (machine, owner, [at, length]) => text(said(owner).slice(0, number(machine, at)) + (length ? said(owner).slice(number(machine, at) + number(machine, length)) : '')),
}

/** C++ text can be changed in place, so these need the box it's in. */
const changeText = (work: (machine: Machine, from: string, args: Val[]) => string): Method => (machine, owner, args, node) => {
  if (node.callee.type === 'MemberExpression') machine.placeOf(node.callee.object).set(text(work(machine, said(owner), args)))
  return NOTHING
}
const NOT_FOUND = new Num('ulong', 18446744073709551615n)

const plusText: Record<string, Method> = {
  length: (machine, owner) => count(machine.dialect, said(owner).length),
  size: (machine, owner) => count(machine.dialect, said(owner).length),
  empty: (_machine, owner) => said(owner) === '',
  at: (machine, owner, [at]) => letterAt(machine, said(owner), number(machine, at)),
  front: (machine, owner) => letterAt(machine, said(owner), 0),
  back: (machine, owner) => letterAt(machine, said(owner), said(owner).length - 1),
  substr: (machine, owner, [start, length]) => {
    const from = start ? number(machine, start) : 0
    if (from > said(owner).length) outOfRange(machine, `basic_string::substr: __pos (which is ${from}) > this->size() (which is ${said(owner).length})`)
    return text(said(owner).slice(from, length ? from + number(machine, length) : undefined))
  },
  find: (machine, owner, [part]) => {
    const at = said(owner).indexOf(machine.text(part!))
    return at < 0 ? NOT_FOUND : count(machine.dialect, at)
  },
  compare: (machine, owner, [other]) => int(compare(owner, text(machine.text(other!)))),
  c_str: (_machine, owner) => new Str(said(owner), true),
  append: changeText((machine, from, [part]) => from + machine.text(part!)),
  push_back: changeText((machine, from, [part]) => from + machine.text(part!)),
  pop_back: changeText((_machine, from) => from.slice(0, -1)),
  clear: changeText(() => ''),
}

function letterAt(machine: Machine, from: string, index: number) {
  if (index < 0 || index >= from.length) outOfRange(machine, `basic_string::at: __n (which is ${index}) >= this->size() (which is ${from.length})`)
  return char(from[index]!)
}

/** What C++ throws from .at() and friends, which a program can catch. */
function outOfRange(machine: Machine, message: string): never {
  return machine.throwing('out_of_range', message, 'There’s nothing at that position', 'Counting starts at 0, so the last one is at the size minus 1.')
}

// Lists

const javaList: Record<string, Method> = {
  add: (machine, owner, [first, second]) => {
    if (second !== undefined) return insertAt(machine, list(owner), number(machine, first), second)
    changed(list(owner)).items.push(machine.store(first!, list(owner).element))
    return true
  },
  addAll: (machine, owner, [others]) => {
    changed(list(owner)).items.push(...list(others!).items.map((item) => machine.store(item, list(owner).element)))
    return true
  },
  get: (machine, owner, [at]) => new ItemPlace(machine, list(owner), number(machine, at)).get(),
  set: (machine, owner, [at, value]) => {
    const place = new ItemPlace(machine, list(owner), number(machine, at))
    const old = place.get()
    place.set(machine.store(value!, list(owner).element))
    return old
  },
  remove: (machine, owner, [what], node) => {
    if (what instanceof Num && what.type === 'int' && !machine.isBoxed(node.arguments[0])) return removeAt(machine, list(owner), number(machine, what))
    const at = indexOf(machine, list(owner), what!)
    if (at >= 0) removeAt(machine, list(owner), at)
    return at >= 0
  },
  size: (_machine, owner) => int(list(owner).items.length),
  isEmpty: (_machine, owner) => list(owner).items.length === 0,
  contains: (machine, owner, [value]) => indexOf(machine, list(owner), value!) >= 0,
  indexOf: (machine, owner, [value]) => int(indexOf(machine, list(owner), value!)),
  clear: (_machine, owner) => {
    changed(list(owner)).items = []
    return NOTHING
  },
  getFirst: (machine, owner) => new ItemPlace(machine, list(owner), 0).get(),
  getLast: (machine, owner) => new ItemPlace(machine, list(owner), list(owner).items.length - 1).get(),
  toString: inWords,
}

const total = (machine: Machine, owner: Val) => list(owner).items.reduce((sum, item) => machine.operate('+', sum, item, noNode), int(0) as Val)
const notEmpty = (machine: Machine, owner: Val) => {
  if (!list(owner).items.length) machine.fault('InvalidOperationException', 'Sequence contains no elements', 'The list is empty', 'There’s nothing in it to look at yet.')
  return list(owner).items
}
const sharpBoth: Record<string, Method> = {
  Contains: javaList.contains!,
  Sum: total,
  Max: (machine, owner) => sortItems([...notEmpty(machine, owner)]).at(-1)!,
  Min: (machine, owner) => sortItems([...notEmpty(machine, owner)])[0]!,
  Average: (machine, owner) => {
    notEmpty(machine, owner)
    return double(number(machine, total(machine, owner)) / list(owner).items.length)
  },
  First: (machine, owner) => notEmpty(machine, owner)[0]!,
  Last: (machine, owner) => notEmpty(machine, owner).at(-1)!,
  Count: (_machine, owner) => int(list(owner).items.length),
  ToArray: (_machine, owner) => new List('array', [...list(owner).items], list(owner).element),
  ToList: (_machine, owner) => new List('list', [...list(owner).items], list(owner).element),
}

const sharpList: Record<string, Method> = {
  ...sharpBoth,
  Add: (machine, owner, [value]) => {
    changed(list(owner)).items.push(machine.store(value!, list(owner).element))
    return NOTHING
  },
  AddRange: (machine, owner, args, node) => {
    javaList.addAll!(machine, owner, args, node)
    return NOTHING
  },
  Remove: (machine, owner, [value]) => {
    const at = indexOf(machine, list(owner), value!)
    if (at >= 0) removeAt(machine, list(owner), at)
    return at >= 0
  },
  RemoveAt: (machine, owner, [at]) => {
    removeAt(machine, list(owner), number(machine, at))
    return NOTHING
  },
  Insert: (machine, owner, [at, value]) => insertAt(machine, list(owner), number(machine, at), value!),
  IndexOf: javaList.indexOf!,
  Clear: javaList.clear!,
  Sort: (_machine, owner) => {
    sortItems(changed(list(owner)).items)
    return NOTHING
  },
  Reverse: (_machine, owner) => {
    changed(list(owner)).items.reverse()
    return NOTHING
  },
}

const plusList: Record<string, Method> = {
  push_back: sharpList.Add!,
  pop_back: (machine, owner) => {
    if (!list(owner).items.length) machine.stopWith('The list is already empty', 'There’s nothing left for pop_back to take out.')
    changed(list(owner)).items.pop()
    return NOTHING
  },
  size: (machine, owner) => count(machine.dialect, list(owner).items.length),
  empty: javaList.isEmpty!,
  clear: javaList.clear!,
  front: (machine, owner) => new ItemPlace(machine, list(owner), 0).get(),
  back: (machine, owner) => new ItemPlace(machine, list(owner), list(owner).items.length - 1).get(),
  at: (machine, owner, [at]) => {
    const [index, { length }] = [number(machine, at), list(owner).items]
    if (index < 0 || index >= length) outOfRange(machine, `vector::_M_range_check: __n (which is ${index}) >= this->size() (which is ${length})`)
    return list(owner).items[index]!
  },
  begin: (machine, owner) => new Pointer(new ItemPlace(machine, list(owner), 0)),
  end: (machine, owner) => new Pointer(new ItemPlace(machine, list(owner), list(owner).items.length)),
  erase: (machine, owner, [at]) => {
    removeAt(machine, list(owner), spot(machine, at).index)
    return at!
  },
  insert: (machine, owner, [at, value]) => {
    insertAt(machine, list(owner), spot(machine, at).index, value!)
    return at!
  },
  resize: (machine, owner, [size]) => {
    const { items, element } = changed(list(owner))
    items.length = Math.min(items.length, number(machine, size))
    while (items.length < number(machine, size)) items.push(machine.blank(element ?? typeRef('int'), true))
    return NOTHING
  },
}

function spot(machine: Machine, value: Val | undefined): ItemPlace {
  if (value instanceof Pointer && value.place instanceof ItemPlace) return value.place
  return machine.stopWith('This needs a place in a list', 'Use .begin() or .end(), like nums.begin() + 1.')
}

/** Runs `work` on the part of a list between two places, as sort(v.begin(), v.end()) does. */
const onRange = (work: (items: Val[]) => Val[]): Shared => (machine, [from, to]): Val => {
  const [start, end] = [spot(machine, from), spot(machine, to)]
  start.list.items.splice(start.index, end.index - start.index, ...work(start.list.items.slice(start.index, end.index)))
  return NOTHING
}

// Lookup tables

const tableMethods = {
  put: ((machine: Machine, owner: Val, [key, value]: Val[]): Val => {
    const map = table(owner)
    const name = machine.store(key!, map.types[0] ?? null)
    const old = map.get(name)
    map.set(name, machine.store(value!, map.types[1] ?? null))
    return old ?? null
  }) as Method,
  has: ((machine, owner, [key]) => table(owner).get(machine.store(key!, table(owner).types[0] ?? null)) !== undefined) as Method,
  remove: ((machine, owner, [key]) => table(owner).delete(machine.store(key!, table(owner).types[0] ?? null))) as Method,
  size: ((machine, owner) => count(machine.dialect, table(owner).entries.size)) as Method,
  isEmpty: ((_machine, owner) => table(owner).entries.size === 0) as Method,
  clear: ((_machine, owner) => {
    table(owner).entries.clear()
    table(owner).changes++
    return NOTHING
  }) as Method,
}
const keysOf = (owner: Val) => new List('list', table(owner).list().map(([key]) => key), table(owner).types[0] ?? null)
const valuesOf = (owner: Val) => new List('list', table(owner).list().map(([, value]) => value), table(owner).types[1] ?? null)

const javaTable: Record<string, Method> = {
  put: tableMethods.put,
  putIfAbsent: (machine, owner, args, node) => (tableMethods.has(machine, owner, args, node) ? table(owner).get(args[0]!)! : tableMethods.put(machine, owner, args, node)),
  get: (_machine, owner, [key]) => table(owner).get(key!) ?? null,
  getOrDefault: (machine, owner, [key, other]) => table(owner).get(key!) ?? machine.store(other!, table(owner).types[1] ?? null),
  containsKey: tableMethods.has,
  containsValue: (machine, owner, [value]) => table(owner).list().some(([, item]) => machine.equals(item, value!)),
  remove: (machine, owner, args, node) => {
    const old = table(owner).get(args[0]!) ?? null
    tableMethods.remove(machine, owner, args, node)
    return old
  },
  size: tableMethods.size,
  isEmpty: tableMethods.isEmpty,
  clear: tableMethods.clear,
  keySet: (_machine, owner) => keysOf(owner),
  values: (_machine, owner) => valuesOf(owner),
  entrySet: (_machine, owner) => new List('list', table(owner).list().map(([key]) => new Entry(key, table(owner))), null),
  toString: inWords,
}

const sharpTable: Record<string, Method> = {
  Add: (machine, owner, args, node) => {
    if (tableMethods.has(machine, owner, args, node)) {
      machine.fault('ArgumentException', `An item with the same key has already been added. Key: ${machine.text(args[0]!)}`, `${machine.text(args[0]!)} is already in the lookup table`, 'Add only works for something new. Use [ ] = to change what’s there.')
    }
    tableMethods.put(machine, owner, args, node)
    return NOTHING
  },
  ContainsKey: tableMethods.has,
  ContainsValue: javaTable.containsValue!,
  Remove: tableMethods.remove,
  Clear: tableMethods.clear,
}

const plusTable: Record<string, Method> = {
  count: (machine, owner, args, node) => count(machine.dialect, Number(tableMethods.has(machine, owner, args, node))),
  contains: tableMethods.has,
  size: tableMethods.size,
  empty: tableMethods.isEmpty,
  clear: tableMethods.clear,
  erase: (machine, owner, args, node) => count(machine.dialect, Number(tableMethods.remove(machine, owner, args, node))),
  at: (machine, owner, [key]) => table(owner).get(machine.store(key!, table(owner).types[0] ?? null)) ?? machine.throwing('out_of_range', 'map::at', 'That isn’t in the lookup table', 'Test for it first with count( ).'),
}

const entryPart = (part: 'key' | 'value'): Property => (_machine, owner) => (owner as Entry)[part]
const troubleMessage = (_machine: Machine, owner: Val) => text((owner as Trouble).message)

// Everything, by language

const scannerMethods: Record<string, Method> = {
  nextInt: (machine) => machine.readNumber(true),
  nextLong: (machine) => convert(machine.readNumber(true), 'long', machine.dialect),
  nextDouble: (machine) => machine.readNumber(false),
  next: (machine) => text(machine.readWord()),
  nextLine: (machine) => text(machine.readLine()),
  nextBoolean: (machine) => machine.readWord().toLowerCase() === 'true',
  close: () => NOTHING,
}

const toText: Method = (machine, owner, [format]) => text(format instanceof Str ? formatWith(machine, owner, format.text) : machine.text(owner))
const numberMethods: Record<string, Method> = { ToString: toText, Equals: (machine, owner, [other]) => machine.equals(owner, other!), CompareTo: (_machine, owner, [other]) => int(compare(owner, other!)) }

export const methods: Record<Id, ByKind<Method>> = {
  java: {
    text: javaText,
    list: javaList,
    table: javaTable,
    entry: { getKey: entryPart('key'), getValue: entryPart('value') },
    trouble: { getMessage: troubleMessage, toString: inWords, printStackTrace: (machine, owner) => show(machine, `${machine.text(owner)}\n`) },
    scanner: scannerMethods,
    random: {
      nextInt: (machine, _owner, [a, b]) => (a === undefined ? int(Math.floor((machine.random() - 0.5) * 4294967296)) : b === undefined ? bounds(machine, 0, number(machine, a)) : bounds(machine, number(machine, a), number(machine, b))),
      nextDouble: (machine) => double(machine.random()),
      nextBoolean: (machine) => machine.random() < 0.5,
    },
    number: { equals: (machine, owner, [other]) => machine.equals(owner, other!), intValue: (machine, owner) => convert(owner as Num, 'int', machine.dialect), doubleValue: (_machine, owner) => double(toNumber(owner as Num)) },
  },
  c: {},
  cpp: { text: plusText, list: plusList, table: plusTable, trouble: { what: troubleMessage }, cin: { ignore: (machine) => (machine.skipLine(), NOTHING) } },
  csharp: {
    text: sharpText,
    list: sharpList,
    array: sharpBoth,
    table: sharpTable,
    trouble: { ToString: troubleMessage },
    random: {
      Next: (machine, _owner, [a, b]) => (a === undefined ? between(machine, 0, 2147483647) : b === undefined ? bounds(machine, 0, number(machine, a)) : bounds(machine, number(machine, a), number(machine, b))),
      NextDouble: (machine) => double(machine.random()),
    },
    number: numberMethods,
  },
}

const listLength: Property = (_machine, owner) => int(list(owner).items.length)

export const properties: Record<Id, ByKind<Property>> = {
  java: { array: { length: listLength } },
  c: {},
  cpp: { entry: { first: entryPart('key'), second: entryPart('value') } },
  csharp: {
    text: { Length: (_machine, owner) => int(said(owner).length) },
    array: { Length: listLength },
    list: { Count: listLength },
    table: { Count: (_machine, owner) => int(table(owner).entries.size), Keys: (_machine, owner) => keysOf(owner), Values: (_machine, owner) => valuesOf(owner) },
    entry: { Key: entryPart('key'), Value: entryPart('value') },
    trouble: { Message: troubleMessage },
  },
}

export const constants: Record<Id, Record<string, Val>> = {
  java: {},
  c: { RAND_MAX: int(2147483647), INT_MAX: int(2147483647), INT_MIN: int(-2147483648), stdin: new Tool('stdin'), stdout: new Tool('stdout') },
  cpp: {
    RAND_MAX: int(2147483647), INT_MAX: int(2147483647), INT_MIN: int(-2147483648), cout: new Tool('cout'), cerr: new Tool('cerr'), cin: new Tool('cin'), endl: new Tool('endl'), fixed: new Tool('fixed'),
  },
  csharp: {},
}

export const functions: Record<Id, Record<string, Shared>> = {
  java: {},
  csharp: {},
  c: { ...cShow, ...cText, ...cLetters, ...cRandom, ...decimals({ ...sharedMath, fabs: Math.abs, round: awayFromZero }), abs: (machine, [value]) => int(Math.abs(number(machine, value))) },
  cpp: {
    ...cShow,
    ...cText,
    ...cLetters,
    ...cRandom,
    ...decimals({ ...sharedMath, fabs: Math.abs, round: awayFromZero }),
    ...picking('', 'max', 'min', 'abs'),
    to_string: (machine, [value]) => text(value instanceof Num && (value.type === 'double' || value.type === 'float') ? fixedPlaces(value, 6, machine.dialect) : machine.text(typeof value === 'boolean' ? int(Number(value)) : value instanceof Num && value.type === 'char' ? convert(value, 'int', machine.dialect) : value!)),
    stoi: (machine, [value]) => (/^\s*[-+]?\d/.test(machine.text(value!)) ? int(leading(machine.text(value!), /^[-+]?\d+/)) : machine.throwing('invalid_argument', 'stoi', `“${machine.text(value!)}” can’t be turned into a whole number`, 'stoi only understands digits, like "42".')),
    stod: (machine, [value]) => (/^\s*[-+]?[\d.]/.test(machine.text(value!)) ? double(leading(machine.text(value!), /^[-+]?[\d.]+/)) : machine.throwing('invalid_argument', 'stod', `“${machine.text(value!)}” can’t be turned into a number`, 'stod only understands numbers, like "4.2".')),
    setprecision: (machine, [value]) => new Tool('setprecision', number(machine, value)),
    setw: (machine, [value]) => new Tool('setw', number(machine, value)),
    sort: onRange(sortItems),
    reverse: onRange((items) => items.reverse()),
  },
}

/** These change the boxes they're given, so they need the code, not just the values. */
export const rawFunctions: Record<Id, Record<string, Raw>> = {
  java: {},
  csharp: {},
  c: {
    fgets: (machine, node) => {
      const [target, size] = machine.values(node.arguments.slice(0, 2))
      return putLetters(machine, target!, `${machine.readLine()}\n`.slice(0, number(machine, size) - 1))
    },
  },
  cpp: {
    getline: (machine, node) => {
      machine.placeOf(node.arguments[1]!).set(text(machine.readLine()))
      return NOTHING
    },
    swap: (machine, node) => {
      const [a, b] = [machine.placeOf(node.arguments[0]!), machine.placeOf(node.arguments[1]!)]
      const kept = a.get()
      a.set(b.get())
      b.set(kept)
      return NOTHING
    },
  },
}

const joinItems = (machine: Machine, [by, ...parts]: Val[]) => {
  const items = parts.length === 1 && parts[0] instanceof List ? parts[0].items : parts
  return text(items.map((item) => machine.text(item)).join(machine.text(by!)))
}

const writeLine = (end: string): Shared => (machine, [first, ...rest]) => {
  if (first === undefined) return show(machine, end)
  if (first instanceof List && first.element?.name === 'char') return show(machine, first.items.map((item) => machine.text(item)).join('') + end)
  if (!rest.length || !(first instanceof Str)) return show(machine, machine.text(first) + end)
  return show(machine, compose(machine, first.text, rest) + end)
}

/** C#'s "{0} and {1:F2}". */
const compose = (machine: Machine, format: string, args: Val[]) =>
  format.replace(/\{(\d+)(?:,(-?\d+))?(?::([^}]+))?\}/g, (_all, index: string, align: string | undefined, spec: string | undefined) => {
    const value = args[Number(index)]
    if (value === undefined) return machine.fault('FormatException', 'Index (zero based) must be greater than or equal to zero and less than the size of the argument list.', `Nothing was given for {${index}}`, 'The numbers in { } count the values after the text, starting at 0.')
    const shown = formatWith(machine, value, spec ?? '')
    return align?.startsWith('-') ? shown.padEnd(-Number(align)) : shown.padStart(Number(align ?? 0))
  })

const javaShow = (end: string): Shared => (machine, [value]) => {
  if (value instanceof List && value.kind === 'array' && value.element?.name === 'char' && !value.element.dims) return show(machine, value.items.map((item) => machine.text(item)).join('') + end)
  return show(machine, (value === undefined ? '' : machine.text(value)) + end)
}

const bigInt = (value: bigint, type: NumType) => new Num(type, value)
const roundJava: Shared = (machine, [value]) => {
  const rounded = Math.floor(number(machine, value) + 0.5)
  return convert(double(rounded), (value as Num).type === 'float' ? 'int' : 'long', machine.dialect)
}

function toWhole(machine: Machine, value: Val | undefined): Val {
  if (value instanceof Str) return parseWhole(machine, value)
  if (value === null) return int(0)
  if (typeof value === 'boolean') return int(Number(value))
  return int(value instanceof Num && value.type === 'char' ? Number(value.value) : toEven(number(machine, value)))
}

/** Values and commands reached through a name and a dot, like Math.max. */
export const statics: Record<Id, Record<string, Shared | Exclude<Val, null | boolean | symbol>>> = {
  c: {},
  cpp: { 'string::npos': NOT_FOUND },
  java: {
    'System.in': new Tool('in'),
    'System.out.println': javaShow('\n'),
    'System.out.print': javaShow(''),
    'System.err.println': javaShow('\n'),
    'System.out.printf': (machine, [format, ...args]) => show(machine, printf(machine, machine.text(format!), args)),
    'System.out.format': (machine, [format, ...args]) => show(machine, printf(machine, machine.text(format!), args)),
    'IO.println': javaShow('\n'),
    'IO.print': javaShow(''),
    'IO.readln': (machine, [question]) => {
      if (question !== undefined) machine.recorder.write(machine.text(question))
      return text(machine.readLine())
    },
    ...picking('Math.', 'max', 'min', 'abs'),
    ...decimals(sharedMath, 'Math.'),
    'Math.round': roundJava,
    'Math.random': (machine) => double(machine.random()),
    'Math.PI': double(Math.PI),
    'Math.E': double(Math.E),
    'Integer.parseInt': (machine, [value]) => parseWhole(machine, value),
    'Integer.valueOf': (machine, [value]) => (value instanceof Str ? parseWhole(machine, value) : value!),
    'Integer.toString': (machine, [value]) => text(machine.text(value!)),
    'Integer.MAX_VALUE': int(2147483647),
    'Integer.MIN_VALUE': int(-2147483648),
    'Integer.compare': (_machine, [a, b]) => int(compare(a!, b!)),
    'Long.parseLong': (machine, [value]) => parseWhole(machine, value, 'long'),
    'Long.MAX_VALUE': bigInt(9223372036854775807n, 'long'),
    'Long.MIN_VALUE': bigInt(-9223372036854775808n, 'long'),
    'Double.parseDouble': (machine, [value]) => parseDecimal(machine, value),
    'Double.valueOf': (machine, [value]) => (value instanceof Str ? parseDecimal(machine, value) : value!),
    'Double.toString': (machine, [value]) => text(machine.text(value!)),
    'Double.MAX_VALUE': double(Number.MAX_VALUE),
    'Boolean.parseBoolean': (machine, [value]) => machine.text(value!).toLowerCase() === 'true',
    'String.valueOf': (machine, [value]) => text(value instanceof List ? value.items.map((item) => machine.text(item)).join('') : machine.text(value!)),
    'String.format': (machine, [format, ...args]) => text(printf(machine, machine.text(format!), args)),
    'String.join': joinItems,
    'Character.isDigit': testLetter(letterTests.digit),
    'Character.isLetter': testLetter(letterTests.letter),
    'Character.isUpperCase': testLetter(letterTests.upper),
    'Character.isLowerCase': testLetter(letterTests.lower),
    'Character.isWhitespace': testLetter(letterTests.space),
    'Character.toUpperCase': changeLetter('toUpperCase', 'char'),
    'Character.toLowerCase': changeLetter('toLowerCase', 'char'),
    'Character.getNumericValue': (_machine, [value]) => int(letterTests.digit.test(letterOf(value)) ? Number(letterOf(value)) : -1),
    'Arrays.toString': (machine, [value]) => text(value === null ? 'null' : `[${list(value!).items.map((item) => machine.text(item)).join(', ')}]`),
    'Arrays.sort': (_machine, [value]) => (sortItems(list(value!).items), NOTHING),
    'Arrays.fill': (machine, [value, item]) => (list(value!).items.fill(machine.store(item!, list(value!).element)), NOTHING),
    'Arrays.asList': (_machine, items) => new List('list', items, null),
    'List.of': (_machine, items) => new List('list', items, null),
    'Collections.sort': (_machine, [value]) => (sortItems(list(value!).items), NOTHING),
    'Collections.reverse': (_machine, [value]) => (list(value!).items.reverse(), NOTHING),
    'Collections.max': (_machine, [value]) => sortItems([...list(value!).items]).at(-1)!,
    'Collections.min': (_machine, [value]) => sortItems([...list(value!).items])[0]!,
    'System.currentTimeMillis': (machine) => bigInt(BigInt(1_700_000_000_000 + machine.seed), 'long'),
    'System.exit': (machine) => machine.exit(),
    'Thread.sleep': () => NOTHING,
  },
  csharp: {
    'Console.WriteLine': writeLine('\n'),
    'Console.Write': writeLine(''),
    'Console.ReadLine': (machine) => text(machine.readLine()),
    'Console.ReadKey': () => NOTHING,
    ...picking('Math.', 'Max', 'Min', 'Abs'),
    ...decimals({ Sqrt: Math.sqrt, Pow: pow, Sin: Math.sin, Cos: Math.cos, Tan: Math.tan, Log: Math.log, Log10: Math.log10, Exp: Math.exp }, 'Math.'),
    'Math.Floor': (machine, [value]) => keepDecimal(machine, value, Math.floor),
    'Math.Ceiling': (machine, [value]) => keepDecimal(machine, value, Math.ceil),
    'Math.Truncate': (machine, [value]) => keepDecimal(machine, value, Math.trunc),
    'Math.Round': (machine, [value, places]) => {
      const digits = places ? number(machine, places) : 0
      if (value instanceof Num && value.type === 'decimal') {
        const [amount, power] = [number(machine, value), 10 ** digits]
        return new Num('decimal', decimal((toEven(Number((amount * power).toPrecision(15))) / power).toFixed(digits)))
      }
      return double(toEven(number(machine, value) * 10 ** digits) / 10 ** digits)
    },
    'Math.PI': double(Math.PI),
    'Math.E': double(Math.E),
    'int.Parse': (machine, [value]) => parseWhole(machine, value),
    'long.Parse': (machine, [value]) => parseWhole(machine, value, 'long'),
    'double.Parse': (machine, [value]) => parseDecimal(machine, value),
    'decimal.Parse': (machine, [value]) => {
      parseDecimal(machine, value)
      return new Num('decimal', decimal(machine.text(value!).trim()))
    },
    'bool.Parse': (machine, [value]) => machine.text(value!).trim().toLowerCase() === 'true',
    'int.MaxValue': int(2147483647),
    'int.MinValue': int(-2147483648),
    'long.MaxValue': bigInt(9223372036854775807n, 'long'),
    'double.MaxValue': double(Number.MAX_VALUE),
    'Convert.ToInt32': (machine, [value]) => toWhole(machine, value),
    'Convert.ToDouble': (machine, [value]) => (value instanceof Str ? parseDecimal(machine, value) : double(number(machine, value))),
    'Convert.ToString': (machine, [value]) => text(machine.text(value!)),
    'Convert.ToBoolean': (machine, [value]) => (value instanceof Str ? value.text.trim().toLowerCase() === 'true' : number(machine, value) !== 0),
    'string.Join': joinItems,
    'String.Join': joinItems,
    'string.Format': (machine, [format, ...args]) => text(compose(machine, machine.text(format!), args)),
    'string.IsNullOrEmpty': (machine, [value]) => value === null || machine.text(value!) === '',
    'string.IsNullOrWhiteSpace': (machine, [value]) => value === null || machine.text(value!).trim() === '',
    'string.Empty': new Str('', true),
    'char.IsDigit': testLetter(letterTests.digit),
    'char.IsLetter': testLetter(letterTests.letter),
    'char.IsUpper': testLetter(letterTests.upper),
    'char.IsLower': testLetter(letterTests.lower),
    'char.IsWhiteSpace': testLetter(letterTests.space),
    'char.ToUpper': changeLetter('toUpperCase', 'char'),
    'char.ToLower': changeLetter('toLowerCase', 'char'),
    'Array.Sort': (_machine, [value]) => (sortItems(list(value!).items), NOTHING),
    'Array.Reverse': (_machine, [value]) => (list(value!).items.reverse(), NOTHING),
    'Array.IndexOf': (machine, [owner, value]) => int(indexOf(machine, list(owner!), value!)),
    'Environment.NewLine': new Str('\n', true),
    'Thread.Sleep': () => NOTHING,
  },
}

function keepDecimal(machine: Machine, value: Val | undefined, work: (x: number) => number): Val {
  if (value instanceof Num && value.type === 'decimal') return new Num('decimal', decimal(String(work(toNumber(value)))))
  return double(work(number(machine, value)))
}

/** Things made with `new`. */
export const makers: Record<Id, Record<string, (machine: Machine, args: Val[]) => Val>> = {
  c: {},
  cpp: { string: (machine, [first, letter]) => text(first instanceof Num ? machine.text(letter!).repeat(number(machine, first)) : first === undefined ? '' : machine.text(first)) },
  java: {
    Scanner: () => new Tool('scanner'),
    Random: () => new Tool('random'),
    String: (machine, [value]) => text(value === undefined ? '' : value instanceof List ? value.items.map((item) => machine.text(item)).join('') : machine.text(value)),
  },
  csharp: {
    Random: () => new Tool('random'),
    string: (machine, [letter, times]) => text(letter instanceof List ? letter.items.map((item) => machine.text(item)).join('') : machine.text(letter!).repeat(number(machine, times))),
  },
}

/** Looks a name up without finding JavaScript's own, such as `constructor`. */
export const own = <T>(record: Record<string, T> | undefined, name: string): T | undefined => (record && Object.hasOwn(record, name) ? record[name] : undefined)

/** Every name that can start a line of code without the learner having made it. */
export function builtInNames(id: Id): Set<string> {
  const troubles = [...Object.keys(PARENTS), 'Exception', 'exception'].filter((name) => (id === 'cpp' ? /^[a-z]/.test(name) : id === 'c' ? false : /^[A-Z]/.test(name)))
  const roots = Object.keys(statics[id]).map((name) => name.split(/[.:]/)[0]!)
  return new Set([...Object.keys(functions[id]), ...Object.keys(rawFunctions[id]), ...Object.keys(constants[id]), ...Object.keys(makers[id]), ...roots, ...troubles])
}

/** What can come after the dot in `Math.`, or in `System.out.`. */
export function builtInMembers(id: Id, owner: string): string[] {
  return Object.keys(statics[id]).filter((name) => name.startsWith(`${owner}.`)).map((name) => name.slice(owner.length + 1))
}
