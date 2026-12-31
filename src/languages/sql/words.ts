import { compareWords, joinSegs, type Seg } from '../../lib/meaning'
import { codeOf, insideBrackets, itemIn, sumIn } from './parse'
import { plainText, splitAt, type Token } from './scan'

/* SQL in everyday words */

const compare: Record<string, string> = { ...compareWords, '=': 'is equal to', '<>': 'is not equal to' }

/** Cuts a condition at every AND or OR that isn’t in brackets or part of a BETWEEN. */
export function testsIn(tokens: Token[]): { joiner: '' | 'AND' | 'OR'; tokens: Token[] }[] {
  const tests: { joiner: '' | 'AND' | 'OR'; tokens: Token[] }[] = [{ joiner: '', tokens: [] }]
  let [depth, isBetween, cases] = [0, false, 0]
  for (const token of tokens) {
    if (token.text === '(') depth++
    else if (token.text === ')') depth--
    if (token.up === 'CASE') cases++
    else if (token.up === 'END') cases--
    if (depth === 0 && !cases) {
      if (token.up === 'BETWEEN') isBetween = true
      else if (token.up === 'AND' && isBetween) isBetween = false
      else if (token.up === 'AND' || token.up === 'OR') {
        tests.push({ joiner: token.up, tokens: [] })
        continue
      }
    }
    tests.at(-1)!.tokens.push(token)
  }
  return tests
}

const sums: Record<string, string> = { SUM: 'the sum of ', TOTAL: 'the sum of ', AVG: 'the average of ', MIN: 'the lowest ', MAX: 'the highest ' }

export class Words {
  private source: string

  constructor(source: string) {
    this.source = source
  }

  code = (tokens: Token[]): Seg => ({ code: codeOf(tokens, this.source) })

  /** `COUNT(*)` is “how many rows there are”. */
  value(tokens: Token[]): Seg[] {
    const sum = sumIn(tokens)
    if (!sum) return tokens.length ? [this.code(tokens)] : ['…']
    const isEach = sum.of[0]?.up === 'DISTINCT'
    const of = isEach ? sum.of.slice(1) : sum.of
    if (!of.length) return ['…']
    if (sum.name === 'COUNT') return of[0]!.text === '*' ? ['how many rows there are'] : isEach ? ['how many different ', this.code(of), ' there are'] : ['how many rows have a ', this.code(of)]
    if (sum.name === 'GROUP_CONCAT') return ['every ', this.code(of), ' in one text']
    return [sums[sum.name]!, this.code(of)]
  }

  /** What goes in SELECT: `name` and the sum of `price`, called `total`. */
  items(lists: Token[][]): Seg[] {
    const all = lists.filter((tokens) => tokens.length).map((tokens): Seg[] => {
      const item = itemIn(tokens)
      if (item.tokens.length === 1 && item.tokens[0]!.text === '*') return ['every column']
      if (item.tokens.length === 3 && item.tokens[2]!.text === '*') return ['every column of ', this.code(item.tokens.slice(0, 1))]
      if (item.tokens[0]?.up === 'CASE') return ['a value picked by a test', ...(item.isRenamed && item.heading ? [', called ', { code: item.heading }] : [])]
      return [...this.value(item.tokens), ...(item.isRenamed && item.heading ? [', called ', { code: item.heading }] : [])]
    })
    return all.length ? joinSegs(all, ', ', all.length === 2 && all[0]!.length === 1 ? ' and ' : ', and ') : ['…']
  }

  condition(tokens: Token[]): Seg[] {
    return testsIn(tokens).flatMap(({ joiner, tokens }) => [...(joiner ? [` ${joiner.toLowerCase()} `] : []), ...this.test(tokens)])
  }

