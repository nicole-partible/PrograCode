import type { ClassDeclaration, FunctionDeclaration, TypeRef } from './ast'
import type { Dialect } from './dialects'

/** Values the way Java, C, C++ and C# see them: every number knows how much room it has. */
export type NumType = 'byte' | 'short' | 'char' | 'int' | 'uint' | 'long' | 'ulong' | 'float' | 'double' | 'decimal'

export class Num {
  readonly type: NumType
  readonly value: number | bigint | Decimal

  constructor(type: NumType, value: number | bigint | Decimal) {
    this.type = type
    this.value = value
  }
}

/** C#'s decimal: exact, and it remembers how many places it was written with. */
export interface Decimal {
  units: bigint
  places: number
}

/** Text. Java's == compares which text it is rather than what it says, so each one keeps its identity. */
export class Str {
  readonly text: string
  /** Written in the code, so every copy of it is the same one. */
  readonly isLiteral: boolean

  constructor(text: string, isLiteral = false) {
    this.text = text
    this.isLiteral = isLiteral
  }
}

let nextId = 1

export class List {
  readonly id = nextId++
  /** Changes in length, so a loop can notice them. */
  changes = 0
  readonly kind: 'array' | 'list'
  items: Val[]
  readonly element: TypeRef | null

  constructor(kind: 'array' | 'list', items: Val[], element: TypeRef | null) {
    this.kind = kind
    this.items = items
    this.element = element
  }
}

export class Table {
  readonly id = nextId++
  changes = 0
  /** Room in Java's hash table, which decides the order it is shown in. */
  capacity = 16
  readonly order: 'added' | 'hashed' | 'sorted'
  readonly entries = new Map<string, [Val, Val]>()
  readonly types: (TypeRef | null)[]

  constructor(order: 'added' | 'hashed' | 'sorted', types: (TypeRef | null)[]) {
    this.order = order
    this.types = types
  }

  set(key: Val, value: Val) {
    const name = keyOf(key)
    const old = this.entries.get(name)
    if (old) old[1] = value
    else {
      this.entries.set(name, [key, value])
      this.changes++
      while (this.entries.size > this.capacity * 0.75) this.capacity *= 2
    }
  }

  get(key: Val) {
    return this.entries.get(keyOf(key))?.[1]
  }

  delete(key: Val) {
    const found = this.entries.delete(keyOf(key))
    if (found) this.changes++
    return found
  }

  /** The entries in the order the language would go through them. */
  list(): [Val, Val][] {
    const list = [...this.entries.values()]
    if (this.order === 'sorted') return list.sort(([a], [b]) => compare(a, b))
    if (this.order === 'hashed') {
      const bucket = (key: Val) => {
        const hash = hashOf(key)
        return (hash ^ (hash >>> 16)) & (this.capacity - 1)
      }
      return list.sort(([a], [b]) => bucket(a) - bucket(b))
    }
    return list
  }
}

export interface ClassInfo {
  name: string
  node: ClassDeclaration
  fields: { name: string; type: TypeRef; init: ClassDeclaration['body']['body'][number] | null }[]
  methods: Map<string, FunctionDeclaration[]>
  constructors: FunctionDeclaration[]
  statics: Map<string, Slot>
}

export class Thing {
  readonly id = nextId++
  readonly info: ClassInfo
  readonly fields = new Map<string, Slot>()

  constructor(info: ClassInfo) {
    this.info = info
  }
}

/** One line of a lookup table, met while looping through it. */
export class Entry {
  readonly key: Val
  readonly table: Table

  constructor(key: Val, table: Table) {
    this.key = key
    this.table = table
  }

  get value(): Val {
    return this.table.get(this.key) ?? null
  }
}

export class Pointer {
  readonly place: Place

  constructor(place: Place) {
    this.place = place
  }
}

/** A Scanner, a Random, or one of the output helpers such as endl. */
export class Tool {
  readonly name: string
  readonly amount: number

  constructor(name: string, amount = 0) {
    this.name = name
    this.amount = amount
  }
}

/** An exception the program can throw and catch. */
export class Trouble {
  readonly name: string
  readonly message: string
  /** What C++ threw, if it wasn't an exception. */
  readonly value: Val | undefined

