import type { LanguageId } from '../languages/types'
import type { Line } from './line'
import { isName, isNumber, isText, split, unquoted } from './words'

/** One small sum, the way the language does it. Empty if it can’t be known. */
export function work(language: LanguageId, left: string, sign: string, right: string): string {
  if (!isNumber(left) || !isNumber(right)) return ''
  const [a, b] = [Number(left), Number(right)]
  if ('/%'.includes(sign) && (b === 0 || a < 0 || b < 0)) return ''
  const isWhole = !left.includes('.') && !right.includes('.')
  const exact = { '+': a + b, '-': a - b, '*': a * b, '/': a / b, '%': a % b }[sign]
  if (exact === undefined) return ''
  if (sign === '/' && isWhole && language !== 'python' && language !== 'javascript') return String(Math.trunc(exact))
  const answer = String(Math.round(exact * 100) / 100)
  // Python and Java keep showing that a number has a decimal point.
  const isDecimal = language === 'python' ? sign === '/' || !isWhole : language === 'java' && !isWhole
  return isDecimal && !answer.includes('.') ? `${answer}.0` : answer
}

/** `str(age)` and its friends, which turn a value into text. */
const AS_TEXT = /^(?:str|String|String\.valueOf|to_string|Convert\.ToString)\(([^()]+)\)$|^([\w.]+)\.(?:toString|ToString)\(\)$/

/** What some code comes to: a value as it is, what a name holds, or a small sum. Empty if it can’t be known. */
export function answerTo(line: Line, code: string, depth = 0): string {
  if (isNumber(code) || isText(code) || /^(true|false)$/i.test(code)) return code
  if (isName(code)) {
    const value = line.value(code)
    // The name may have been filled by something that can be worked out.
    return value || depth > 3 ? value : answerTo(line, line.source(code), depth + 1)
  }
  const turned = AS_TEXT.exec(code)
  if (turned) {
    const value = answerTo(line, turned[1] ?? turned[2]!, depth)
    return value && `"${unquoted(value)}"`
  }
  const [, left, sign, right] = /^([\w.]+)\s*([-+*/%])\s*([\w.]+)$/.exec(code) ?? []
  return left && sign && right ? work(line.language, answerTo(line, left, depth), sign, answerTo(line, right, depth)) : ''
}

/** What some code looks like once it’s on the screen. Dots stand for what nobody can know yet. */
export const onScreen = (line: Line, code: string) => written(line, code).replace(/\n$/, '')

function written(line: Line, code: string): string {
  const things = line.language === 'cpp' ? split(code, '<<') : split(code)
  if (things.length > 1) {
    const between = things.map((each) => /^sep\s*=\s*(.+)$/.exec(each)?.[1]).find(Boolean)
    const shown = things.map((each) => (each === 'endl' ? '\n' : /^\w+\s*=(?!=)/.test(each) ? '' : written(line, each))).filter(Boolean)
    return shown.join(line.language === 'cpp' ? '' : between ? written(line, between) : ' ')
  }
  const joined = split(code, '+')
  if (joined.length > 1 && joined.some((each) => isText(answerTo(line, each)))) return joined.map((each) => written(line, each)).join('')
  const answer = answerTo(line, code)
  if (!isText(answer)) return answer || (isName(code) && line.inside(code)) || '…'
  const inside = unquoted(answer)
  const fill = (text: string, gap: RegExp) =>
    text.replace(gap, (_, filling: string) => {
      // `{price:.2f}` shows two digits after the point.
      const [, what = '', digits] = /^\s*(.*?)\s*(?::\.(\d)f)?$/.exec(filling) ?? []
      const value = written(line, what)
      return digits && isNumber(value) ? Number(value).toFixed(Number(digits)) : value
    })
  const filled = /^(f|rf|fr|\$)["']/i.test(answer) ? fill(inside, /\{([^{}]*)\}/g) : answer.startsWith('`') ? fill(inside, /\$\{([^{}]*)\}/g) : inside
  return filled.replace(/\\(.)/g, (_, letter: string) => ({ n: '\n', t: ' ' })[letter] ?? letter)
}
