import type { Dialect } from './dialects'
import { type Val, fixedPlaces, general, Num, NOTHING, toNumber } from './values'

/** What a format can ask of the program that's running. */
export interface Formatter {
  dialect: Dialect
  text(value: Val): string
  /** Stops the program with a problem, or throws an exception it can catch. */
  fault(name: string, message: string, title: string, detail: string): never
}

const group = (digits: string) => digits.replace(/^(-?\d+)/, (whole) => whole.replace(/\B(?=(\d{3})+$)/g, ','))
const isDecimalType = (value: Val) => value instanceof Num && ['float', 'double', 'decimal'].includes(value.type)
const isWhole = (value: Val) => (value instanceof Num && !isDecimalType(value)) || typeof value === 'boolean'
const asNumber = (value: Val) => (typeof value === 'boolean' ? Number(value) : toNumber(value as Num))

/** C's printf, and Java's printf and String.format. */
export function printf(to: Formatter, format: string, args: Val[]): string {
  const isJava = to.dialect.id === 'java'
  let used = 0
  return format.replace(/%([-+ 0,#]*)(\d+|\*)?(?:\.(\d+|\*))?(?:hh|h|ll|l|z|L)?([a-zA-Z%])/g, (spec, flags: string, wide: string | undefined, places: string | undefined, letter: string) => {
    if (letter === '%') return '%'
    if (isJava && letter === 'n') return '\n'
    const next = () => {
      if (used >= args.length) {
        to.fault('MissingFormatArgumentException', `Format specifier '${spec}'`, `Nothing was given for ${spec}`, 'Each % in the text needs its own value after the comma, in the same order.')
      }
      return args[used++]!
    }
    const width = wide === '*' ? asNumber(next()) : Number(wide ?? 0)
    const precision = places === '*' ? asNumber(next()) : places === undefined ? undefined : Number(places)
    const value = next()
    const wrong = (needs: string, use: string): never => {
      const kind = { int: 'Integer', long: 'Long', double: 'Double', float: 'Float', char: 'Character' }[(value as Num).type as string] ?? 'String'
      return to.fault('IllegalFormatConversionException', `${letter} != java.lang.${kind}`, `${spec} is for ${needs}`, `This line gives it ${describe(value)}. ${use}`)
    }
    let text: string
    switch (letter) {
      case 'd':
      case 'i':
      case 'u': {
        if (!isWhole(value) || (isJava && typeof value === 'boolean')) wrong('whole numbers', isDecimalType(value) ? 'Use %f, or %.2f for 2 decimal places.' : 'Use %s to show text.')
        const number = typeof value === 'boolean' ? Number(value) : (value as Num).value
        text = String(letter === 'u' && Number(number) < 0 ? BigInt.asUintN(32, BigInt(number as number)) : number)
        if (precision !== undefined) text = text.replace(/\d+/, (digits) => digits.padStart(precision, '0'))
        break
      }
      case 'f':
      case 'F':
      case 'e':
      case 'g': {
        if (!isDecimalType(value)) wrong('numbers with decimals', isWhole(value) ? 'Use %d for whole numbers.' : 'Use %s to show text.')
        if (letter === 'e') text = toNumber(value as Num).toExponential(precision ?? 6).replace(/e([+-])(\d)$/, 'e$10$2')
        else if (letter === 'g') text = general(toNumber(value as Num), precision ?? 6)
        else text = fixedPlaces(value as Num, precision ?? 6, to.dialect)
        break
      }
      case 'x':
      case 'X':
      case 'o': {
        if (!isWhole(value)) wrong('whole numbers', 'Use %s to show anything else.')
        const number = BigInt.asUintN(value instanceof Num && value.type === 'long' ? 64 : 32, BigInt(asNumber(value)))
        text = number.toString(letter === 'o' ? 8 : 16)
        if (letter === 'X') text = text.toUpperCase()
        break
      }
      case 'c':
        if (!isWhole(value)) wrong('one letter', 'Use %s to show text.')
        text = String.fromCharCode(asNumber(value) & 0xffff)
        break
      case 'b':
        text = String(value === true)
        break
      case 's':
        if (!isJava && (value instanceof Num || typeof value === 'boolean')) wrong('text', isDecimalType(value) ? 'Use %f for numbers with decimals.' : 'Use %d for whole numbers, or %c for one letter.')
        text = to.text(value)
        if (precision !== undefined) text = text.slice(0, precision)
        break
      case 'p':
        text = '0x7ffd5e8c'
        break
      default:
        return to.fault('UnknownFormatConversionException', `Conversion = '${letter}'`, `${spec} doesn’t stand for anything`, 'Use %d for whole numbers, %f for decimals, %s for text and %c for one letter.')
    }
    if (flags.includes(',')) text = group(text)
    if (/[dfieg]/.test(letter) && !text.startsWith('-')) text = (flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + text
    if (flags.includes('-')) return text.padEnd(width)
    if (flags.includes('0') && 'diufeg'.includes(letter)) return text.replace(/^([-+ ]?)/, (sign) => sign + '0'.repeat(Math.max(0, width - text.length)))
    return text.padStart(width)
  })
}

function describe(value: Val) {
  if (isDecimalType(value)) return 'a number with decimals'
  if (value instanceof Num) return value.type === 'char' ? 'one letter' : 'a whole number'
  if (typeof value === 'boolean') return 'true or false'
  return value === null || value === NOTHING ? 'nothing' : 'something else'
}

/** C#'s {price:F2}, and ToString("F2"). */
export function formatWith(to: Formatter, value: Val, format: string): string {
  if (!format || !(value instanceof Num)) return to.text(value)
  const standard = /^([A-Za-z])(\d*)$/.exec(format)
  if (standard) {
    const places = standard[2] ? Number(standard[2]) : undefined
    switch (standard[1]!.toUpperCase()) {
      case 'F':
        return fixedPlaces(value, places ?? 2, to.dialect)
      case 'N':
        return group(fixedPlaces(value, places ?? 2, to.dialect))
      case 'C': {
        const text = group(fixedPlaces(value, places ?? 2, to.dialect))
        return text.startsWith('-') ? `-$${text.slice(1)}` : `$${text}`
      }
      case 'P':
        return `${group(fixedPlaces(new Num('double', toNumber(value) * 100), places ?? 2, to.dialect))}%`
      case 'D':
        if (!isDecimalType(value)) return String(value.value).replace(/\d+/, (digits) => digits.padStart(places ?? 0, '0'))
        break
      case 'X':
        if (!isDecimalType(value)) return (Number(value.value) >>> 0).toString(16).toUpperCase().padStart(places ?? 0, '0')
        break
      case 'G':
        return to.text(value)
      default:
    }
  }
  const custom = /^(#,##)?([0#]*)(?:\.(0*)(#*))?$/.exec(format)
  if (custom && !standard) {
    const [, grouped, whole = '', zeros = '', optional = ''] = custom
    let [left = '', right = ''] = fixedPlaces(value, zeros.length + optional.length, to.dialect, true).split('.')
    right = right.slice(0, zeros.length) + right.slice(zeros.length).replace(/0+$/, '')
    const least = (whole.match(/0/g) ?? []).length
    left = left.replace(/\d+/, (digits) => (digits === '0' && !least ? '' : digits.padStart(least, '0')))
    return `${grouped ? group(left) : left}${right ? `.${right}` : ''}`
  }
  return to.fault('FormatException', 'Format specifier was invalid.', `C# doesn’t know the format ${format}`, 'Try F2 for 2 decimal places, or N0 to put commas in a big number.')
}