  constructor(name: string, message: string, value?: Val) {
    this.name = name
    this.message = message
    this.value = value
  }
}

/** A box that was made without a value. */
export const UNSET: unique symbol = Symbol('unset')
export const NOTHING: unique symbol = Symbol('nothing')

export type Val = Num | Str | boolean | null | List | Table | Thing | Entry | Pointer | Tool | Trouble | typeof UNSET | typeof NOTHING

/** Somewhere a value can be kept. */
export interface Place {
  type: TypeRef | null
  get(): Val
  set(value: Val): void
}

export class Slot implements Place {
  value: Val
  type: TypeRef | null

  constructor(value: Val, type: TypeRef | null) {
    this.value = value
    this.type = type
  }

  get() {
    return this.value
  }
  set(value: Val) {
    this.value = value
  }
}

// Numbers

const zero: Decimal = { units: 0n, places: 0 }
export const int = (value: number) => new Num('int', value | 0)
export const double = (value: number) => new Num('double', value)
export const char = (letter: string) => new Num('char', letter.charCodeAt(0))
export const count = (dialect: Dialect, value: number) => (dialect.id === 'cpp' ? new Num('ulong', BigInt(value)) : int(value))

const isDecimal = (value: Num['value']): value is Decimal => typeof value === 'object'

export function decimal(text: string): Decimal {
  const [whole, part = ''] = text.replace(/[mM]$/, '').split('.')
  return { units: BigInt(whole + part), places: part.length }
}

const scale = ({ units, places }: Decimal, to: number) => units * 10n ** BigInt(to - places)

export function toNumber({ value }: Num): number {
  return isDecimal(value) ? Number(decimalText(value)) : Number(value)
}

/** Fits a number into a type, wrapping round or rounding just as the computer would. */
export function convert(from: Num, type: NumType, dialect: Dialect): Num {
  if (from.type === type) return from
  const { value } = from
  if (type === 'decimal') {
    if (typeof value === 'bigint') return new Num('decimal', { units: value, places: 0 })
    return new Num('decimal', Number.isInteger(value) ? { units: BigInt(value as number), places: 0 } : decimal(String(value)))
  }
  if (type === 'double') return new Num('double', toNumber(from))
  if (type === 'float') return new Num('float', Math.fround(toNumber(from)))
  if (type === 'long' || type === 'ulong') {
    let whole: bigint
    if (typeof value === 'bigint') whole = value
    else {
      const number = Math.trunc(toNumber(from))
      if (!Number.isFinite(number)) whole = Number.isNaN(number) ? 0n : number > 0 ? 9223372036854775807n : -9223372036854775808n
      else whole = BigInt(number)
      if (type === 'long' && dialect.id === 'java') whole = whole > 9223372036854775807n ? 9223372036854775807n : whole < -9223372036854775808n ? -9223372036854775808n : whole
    }
    return new Num(type, type === 'long' ? BigInt.asIntN(64, whole) : BigInt.asUintN(64, whole))
  }
  let whole: number
  if (typeof value === 'bigint') whole = Number(BigInt.asIntN(32, value))
  else {
    whole = Math.trunc(toNumber(from))
    if (Number.isNaN(whole)) whole = 0
    // Java stops at the biggest int. The others wrap.
    if (dialect.id === 'java' && !['int', 'char', 'short', 'byte'].includes(from.type)) whole = Math.max(-2147483648, Math.min(2147483647, whole))
  }
  switch (type) {
    case 'int':
      return new Num('int', whole | 0)
    case 'uint':
      return new Num('uint', whole >>> 0)
    case 'short':
      return new Num('short', (whole << 16) >> 16)
    case 'char':
      return new Num('char', dialect.id === 'c' || dialect.id === 'cpp' ? (whole << 24) >> 24 : whole & 0xffff)
    default:
      return new Num('byte', dialect.id === 'csharp' ? whole & 0xff : (whole << 24) >> 24)
  }
}

const RANK: NumType[] = ['int', 'uint', 'long', 'ulong', 'float', 'double', 'decimal']

function common(a: Num, b: Num, dialect: Dialect): NumType {
  const [left, right] = [Math.max(0, RANK.indexOf(a.type)), Math.max(0, RANK.indexOf(b.type))]
  const type = RANK[Math.max(left, right)]!
  return type === 'uint' && dialect.id === 'csharp' && left !== right ? 'long' : type
}

