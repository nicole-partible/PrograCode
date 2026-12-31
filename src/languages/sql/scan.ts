/* SQL, cut into words. Half-typed code is fine: nothing here ever fails. */

export interface Token {
  /** `name` is a word in double quotes, backticks or square brackets. */
  kind: 'word' | 'number' | 'text' | 'name' | 'mark'
  text: string
  /** A word in capitals, since SQL doesn’t mind which it gets. Other kinds stay as they are. */
  up: string
  from: number
  to: number
  /** 1-based. */
  line: number
  /** Whether it’s the first thing on its line. */
  isFirst: boolean
  /** A quote that never closes on its line. */
  isOpen?: boolean
}

const PATTERN = /--[^\n]*|\/\*[^]*?(?:\*\/|$)|'(?:[^'\n]|'')*'?|"[^"\n]*"?|`[^`\n]*`?|\[[^\]\n]*\]?|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+|[\p{L}_$][\p{L}\p{N}_$]*|<=|>=|<>|!=|==|\|\||&&|\S/gu

const CLOSERS: Record<string, string> = { "'": "'", '"': '"', '`': '`', '[': ']' }

function kindOf(text: string): Token['kind'] {
  if (text[0] === "'") return 'text'
  if (/^["`[]/.test(text)) return 'name'
  if (/^\.?\d/.test(text)) return 'number'
  return /^[\p{L}_$]/u.test(text) ? 'word' : 'mark'
}

export function scan(source: string): Token[] {
  const tokens: Token[] = []
  let [line, lineStart, at] = [1, 0, 0]
  const pass = (to: number) => {
    for (; at < to; at++) {
      if (source[at] !== '\n') continue
      line++
      lineStart = at + 1
    }
  }
  for (const { 0: text, index: from } of source.matchAll(PATTERN)) {
    pass(from)
    if (text.startsWith('--') || text.startsWith('/*')) continue
    const kind = kindOf(text)
    const closer = CLOSERS[text[0]!]
    tokens.push({
      kind,
      text,
      up: kind === 'word' ? text.toUpperCase() : text,
      from,
      to: from + text.length,
      line,
      isFirst: !source.slice(lineStart, from).trim(),
      ...(closer && (text.length < 2 || text.at(-1) !== closer) ? { isOpen: true } : {}),
    })
  }
  return tokens
}

/** What a name is without its quotes. */
export const plainName = (text: string) => text.replace(/^["`[]|["`\]]$/g, '')
/** What some text says, without its quotes. */
export const plainText = (text: string) => text.replace(/^'|'$/g, '').replaceAll("''", "'")

/** Splits at commas, or another mark, that aren’t inside brackets. */
export function splitAt(tokens: Token[], mark = ','): Token[][] {
  const parts: Token[][] = [[]]
  let depth = 0
  for (const token of tokens) {
    if (token.text === '(') depth++
    else if (token.text === ')') depth--
    if (depth === 0 && token.text === mark) parts.push([])
    else parts.at(-1)!.push(token)
  }
  return parts
}
