import type { Problem } from '../../lib/problems'
import type { Dialect } from './dialects'

export interface Token {
  kind: 'name' | 'number' | 'string' | 'char' | 'template' | 'op' | 'directive' | 'end'
  text: string
  from: number
  to: number
  line: number
  /** What a string or character stands for once its escapes are read. */
  value?: string
  parts?: TemplatePart[]
}

export type TemplatePart = { text: string } | { from: number; to: number; align: number; format: string }

const OPERATORS = [
  '<<=', '...', '??=', '&&', '||', '??', '?.', '==', '!=', '<=', '>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '->', '=>', '::',
  '+', '-', '*', '/', '%', '=', '<', '>', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}', '@',
]

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0', b: '\b', f: '\f', a: '\x07', '\\': '\\', "'": "'", '"': '"' }

/** Splits source into words, numbers and symbols. `>` is always single, so `List<List<int>>` can close twice. */
export function lex(source: string, dialect: Dialect, problems: Problem[], start = 0, stop = source.length): Token[] {
  const tokens: Token[] = []
  let position = start
  let line = 1
  for (let i = 0; i < start; i++) if (source[i] === '\n') line++

  const push = (kind: Token['kind'], from: number, extra: Partial<Token> = {}) =>
    tokens.push({ kind, text: source.slice(from, position), from, to: position, line, ...extra })
  const unclosed = (from: number, quote: string) => {
    // Put the missing quote before any closing brackets, where it most likely belongs.
    const tail = /[)\]}]*;?$/.exec(source.slice(from + 1, position).trimEnd())![0]
    const at = from + 1 + source.slice(from + 1, position).trimEnd().length - tail.length
    problems.push({
      from,
      to: position,
      line,
      severity: 'error',
      title: 'This text never ends',
      detail: `Text needs a ${quote} at both ends, so ${dialect.name} knows where it stops.`,
      fix: { label: `Add ${quote}`, edits: [{ from: at, to: at, insert: quote }] },
      unfinished: true,
    })
    position = at
  }

  while (position < stop) {
    const char = source[position]!
    const from = position
    if (char === '\n') {
      line++
      position++
      continue
    }
    if (/\s/.test(char)) {
      position++
      continue
    }
    if (source.startsWith('//', position)) {
      while (position < stop && source[position] !== '\n') position++
      continue
    }
    if (source.startsWith('/*', position)) {
      const end = source.indexOf('*/', position + 2)
      if (end < 0) {
        problems.push({
          from,
          to: from + 2,
          line,
          severity: 'error',
          title: 'This note never ends',
          detail: 'A note that starts with /* keeps going until */.',
          fix: { label: 'Add */', edits: [{ from: stop, to: stop, insert: ' */' }] },
          unfinished: true,
        })
      }
      const to = end < 0 ? stop : end + 2
      for (; position < to; position++) if (source[position] === '\n') line++
      continue
    }
    if (char === '#' && (dialect.id === 'c' || dialect.id === 'cpp')) {
      while (position < stop && source[position] !== '\n') position++
      push('directive', from)
      continue
    }
    if (/[A-Za-z_$]/.test(char) && !(char === '$' && source[position + 1] === '"')) {
      while (position < stop && /[\w$]/.test(source[position]!)) position++
      push('name', from)
      continue
    }
    if (/\d/.test(char) || (char === '.' && /\d/.test(source[position + 1] ?? ''))) {
      const match = /^(0[xX][\da-fA-F_]+|[\d_]*\.?[\d_]*([eE][+-]?\d+)?)[a-zA-Z]*/.exec(source.slice(position, stop))!
      position += match[0].length
      push('number', from)
      continue
    }
    if (char === '$' && source[position + 1] === '"' && dialect.id === 'csharp') {
      position += 2
      const parts: TemplatePart[] = []
      let text = ''
      while (position < stop && source[position] !== '"' && source[position] !== '\n') {
        const inner = source[position]!
        if (inner === '\\') {
          text += ESCAPES[source[position + 1] ?? ''] ?? ''
          position += 2
        } else if ((inner === '{' || inner === '}') && source[position + 1] === inner) {
          text += inner
          position += 2
        } else if (inner === '{') {
          const begin = ++position
          let depth = 0
          while (position < stop && source[position] !== '\n' && !(depth === 0 && source[position] === '}')) {
            if ('([{'.includes(source[position]!)) depth++
            if (')]}'.includes(source[position]!)) depth--
            position++
          }
          const hole = source.slice(begin, position)
          const format = /^(.*?)(?:,\s*(-?\d+)\s*)?(?::([A-Za-z0-9.,#]+))?$/s.exec(hole)!
          parts.push({ text }, { from: begin, to: begin + format[1]!.length, align: Number(format[2] ?? 0), format: format[3] ?? '' })
          text = ''
          position++
        } else {
          text += inner
          position++
        }
      }
      parts.push({ text })
      if (source[position] === '"') position++
      else unclosed(from + 1, '"')
      push('template', from, { parts })
      continue
    }
    if (char === '"' || char === "'") {
      position++
      let value = ''
      while (position < stop && source[position] !== char && source[position] !== '\n') {
        if (source[position] === '\\') {
          const escape = source[position + 1] ?? ''
          const unicode = /^u([\da-fA-F]{4})/.exec(source.slice(position + 1, position + 6))
          value += unicode ? String.fromCharCode(parseInt(unicode[1]!, 16)) : (ESCAPES[escape] ?? escape)
          position += unicode ? 6 : 2
        } else value += source[position++]
      }
      const closed = source[position] === char && position < stop
      if (closed) position++
      else {
        unclosed(from, char)
        value = source.slice(from + 1, position)
      }
      if (char === "'" && [...value].length !== 1) {
        if (closed) {
          problems.push({
            from,
            to: position,
            line,
            severity: 'error',
            title: value ? 'Text needs double quotes' : 'There’s no letter between these quotes',
            detail: `In ${dialect.name}, single quotes hold exactly one letter. Text goes in double quotes.`,
            fix: { label: 'Use " "', edits: [{ from, to: from + 1, insert: '"' }, { from: position - 1, to: position, insert: '"' }] },
            unfinished: value === '',
          })
        }
        push('string', from, { value })
      } else push(char === '"' ? 'string' : 'char', from, { value })
      continue
    }
    const operator = OPERATORS.find((candidate) => source.startsWith(candidate, position) && position + candidate.length <= stop)
    position += operator?.length ?? 1
    push('op', from)
  }
  position = stop
  tokens.push({ kind: 'end', text: '', from: stop, to: stop, line })
  return tokens
}