/** Thrown for a whole number divided by zero; each language has its own way of saying so. */
export class DividedByZero extends Error {}

export function arithmetic(operator: string, a: Num, b: Num, dialect: Dialect): Num {
  if (operator === '<<' || operator === '>>') {
    const type = a.type === 'long' || a.type === 'ulong' ? a.type : 'int'
    const left = convert(a, type, dialect).value
    const by = toNumber(b)
    if (typeof left === 'bigint') return new Num(type, BigInt.asIntN(64, operator === '<<' ? left << BigInt(by) : left >> BigInt(by)))
    return int(operator === '<<' ? (left as number) << by : (left as number) >> by)
  }
  const type = common(a, b, dialect)
  const left = convert(a, type, dialect).value
  const right = convert(b, type, dialect).value

  if (type === 'decimal') return new Num('decimal', decimalArithmetic(operator, left as Decimal, right as Decimal))
  if (type === 'double' || type === 'float') {
    const [x, y] = [left as number, right as number]
    const result = operator === '+' ? x + y : operator === '-' ? x - y : operator === '*' ? x * y : operator === '/' ? x / y : x % y
    return new Num(type, type === 'float' ? Math.fround(result) : result)
  }
  if (operator === '/' || operator === '%') if (!right) throw new DividedByZero()
  if (typeof left === 'bigint' && typeof right === 'bigint') {
    const result = { '+': () => left + right, '-': () => left - right, '*': () => left * right, '/': () => left / right, '%': () => left % right, '&': () => left & right, '|': () => left | right, '^': () => left ^ right }[operator]!()
    return new Num(type, type === 'long' ? BigInt.asIntN(64, result) : BigInt.asUintN(64, result))
  }
  const [x, y] = [left as number, right as number]
  let result: number
  switch (operator) {
    case '+':
      result = x + y
      break
    case '-':
      result = x - y
      break
    case '*':
      result = Math.imul(x, y)
      break
    case '/':
      result = Math.trunc(x / y)
      break
    case '%':
      result = x % y
      break
    case '&':
      result = x & y
      break
    case '|':
      result = x | y
      break
    default:
      result = x ^ y
  }
  return new Num(type, type === 'uint' ? result >>> 0 : result | 0)
}

function decimalArithmetic(operator: string, a: Decimal, b: Decimal): Decimal {
  if (operator === '*') return { units: a.units * b.units, places: a.places + b.places }
  if (operator === '/') {
    if (!b.units) throw new DividedByZero()
    // As many digits as fit in its 96 bits, then drop the zeros at the end.
    let places = 29
    let units: bigint
    do {
      places--
      units = (a.units * 10n ** BigInt(places + b.places + 1)) / (b.units * 10n ** BigInt(a.places))
      units = (units + (units < 0n ? -5n : 5n)) / 10n
    } while ((units < 0n ? -units : units) >= 2n ** 96n)
    const least = Math.max(0, a.places - b.places)
    while (places > least && units % 10n === 0n) {
      units /= 10n
      places--
    }
    return { units, places }
  }
  const places = Math.max(a.places, b.places)
  const [x, y] = [scale(a, places), scale(b, places)]
  if (operator === '%') {
    if (!y) throw new DividedByZero()
    return { units: x % y, places }
  }
  return { units: operator === '+' ? x + y : x - y, places }
}

/** Below, equal or above: -1, 0 or 1. NaN is none of them. */
export function compare(a: Val, b: Val): number {
  if (a instanceof Str && b instanceof Str) return a.text < b.text ? -1 : a.text > b.text ? 1 : 0
  if (typeof a === 'boolean') a = int(Number(a))
  if (typeof b === 'boolean') b = int(Number(b))
  if (!(a instanceof Num) || !(b instanceof Num)) return NaN
  let [x, y] = [a.value, b.value]
  if (isDecimal(x) || isDecimal(y)) {
    const [left, right] = [isDecimal(x) ? x : decimal(String(x)), isDecimal(y) ? y : decimal(String(y))]
    const places = Math.max(left.places, right.places)
    ;[x, y] = [scale(left, places), scale(right, places)]
  }
  return x < y ? -1 : x > y ? 1 : x == y ? 0 : NaN
}

