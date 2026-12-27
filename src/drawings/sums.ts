import type { LanguageId } from '../languages/types'
import type { Line } from './line'
import { isName, isNumber, isText, split } from './words'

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

/** What some code comes to: a value as it is, what a name holds, or a small sum. Empty if it can’t be known. */
export function answerTo(line: Line, code: string): string {
  if (isNumber(code) || isText(code) || /^(true|false)$/i.test(code)) return code
  if (isName(code)) return line.value(code)
  const [, left, sign, right] = /^([\w.]+)\s*([-+*/%])\s*([\w.]+)$/.exec(code) ?? []
  return left && sign && right ? work(line.language, answerTo(line, left), sign, answerTo(line, right)) : ''
}

/** What some code looks like once it’s on the screen. Dots stand for what can’t be known without running it. */
export function onScreen(line: Line, code: string): string {
  const things = line.language === 'cpp' ? split(code, '<<') : split(code)
  if (things.length > 1) return things.map((each) => (/^\w+\s*=(?!=)/.test(each) ? '' : each === 'endl' ? '' : onScreen(line, each))).filter(Boolean).join(line.language === 'cpp' ? '' : ' ')
  const joined = split(code, '+')
  if (joined.length > 1 && joined.some(isText)) return joined.map((each) => onScreen(line, each)).join('')
  const answer = answerTo(line, code)
  if (!isText(answer)) return answer || '…'
  const inside = answer.replace(/^[a-zA-Z$@]{0,2}["'`]/, '').slice(0, -1)
  const fill = (text: string, gap: RegExp) => text.replace(gap, (_, name: string) => onScreen(line, name.trim()))
  const filled = /^(f|rf|fr|\$)["']/i.test(answer) ? fill(inside, /\{([^{}]*)\}/g) : answer.startsWith('`') ? fill(inside, /\$\{([^{}]*)\}/g) : inside
  return filled.replace(/\\n/g, '').replace(/\\t/g, ' ').replace(/\\(.)/g, '$1')
}