  private test(tokens: Token[]): Seg[] {
    if (!tokens.length) return ['…']
    if (tokens[0]!.up === 'NOT') return tokens[1]?.up === 'EXISTS' ? ['nothing comes out of ', this.code(tokens.slice(2))] : ['it isn’t true that ', ...this.test(tokens.slice(1))]
    if (tokens[0]!.up === 'EXISTS') return ['something comes out of ', this.code(tokens.slice(1))]
    if (tokens[0]!.text === '(' && insideBrackets(tokens).length === tokens.length - 2 && !['SELECT', 'WITH'].includes(tokens[1]!.up)) return ['(', ...this.condition(insideBrackets(tokens)), ')']
    let depth = 0
    const at = tokens.findIndex(({ text, up }) => {
      depth += text === '(' ? 1 : text === ')' ? -1 : 0
      return depth === 0 && (compare[text] !== undefined || ['LIKE', 'BETWEEN', 'IN', 'IS', 'NOT'].includes(up))
    })
    if (at < 0) return [...this.value(tokens), ' is true']
    const left = this.value(tokens.slice(0, at))
    const isNot = tokens[at]!.up === 'NOT'
    const sign = tokens[isNot ? at + 1 : at]
    const right = tokens.slice(isNot ? at + 2 : at + 1)
    if (!sign) return [...left, ' isn’t …']
    if (compare[sign.text]) return [...left, ` ${compare[sign.text]} `, ...this.value(right)]
    if (sign.up === 'IS') {
      const isFilled = right[0]?.up === 'NOT'
      return (isFilled ? right[1] : right[0])?.up === 'NULL' ? [...left, isFilled ? ' isn’t empty' : ' is empty'] : [...left, isFilled ? ' isn’t ' : ' is ', ...this.value(isFilled ? right.slice(1) : right)]
    }
    if (sign.up === 'LIKE') return [...left, ...this.pattern(right, isNot)]
    if (sign.up === 'BETWEEN') {
      const and = right.findIndex(({ up }) => up === 'AND')
      return [...left, isNot ? ' isn’t from ' : ' is from ', ...this.value(and < 0 ? right : right.slice(0, and)), ' to ', ...this.value(and < 0 ? [] : right.slice(and + 1))]
    }
    const inside = insideBrackets(right)
    if (inside[0]?.up === 'SELECT') return [...left, isNot ? ' isn’t in the answer to ' : ' is in the answer to ', this.code(inside)]
    return [...left, isNot ? ' is none of ' : ' is one of ', ...(inside.length ? joinSegs(splitAt(inside).filter((each) => each.length).map((each) => [this.code(each)]), ', ', ' or ') : ['…'])]
  }

  /** `'A%'` is text that starts with A. */
  private pattern(tokens: Token[], isNot: boolean): Seg[] {
    const text = tokens.length === 1 && tokens[0]!.kind === 'text' ? plainText(tokens[0]!.text) : null
    const middle = text?.replace(/^%|%$/g, '') ?? ''
    if (!text || !middle || /[%_]/.test(middle)) return [isNot ? ' doesn’t look like ' : ' looks like ', tokens.length ? this.code(tokens) : '…']
    const [opens, ends] = [text.startsWith('%'), text.endsWith('%')]
    const say = (yes: string, no: string): Seg[] => [isNot ? no : yes, { code: middle }]
    if (opens && ends) return [...say(' has ', ' doesn’t have '), ' in it']
    return opens ? say(' ends with ', ' doesn’t end with ') : ends ? say(' starts with ', ' doesn’t start with ') : say(' is ', ' isn’t ')
  }
}

/** What a column can hold, in words. */
export function kindOfColumn(type: string): string {
  if (!type) return 'anything'
  if (/INT|BIGINT|SERIAL/.test(type)) return 'a whole number'
  if (/CHAR|TEXT|CLOB|STRING/.test(type)) return 'text'
  if (/REAL|FLOA|DOUB|DEC|NUM|MONEY/.test(type)) return 'a number'
  if (/DATE|TIME/.test(type)) return 'a date or a time'
  if (/BOOL/.test(type)) return 'true or false'
  return /BLOB/.test(type) ? 'raw data' : 'anything'
}