export function negate(value: Num, dialect: Dialect): Num {
  if (isDecimal(value.value)) return new Num('decimal', { units: -value.value.units, places: value.value.places })
  if (value.type === 'double' || value.type === 'float') return new Num(value.type, -(value.value as number))
  return arithmetic('-', int(0), value, dialect)
}

// Keys

function keyOf(key: Val): string {
  if (key instanceof Str) return `s${key.text}`
  if (key instanceof Num) return `${key.type === 'char' ? 'c' : 'n'}${isDecimal(key.value) ? decimalText(key.value) : key.value}`
  if (key instanceof Thing || key instanceof List || key instanceof Table) return `o${key.id}`
  return String(key)
}

/** Java's hashCode, which decides the order a HashMap comes out in. */
function hashOf(key: Val): number {
  if (key instanceof Str) {
    let hash = 0
    for (let i = 0; i < key.text.length; i++) hash = (Math.imul(31, hash) + key.text.charCodeAt(i)) | 0
    return hash
  }
  if (typeof key === 'boolean') return key ? 1231 : 1237
  if (key instanceof Num) {
    if (typeof key.value === 'bigint') return Number(BigInt.asIntN(32, key.value ^ (BigInt.asUintN(64, key.value) >> 32n)))
    if (key.type === 'double') {
      const bits = new DataView(new ArrayBuffer(8))
      bits.setFloat64(0, key.value as number)
      return bits.getInt32(0) ^ bits.getInt32(4)
    }
    return key.value as number
  }
  return key instanceof Thing ? key.id : 0
}

// Writing numbers out

/** The fewest digits that still mean this exact number, and where the point goes. */
function shortest(value: number, isFloat: boolean): { digits: string; exponent: number } {
  let text = value.toExponential()
  if (isFloat) {
    for (let precision = 1; precision <= 9; precision++) {
      const shorter = value.toExponential(precision - 1)
      if (Math.fround(Number(shorter)) === value) {
        text = shorter
        break
      }
    }
  }
  const [digits, exponent] = text.split('e')
  return { digits: digits!.replace('.', '').replace(/0+$/, '') || '0', exponent: Number(exponent) }
}

function plain(digits: string, exponent: number) {
  if (exponent < 0) return `0.${'0'.repeat(-exponent - 1)}${digits}`
  const whole = digits.slice(0, exponent + 1).padEnd(exponent + 1, '0')
  const part = digits.slice(exponent + 1)
  return part ? `${whole}.${part}` : whole
}

function decimalText({ units, places }: Decimal) {
  const digits = String(units < 0n ? -units : units).padStart(places + 1, '0')
  const text = places ? `${digits.slice(0, -places)}.${digits.slice(-places)}` : digits
  return units < 0n ? `-${text}` : text
}

function floatText(value: number, isFloat: boolean, dialect: Dialect): string {
  if (Number.isNaN(value)) return dialect.id === 'java' || dialect.id === 'csharp' ? 'NaN' : 'nan'
  const sign = value < 0 || Object.is(value, -0) ? '-' : ''
  const size = Math.abs(value)
  if (size === Infinity) return sign + { java: 'Infinity', csharp: '∞', c: 'inf', cpp: 'inf' }[dialect.id]
  if (dialect.id === 'c' || dialect.id === 'cpp') return general(value, 6)
  const { digits, exponent } = shortest(size, isFloat)
  if (dialect.id === 'java') {
    if (size === 0) return `${sign}0.0`
    if (size >= 1e-3 && size < 1e7) return sign + withPoint(plain(digits, exponent))
    return `${sign}${digits[0]}.${digits.slice(1) || '0'}E${exponent}`
  }
  if (size === 0) return `${sign}0`
  if (exponent >= (isFloat ? 9 : 17) || exponent < -4) {
    const power = String(Math.abs(exponent)).padStart(2, '0')
    return `${sign}${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ''}E${exponent < 0 ? '-' : '+'}${power}`
  }
  return sign + plain(digits, exponent)
}

const withPoint = (text: string) => (text.includes('.') ? text : `${text}.0`)

/** C's %g: up to so many digits, and no zeros at the end. */
export function general(value: number, precision: number): string {
  if (!Number.isFinite(value)) return Number.isNaN(value) ? 'nan' : value > 0 ? 'inf' : '-inf'
  if (value === 0) return Object.is(value, -0) ? '-0' : '0'
  const digits = precision || 1
  const exponent = Number(value.toExponential(digits - 1).split('e')[1])
  const strip = (text: string) => (text.includes('.') ? text.replace(/\.?0+$/, '') : text)
  if (exponent >= -4 && exponent < digits) return strip(value.toFixed(digits - 1 - exponent))
  const [body] = value.toExponential(digits - 1).split('e')
  return `${strip(body!)}e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`
}

/** A fixed number of places, rounding halves the way each language does. */
export function fixedPlaces(number: Num, places: number, dialect: Dialect, roundsHalfUp = dialect.id === 'java' || number.type === 'decimal'): string {
  const { value } = number
  const amount = toNumber(number)
  if (!Number.isFinite(amount)) return floatText(amount, false, dialect)
  const sign = amount < 0 || Object.is(amount, -0) ? '-' : ''
  let digits: string
  if (isDecimal(value)) digits = decimalText(value).replace('-', '')
  else if (typeof value === 'bigint') digits = String(value).replace('-', '')
  else if (dialect.id === 'java') {
    const { digits: found, exponent } = shortest(Math.abs(amount), number.type === 'float')
    digits = plain(found, exponent)
  } else digits = Math.abs(amount).toFixed(Math.min(100, places + 30))
  const [whole = '0', part = ''] = digits.split('.')
  if (part.length <= places) return `${sign}${whole}${places ? `.${part.padEnd(places, '0')}` : ''}`
  let units = BigInt(whole + part.slice(0, places))
  const rest = part.slice(places)
  const isHalf = /^50*$/.test(rest)
  // An exact half goes to the even digit, except in Java and for C#'s decimal.
  if (isHalf && !roundsHalfUp ? units % 2n === 1n : rest[0]! >= '5') units += 1n
  const text = String(units).padStart(places + 1, '0')
  const result = places ? `${text.slice(0, -places)}.${text.slice(-places)}` : text
  return sign + result
}

/** A number the way the program would show it. */
export function numberText({ type, value }: Num, dialect: Dialect): string {
  if (isDecimal(value)) return decimalText(value)
  if (type === 'char') return String.fromCharCode((value as number) & 0xffff)
  if (type === 'double' || type === 'float') return floatText(value as number, type === 'float', dialect)
  return String(value)
}

/** A value the way it would be written in code, for the boxes and the filled-in lines. */
export function codeText(value: Val, dialect: Dialect): string {
  if (value === UNSET) return '?'
  if (value === null) return { java: 'null', csharp: 'null', c: 'NULL', cpp: 'nullptr' }[dialect.id]
  if (typeof value === 'boolean') return String(value)
  if (value instanceof Str) return quoted(value.text)
  if (value instanceof Num) {
    if (value.type === 'char') return letterText(value.value as number)
    if ((value.type === 'double' || value.type === 'float') && typeof value.value === 'number') {
      if (!Number.isFinite(value.value)) return floatText(value.value, false, dialect)
      const size = Math.abs(value.value)
      if (size === 0) return '0.0'
      const { digits, exponent } = shortest(size, value.type === 'float')
      const text = exponent > 15 || exponent < -6 ? `${digits[0]}.${digits.slice(1) || '0'}e${exponent}` : withPoint(plain(digits, exponent))
      return value.value < 0 ? `-${text}` : text
    }
    return numberText(value, dialect)
  }
  return '…'
}

const ESCAPED: Record<string, string> = { '\n': '\\n', '\t': '\\t', '\r': '\\r', '\0': '\\0', '\\': '\\\\' }
export const quoted = (text: string) => `"${text.replace(/[\n\t\r\0\\]/g, (found) => ESCAPED[found]!).replace(/"/g, '\\"')}"`
const letterText = (code: number) => {
  const letter = String.fromCharCode(code & 0xffff)
  return `'${ESCAPED[letter] ?? (letter === "'" ? "\\'" : letter)}'`
}

export const isZero = (value: Num) => (isDecimal(value.value) ? value.value.units === zero.units : !value.value)
